// 손가락 놀이터 — 화면 뼈대, 놀이 전환, 손가락으로 누르는 버튼

import { HandTracker, fingerColor, BONES, IS_MOBILE } from './hands.js';
import { FaceTracker } from './face.js';
import { sfx } from './audio.js';
import { createMagicMode } from './modes/magic.js';
import { createBubbleMode } from './modes/bubbles.js';
import { createDrawMode } from './modes/draw.js';
import { createToyMode } from './modes/toy3d.js';
import { createFruitMode } from './modes/fruit.js';
import { createPianoMode } from './modes/piano.js';
import { createSpaceMode } from './modes/space.js';
import { createArMode } from './modes/ar.js';

const $ = (s) => document.querySelector(s);
const els = {
  stage: $('#stage'), cam: $('#cam'), three: $('#three'), mol: $('#mol'), space: $('#space'), paint: $('#paint'), fx: $('#fx'),
  modes: $('#modes'), side: $('#side'), tools: $('#tools'), corner: $('#corner'),
  score: $('#score'), hint: $('#hint'), cheer: $('#cheer'),
  countdown: $('#countdown'), flash: $('#flash'), rec: $('#rec'),
  start: $('#start'), go: $('#go'), goDemo: $('#go-demo'), status: $('#status'), share: $('#share'),
};

const app = {
  W: 0, H: 0, dpr: 1, t: 0,
  fx: els.fx.getContext('2d'),
  paint: els.paint.getContext('2d'),
  els, sfx,
  tracker: null,
  face: null,
  mode: null,
  demo: false,
  setHint, setScore, setTools, setSide, cheer, setCamera,
};

const modes = [
  createMagicMode(), createBubbleMode(), createFruitMode(), createPianoMode(), createDrawMode(), createToyMode(),
  createToyMode('mol'), createSpaceMode(), createArMode(),
];
let modeBtns = [];

// ── 버튼 만들기 ─────────────────────────────────────────
// 마우스로 눌러도 되고, 검지손가락으로 잠깐 가리켜도 눌린다.
function makeBtn({ emoji = '', label = '', onClick, time = 0.9, cls = '', color, bg, title }) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn dwell ${cls}`.trim();
  b.innerHTML = (emoji ? `<span class="emo">${emoji}</span>` : '') + (label ? `<span class="lbl">${label}</span>` : '');
  if (title || !label) b.setAttribute('aria-label', title || label || emoji);
  if (color) b.style.setProperty('--accent', color);
  if (bg) b.style.background = bg;
  b._dwell = { p: 0, lock: false, time, last: 0 };
  b.addEventListener('click', () => {
    const now = performance.now();
    if (now - b._dwell.last < 450) return;
    b._dwell.last = now;
    b._dwell.p = 0;
    b._dwell.lock = true;
    sfx.click();
    onClick(b);
  });
  return b;
}

function fill(container, defs) {
  container.replaceChildren();
  return defs.map((d) => {
    const b = makeBtn(d);
    container.appendChild(b);
    return b;
  });
}
function setTools(defs) { return fill(els.tools, defs); }
function setSide(defs) { return fill(els.side, defs); }

function updateDwell(hands, dt) {
  const tips = [];
  for (const h of hands) if (!h.pinch && !h.stale) tips.push(h.pts[8]);
  for (const el of document.querySelectorAll('.dwell')) {
    const d = el._dwell;
    const r = el.getBoundingClientRect();
    const pad = 6;
    const inside = tips.some((p) => p.x > r.left - pad && p.x < r.right + pad && p.y > r.top - pad && p.y < r.bottom + pad);
    if (inside && !d.lock) {
      d.p += dt / d.time;
      if (d.p >= 1) el.click();
    } else if (!inside) {
      d.p = Math.max(0, d.p - dt * 3);
      d.lock = false;
    }
    el.style.setProperty('--p', d.p.toFixed(3));
    el.classList.toggle('hover', inside);
  }
}

// ── 안내 글 ─────────────────────────────────────────────
let hintTimer = 0;
function setHint(text, seconds = 6) {
  clearTimeout(hintTimer);
  if (!text) { els.hint.classList.remove('show'); return; }
  els.hint.textContent = text;
  els.hint.classList.add('show');
  if (seconds) hintTimer = setTimeout(() => els.hint.classList.remove('show'), seconds * 1000);
}

function setScore(text) {
  els.score.textContent = text;
  els.score.classList.remove('bump');
  void els.score.offsetWidth;
  if (text) els.score.classList.add('bump');
}

function cheer(text) {
  els.cheer.textContent = text;
  els.cheer.classList.remove('show');
  void els.cheer.offsetWidth;
  els.cheer.classList.add('show');
}

// ── 카메라 앞뒤 바꾸기 (휴대폰) ──────────────────────────
let camWanted = 'user';
let camBusy = Promise.resolve();
function setCamera(facing) {
  if (app.demo || !app.tracker) return camBusy;
  camWanted = facing;
  // 연달아 불려도 차례대로 처리한다
  camBusy = camBusy.then(async () => {
    const tr = app.tracker;
    if (camWanted !== facing || tr.wanted === facing) return;
    tr.wanted = facing;
    try {
      await tr.initCamera(facing);
    } catch (err) {
      console.error(err);
      setHint('카메라를 바꾸지 못했어요', 4);
      try { await tr.initCamera(tr.facing); } catch { /* 다음에 다시 시도한다 */ }
    }
    app.face.mirror = tr.mirror;
    document.body.classList.toggle('rear', !tr.mirror);
  });
  return camBusy;
}

// ── 놀이 전환 ───────────────────────────────────────────
function setMode(id) {
  if (app.mode?.id === id) return;
  app.mode?.exit(app);
  setTools([]); setSide([]); setScore('');
  app.mode = modes.find((m) => m.id === id);
  modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.id === id));
  app.mode.enter(app);
  setHint(app.demo && app.mode.demoHint ? app.mode.demoHint : app.mode.hint, 7);
  noHandT = 0;
}

function buildHud() {
  modeBtns = fill(els.modes, modes.map((m) => ({
    emoji: m.emoji, label: m.name, onClick: () => setMode(m.id),
  })));
  modeBtns.forEach((b, i) => { b.dataset.id = modes[i].id; });

  const corner = fill(els.corner, [
    { emoji: '📸', cls: 'round', title: '사진 찍기', time: 1.1, onClick: takePhoto },
    { emoji: '🎥', cls: 'round', title: '동영상 찍기/멈추기', time: 1.1, onClick: toggleRecord },
    {
      emoji: '🔊', cls: 'round', title: '소리 켜기/끄기', time: 1.1,
      onClick: () => {
        sfx.setMuted(!sfx.muted);
        sound.querySelector('.emo').textContent = sfx.muted ? '🔇' : '🔊';
      },
    },
    // 휴대폰에서는 앞·뒤 카메라를 바꿀 수 있다
    ...(IS_MOBILE && !app.demo ? [{
      emoji: '🔄', cls: 'round', title: '카메라 앞뒤 바꾸기', time: 1.3,
      onClick: () => setCamera(app.tracker.facing === 'user' ? 'environment' : 'user'),
    }] : []),
  ]);
  const sound = corner[2];
}

// ── 손 그리기 ───────────────────────────────────────────
function drawHands(ctx, hands) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const h of hands) {
    const a = h.stale ? 0.4 : 1;
    ctx.globalAlpha = 0.42 * a;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(2, h.size * 0.035);
    ctx.beginPath();
    for (const [i, j] of BONES) {
      ctx.moveTo(h.pts[i].x, h.pts[i].y);
      ctx.lineTo(h.pts[j].x, h.pts[j].y);
    }
    ctx.stroke();
    const r = Math.max(6, h.size * 0.11);
    // 놀이마다 쓰는 손가락만 점으로 표시한다 (정해 두지 않으면 다섯 손가락 모두)
    const active = app.mode?.fingers;
    for (let f = 0; f < 5; f++) {
      if (active && !active.includes(f)) continue;
      const p = h.tips[f];
      ctx.fillStyle = fingerColor(h.slot, f);
      ctx.globalAlpha = 0.28 * a;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.9, 0, 7); ctx.fill();
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 0.9 * a;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.38, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

// ── 화면 한 장으로 합치기 (사진·동영상 공통) ────────────
// 카메라 영상 위에 3D, 그림, 효과 층을 차례로 겹쳐 그린다. 버튼은 들어가지 않는다.
function compose(g, w, h) {
  const v = els.cam;
  if (!app.demo && v.videoWidth) {
    const s = Math.max(w / v.videoWidth, h / v.videoHeight);
    const dw = v.videoWidth * s, dh = v.videoHeight * s;
    g.save();
    g.filter = 'brightness(0.78) saturate(1.15)';
    if (app.tracker.mirror) { // 앞 카메라만 거울처럼 뒤집는다
      g.translate(w, 0);
      g.scale(-1, 1);
    }
    g.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
    g.restore();
  } else {
    g.fillStyle = '#141736';
    g.fillRect(0, 0, w, h);
  }
  if (!els.space.hidden) { // 우주 탐험의 어두운 배경
    g.fillStyle = 'rgba(5, 6, 22, 0.86)';
    g.fillRect(0, 0, w, h);
  }
  for (const layer of [els.three, els.mol, els.space, els.paint, els.fx]) {
    if (!layer.hidden && layer.width) g.drawImage(layer, 0, 0, w, h);
  }
}

function download(blob, ext) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `손가락놀이터-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ── 동영상 찍기 (화면 그대로 + 마이크 말소리) ───────────
// 화면은 버튼·글자까지 보이는 그대로 담고, 소리는 효과음 대신 내장 마이크로 말소리를 담는다.
const REC_MAX_SECONDS = 180;
let rec = null; // { recorder, t0, btn, canvas?, g? }
let recStarting = false;

// 지금 탭을 보이는 그대로 찍는다. 못 하는 브라우저면 null (놀이 화면만 합쳐서 찍는다)
async function captureScreen() {
  if (!navigator.mediaDevices?.getDisplayMedia) return null;
  return navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30, width: { max: 1920 }, height: { max: 1920 } },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  });
}

async function captureMic() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  } catch (err) {
    console.warn(err);
    return null;
  }
}

async function toggleRecord(btn) {
  if (rec) { rec.recorder.stop(); return; }
  if (recStarting) return;
  if (!window.MediaRecorder) { setHint('이 브라우저에서는 동영상을 찍을 수 없어요', 5); return; }
  recStarting = true;
  try {
    // 화면 고르기 창은 마우스·터치로 직접 눌렀을 때만 뜬다. 그래서 화면을 먼저, 마이크를 나중에 받는다.
    let screen = null;
    try {
      screen = await captureScreen();
    } catch (err) {
      console.warn(err);
      setHint(err.name === 'InvalidStateError'
        ? '동영상은 마우스로 🎥 을 직접 눌러서 시작해 주세요'
        : '화면 찍기를 취소했어요. 🎥 을 누르고 "이 탭"을 허용해 주세요', 6);
      return;
    }
    const mic = await captureMic();
    let canvas = null, g = null, videoTracks;
    if (screen) {
      videoTracks = screen.getVideoTracks();
    } else {
      // 화면 그대로 찍기가 안 되는 브라우저: 놀이 화면만 합쳐 그린다 (버튼은 빠진다)
      const k = Math.min(1, 1280 / Math.max(app.W, app.H));
      canvas = document.createElement('canvas');
      canvas.width = Math.round((app.W * k) / 2) * 2;
      canvas.height = Math.round((app.H * k) / 2) * 2;
      g = canvas.getContext('2d');
      compose(g, canvas.width, canvas.height);
      videoTracks = canvas.captureStream(30).getVideoTracks();
    }
    const stream = new MediaStream([...videoTracks, ...(mic?.getAudioTracks() || [])]);
    const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m));
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 128_000 });
    } catch (err) {
      console.error(err);
      stopTracks();
      setHint('동영상 찍기를 시작하지 못했어요', 5);
      return;
    }
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      stopTracks();
      btn.querySelector('.emo').textContent = '🎥';
      els.rec.hidden = true;
      rec = null;
      if (!chunks.length) { setHint('찍힌 내용이 없어요. 다시 해 보세요', 4); return; }
      download(new Blob(chunks, { type: recorder.mimeType }), recorder.mimeType.includes('mp4') ? 'mp4' : 'webm');
      setHint('🎬 동영상을 내려받기 폴더에 담았어요', 5);
    };
    // 브라우저의 "공유 중지"를 눌러도 깔끔하게 끝낸다
    videoTracks[0].addEventListener('ended', () => { if (recorder.state !== 'inactive') recorder.stop(); });
    recorder.start(1000);
    rec = { recorder, canvas, g, t0: performance.now(), btn };
    btn.querySelector('.emo').textContent = '⏹️';
    els.rec.hidden = false;
    setHint(mic
      ? '🎥 화면과 말소리를 찍는 중이에요. 같은 버튼을 한 번 더 누르면 멈춰요'
      : '🎥 찍는 중이에요 (마이크를 쓸 수 없어 소리는 빠져요). 같은 버튼을 누르면 멈춰요', 5);
  } finally {
    recStarting = false;
  }
}

function recordFrame(now) {
  const { g, canvas } = rec;
  if (g) compose(g, canvas.width, canvas.height);
  const sec = Math.floor((now - rec.t0) / 1000);
  els.rec.textContent = `● ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  if (sec >= REC_MAX_SECONDS) rec.recorder.stop();
}

// ── 사진 찍기 ───────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shooting = false;

async function takePhoto() {
  if (shooting) return;
  shooting = true;
  for (const n of [3, 2, 1]) {
    els.countdown.textContent = n;
    els.countdown.classList.remove('tick');
    void els.countdown.offsetWidth;
    els.countdown.classList.add('tick');
    sfx.beep(n === 1 ? 1.5 : 1);
    await sleep(800);
  }
  els.countdown.textContent = '';
  els.flash.classList.remove('go');
  void els.flash.offsetWidth;
  els.flash.classList.add('go');
  sfx.shutter();

  const c = document.createElement('canvas');
  c.width = els.fx.width; c.height = els.fx.height;
  compose(c.getContext('2d'), c.width, c.height);
  c.toBlob((blob) => {
    if (!blob) return;
    download(blob, 'png');
    setHint('📸 찰칵! 사진을 내려받기 폴더에 담았어요', 4);
  }, 'image/png');
  shooting = false;
}

// ── 화면 크기 ───────────────────────────────────────────
function resize() {
  const W = window.innerWidth, H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let keep = null;
  if (app.W && els.paint.width) {
    keep = document.createElement('canvas');
    keep.width = els.paint.width; keep.height = els.paint.height;
    keep.getContext('2d').drawImage(els.paint, 0, 0);
  }
  for (const c of [els.fx, els.paint]) {
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
  }
  app.paint.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (keep) app.paint.drawImage(keep, 0, 0, app.W, app.H);
  app.W = W; app.H = H; app.dpr = dpr;
  app.mode?.resize?.(app);
}

// ── 매 프레임 ───────────────────────────────────────────
let last = 0;
let noHandT = 0;
let noHandShown = false;

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  app.t = now / 1000;

  const hands = app.tracker.update(now, app.W, app.H);
  updateDwell(hands, dt);

  const ctx = app.fx;
  ctx.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
  ctx.clearRect(0, 0, app.W, app.H);
  app.mode?.update(app, hands, dt);
  drawHands(ctx, hands);
  if (rec) recordFrame(now);

  if (hands.length) {
    noHandT = 0;
    if (noHandShown) { noHandShown = false; setHint(''); }
  } else {
    noHandT += dt;
    if (noHandT > 5 && !noHandShown) {
      noHandShown = true;
      setHint(app.demo ? '🖱️ 마우스를 움직여 보세요!' : '👋 두 손을 카메라에 보여 주세요!', 0);
    }
  }
  requestAnimationFrame(frame);
}

// ── 시작 ────────────────────────────────────────────────
function explain(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '카메라를 쓸 수 없어요. 주소창 옆 카메라 아이콘에서 "허용"으로 바꾼 뒤 다시 눌러 주세요.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '카메라를 찾지 못했어요. 카메라가 연결되어 있는지 확인해 주세요.';
    case 'NotReadableError':
      return '다른 프로그램이 카메라를 쓰고 있어요. 화상회의 앱을 끄고 다시 눌러 주세요.';
    case 'NotSupportedError':
      return '이 브라우저에서는 카메라를 쓸 수 없어요. 크롬이나 엣지로 열어 주세요.';
    default:
      return '손 인식 프로그램을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
  }
}

let started = false;
async function start(demo) {
  if (started) return;
  els.go.disabled = true;
  els.goDemo.disabled = true;
  sfx.init();
  const tracker = new HandTracker(els.cam);
  const face = new FaceTracker(els.cam);
  try {
    if (demo) {
      tracker.startDemo();
      face.startDemo();
      document.body.classList.add('demo');
    } else {
      els.status.textContent = '카메라를 켜는 중…';
      await tracker.initCamera();
      els.status.textContent = '손 인식을 준비하는 중… (처음엔 조금 걸려요)';
      await tracker.initModel();
    }
  } catch (err) {
    console.error(err);
    els.cam.srcObject?.getTracks().forEach((t) => t.stop());
    els.cam.srcObject = null;
    els.status.textContent = explain(err);
    els.go.disabled = false;
    els.goDemo.disabled = false;
    return;
  }
  started = true;
  tracker.wanted = 'user';
  // 놀이하는 동안 화면이 꺼지지 않게 한다 (되는 브라우저만)
  navigator.wakeLock?.request('screen').catch(() => {});
  app.tracker = tracker;
  app.face = face;
  app.demo = demo;
  els.status.textContent = '';
  els.start.classList.add('bye');
  setTimeout(() => { els.start.hidden = true; }, 600);
  buildHud();
  resize();
  setMode('magic');
  // 음원을 다 읽은 뒤에 환영 소리를 낸다
  (sfx.ready || Promise.resolve()).then(() => sfx.tada());
  last = performance.now();
  requestAnimationFrame(frame);
}

// 인터넷에 올려 둔 주소라면 링크를 공유할 수 있다
if (els.share && location.protocol === 'https:') {
  els.share.hidden = false;
  els.share.addEventListener('click', async () => {
    const data = { title: '손가락 놀이터', text: '카메라 앞에서 손가락으로 노는 놀이터', url: location.href.split('?')[0] };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); els.share.textContent = '✅ 링크를 복사했어요'; }
    } catch { /* 공유 창을 닫은 경우 */ }
  });
}

window.addEventListener('resize', resize);
els.go.addEventListener('click', () => start(false));
els.goDemo.addEventListener('click', () => start(true));
resize();
