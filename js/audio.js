// 효과음 재생기 — sounds/ 폴더의 음원(earshot으로 만든 mp3)을 미리 읽어 두고 바로바로 튼다.
// 음원을 다시 만들려면: earshot make --spec sounds/spec.json -o sounds
// 음원이 아직 안 읽혔거나 못 읽으면 예전의 간단한 합성음으로 대신한다.

const ONE_SHOTS = [
  'click', 'pinch', 'whoosh', 'swoosh', 'shutter', 'beep', 'tada', 'win', 'sparkle', 'twinkle', 'coin',
  'pop_1', 'pop_2', 'pop_3', 'plop', 'boom_1', 'boom_2', 'burst_1', 'burst_2',
  'slice_1', 'slice_2', 'slice_3', 'swish_1', 'swish_2', 'swish_3', 'splash_1', 'splash_2',
  'bite', 'toss', 'boing', 'bomb', 'fuse', 'munch_1', 'munch_2', 'rocket', 'armor', 'clank', 'thud',
  'kick', 'hat', 'clap', 'crash', 'zap',
];
// 악기마다 몇 음만 녹음해 두고, 그 사이 음은 가장 가까운 음원을 빠르게/느리게 틀어 만든다 (숫자는 MIDI 음 번호)
const VOICES = {
  kalimba: [48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88],
  piano: [60, 63, 66, 69, 72, 75, 78, 81, 84],
  marimba: [60, 63, 66, 69, 72, 75, 78, 81, 84],
  musicbox: [60, 63, 66, 69, 72, 75, 78, 81, 84],
  pluck: [60, 63, 66, 69, 72, 75, 78, 81, 84],
  bass: [36, 41, 43],
};
const MAX_PLAYING = 48;

let ctx = null;
let master = null;
let tap = null; // 녹화용으로 소리를 따로 받아 가는 출구
let muted = false;
let playing = 0;
const buffers = new Map();
const lastTake = {};

async function load(name) {
  try {
    const res = await fetch(`sounds/${name}.mp3`);
    if (!res.ok) throw new Error(res.status);
    buffers.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
  } catch (err) {
    console.warn('효과음을 읽지 못했어요:', name, err);
  }
}

function loadAll() {
  // 효과음을 먼저 읽고, 악기 음원은 화면이 한가할 때 이어서 읽는다 (시작할 때 손 인식 준비와 겹치지 않게)
  const tones = [];
  for (const [voice, notes] of Object.entries(VOICES)) for (const m of notes) tones.push(`${voice}_${m}`);
  const first = Promise.all(ONE_SHOTS.map(load));
  const later = async () => { for (let i = 0; i < tones.length; i += 6) await Promise.all(tones.slice(i, i + 6).map(load)); };
  first.then(() => (window.requestIdleCallback ? requestIdleCallback(later, { timeout: 2500 }) : setTimeout(later, 600)));
  return first;
}

// 음원 하나를 튼다. 돌려주는 stop(fade)로 부드럽게 끌 수 있다. 못 틀면 null.
function play(name, { vol = 1, rate = 1, delay = 0, offset = 0 } = {}) {
  if (!ctx || muted) return null;
  if (ctx.state !== 'running') wake();
  const buf = buffers.get(name);
  if (!buf || playing >= MAX_PLAYING) return null;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buf;
  src.playbackRate.value = rate;
  g.gain.value = vol;
  src.connect(g).connect(master);
  playing++;
  src.onended = () => { playing--; src.disconnect(); g.disconnect(); };
  src.start(t0, offset);
  return {
    stop(fade = 0.25) {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + fade);
      try { src.stop(t + fade + 0.02); } catch { /* 이미 끝난 소리 */ }
    },
  };
}

// 같은 소리의 여러 벌(pop_1, pop_2 …) 중 방금 것과 다른 하나를 고른다
function take(base, n) {
  let i = 1 + ((Math.random() * n) | 0);
  if (n > 1 && i === lastTake[base]) i = 1 + (i % n);
  lastTake[base] = i;
  return `${base}_${i}`;
}

const jitter = (amount) => 1 + (Math.random() * 2 - 1) * amount;

// ── 음원이 없을 때 쓰는 간단한 합성음 ───────────────────
function tone({ freq, type = 'sine', dur = 0.2, vol = 0.3, slide = 0, delay = 0 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

// ── 휴대폰에서 소리가 나게 하기 ─────────────────────────
// 아이폰은 옆의 무음 스위치가 켜져 있으면 웹 효과음을 꺼 버린다. 소리 종류를 "재생"으로 알려 주거나
// (새 아이폰), 소리 없는 음원을 계속 틀어 두면(예전 아이폰) 무음 스위치와 상관없이 소리가 난다.
let keepAlive = null;
function silentWav() {
  const n = 2205; // 0.05초, 8비트 모노
  const b = new Uint8Array(44 + n);
  const v = new DataView(b.buffer);
  const put = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 44100, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  put(36, 'data'); v.setUint32(40, n, true);
  b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
function unlockPhone() {
  try {
    if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; }
  } catch { /* 아래 방법으로 넘어간다 */ }
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios || keepAlive) return;
  keepAlive = new Audio(silentWav());
  keepAlive.loop = true;
  keepAlive.setAttribute('playsinline', '');
  keepAlive.play().catch(() => {});
}
// 전화·카메라 전환·다른 앱 때문에 소리가 멈췄으면 다시 깨운다
function wake() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  if (keepAlive?.paused) keepAlive.play().catch(() => {});
}

// ── 말소리 (기기에 들어 있는 음성으로 읽어 준다) ─────────
const speech = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
let voiceList = [];
function loadVoices() { voiceList = speech?.getVoices() || []; }
function voiceFor(lang) {
  if (!voiceList.length) loadVoices();
  const base = lang.slice(0, 2);
  const same = voiceList.filter((v) => v.lang?.replace('_', '-').startsWith(base));
  return same.find((v) => v.lang === lang && /Yuna|Siri|Google|Samantha|Premium|Enhanced/i.test(v.name))
    || same.find((v) => v.lang === lang) || same[0] || null;
}

export const sfx = {
  ready: null,

  // 글을 소리 내어 읽는다. queue가 false면 읽던 것을 멈추고 바로 읽는다.
  say(text, lang = 'ko-KR', queue = false) {
    if (!speech || muted || !text) return;
    try {
      if (!queue) speech.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang;
      u.rate = lang.startsWith('en') ? 0.85 : 1;
      u.pitch = 1.05;
      const v = voiceFor(lang);
      if (v) u.voice = v;
      speech.speak(u);
    } catch { /* 말소리를 못 내는 기기 */ }
  },

  init() {
    unlockPhone();
    // 아이폰은 처음 말소리를 사용자가 누른 순간에 열어 둬야 한다
    if (speech && !voiceList.length) {
      loadVoices();
      speech.addEventListener?.('voiceschanged', loadVoices);
      try { speech.speak(new SpeechSynthesisUtterance('')); } catch { /* 무시 */ }
    }
    if (ctx) { wake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    ctx.resume?.().catch(() => {});
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, wake, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
    ctx.addEventListener?.('statechange', () => { if (ctx.state !== 'running') setTimeout(wake, 300); });
    // 여러 소리가 겹쳐도 찢어지지 않게 마지막에 살짝 눌러 준다
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(comp).connect(ctx.destination);
    this.ready = loadAll();
  },

  get muted() { return muted; },
  setMuted(m) {
    muted = m;
    if (m) speech?.cancel();
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.03);
  },

  play,

  // 동영상 녹화에 넣을 소리 흐름 (놀이에서 나는 모든 소리)
  stream() { return tap ? tap.stream : null; },

  // 음높이(Hz)로 악기 소리를 낸다. voice: kalimba | piano | marimba | musicbox
  note(freq, voice = 'kalimba', vol = 0.9) {
    const notes = VOICES[voice] || VOICES.kalimba;
    const midi = 69 + 12 * Math.log2(freq / 440);
    let best = notes[0];
    for (const m of notes) if (Math.abs(m - midi) < Math.abs(best - midi)) best = m;
    const h = play(`${voice}_${best}`, { vol, rate: 2 ** ((midi - best) / 12) });
    if (!h && !buffers.has(`${voice}_${best}`)) {
      tone({ freq, type: 'triangle', dur: 0.7, vol: 0.32 });
      tone({ freq: freq * 2, type: 'sine', dur: 0.4, vol: 0.12 });
    }
    return h;
  },

  click() {
    if (!play('click', { vol: 0.7, rate: jitter(0.04) })) tone({ freq: 660, type: 'triangle', dur: 0.09, vol: 0.18 });
  },
  pinch() { play('pinch', { vol: 0.9, rate: jitter(0.08) }); },

  // size: 0(작은 방울)~1(큰 방울) — 클수록 낮은 소리
  pop(size = 0.5) {
    const s = Math.min(1, Math.max(0, size));
    if (play(take('pop', 3), { vol: 1, rate: (1.35 - s * 0.6) * jitter(0.06) })) return;
    const f = 900 - s * 500;
    tone({ freq: f, type: 'sine', dur: 0.13, vol: 0.4, slide: 0.35 });
    tone({ freq: f * 2.1, type: 'triangle', dur: 0.05, vol: 0.12 });
  },

  sparkle() {
    if (play('sparkle', { vol: 0.7 })) return;
    [1320, 1760, 2090].forEach((f, i) => tone({ freq: f, dur: 0.16, vol: 0.12, delay: i * 0.05 }));
  },
  twinkle() { play('twinkle', { vol: 0.7 }); },
  coin() { play('coin', { vol: 0.6 }); },

  tada() {
    if (play('tada', { vol: 0.75 })) return;
    [523, 659, 784, 1047].forEach((f, i) =>
      tone({ freq: f, type: 'triangle', dur: 0.32, vol: 0.26, delay: i * 0.085 }));
  },
  win() { if (!play('win', { vol: 0.8 })) this.tada(); },

  // 불꽃놀이: 펑 + 반짝이 흩어지는 소리
  firework() {
    const boom = play(take('boom', 2), { vol: 1, rate: jitter(0.1) });
    play(take('burst', 2), { vol: 0.55, delay: 0.06, rate: jitter(0.06) });
    if (!boom) this.tada();
  },

  whoosh() {
    if (!play('whoosh', { vol: 0.9 })) tone({ freq: 220, type: 'sawtooth', dur: 0.25, vol: 0.08, slide: 3 });
  },
  swoosh() { play('swoosh', { vol: 0.7 }); },
  shutter() { if (!play('shutter', { vol: 1 })) this.sparkle(); },
  beep(rate = 1) { if (!play('beep', { vol: 0.6, rate })) this.click(); },

  // 과일 자르기
  slice() {
    play(take('slice', 3), { vol: 0.9, rate: jitter(0.1), offset: 0.03 });
    play(take('splash', 2), { vol: 0.3, rate: 1.25 * jitter(0.1), delay: 0.03 });
  },
  swish(vol = 0.5) { play(take('swish', 3), { vol, rate: jitter(0.12) }); },
  toss() { play('toss', { vol: 0.28, rate: jitter(0.12) }); },
  munch() { play(take('munch', 2), { vol: 0.9, offset: 0.18, rate: jitter(0.08) }); },
  // 폭탄: 낮게 쾅
  bomb() {
    if (!play('bomb', { vol: 1 })) tone({ freq: 90, type: 'sawtooth', dur: 0.5, vol: 0.4, slide: 0.4 });
    play(take('boom', 2), { vol: 0.7, rate: 0.7 });
  },
  rocket() { play('rocket', { vol: 0.7 }); },
  boing() { play('boing', { vol: 0.6 }); },
  // 강철 슈트: 철컥철컥 채워지고, 다 채워지면 쨍
  clank(rate = 1) { play('clank', { vol: 0.7, rate: rate * jitter(0.06) }); },
  armor() { play('armor', { vol: 0.8 }); },
  // 바닥 사람들: 쿵 하고 넘어지는 소리
  thud() { if (!play('thud', { vol: 0.9, rate: jitter(0.12) })) this.boing(); },

  // 리듬 베기: 북·하이햇·낮은 음을 앞으로 delay초 뒤에 치도록 미리 예약한다
  drum(name, delay, vol = 0.8) { return play(name, { vol, delay: Math.max(0, delay), rate: 1 }); },
  bassNote(midi, delay, vol = 0.8) {
    let best = VOICES.bass[0];
    for (const m of VOICES.bass) if (Math.abs(m - midi) < Math.abs(best - midi)) best = m;
    return play(`bass_${best}`, { vol, delay: Math.max(0, delay), rate: 2 ** ((midi - best) / 12) });
  },
  zap() { play('zap', { vol: 0.5, rate: jitter(0.1) }); },
  crash() { play('crash', { vol: 0.6 }); },
};
