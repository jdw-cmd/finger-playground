// 🎹 피아노 — 화면 가운데 떠 있는 건반을 손가락 끝으로 콕 짚으면 소리가 난다.
// 자유롭게 쳐도 되고, 노래를 고르면 다음에 누를 건반이 빛나서 따라 칠 수 있다.

import { MAX_HANDS, fingerColor } from '../hands.js';
import { font, C } from '../ui.js';

const LOW = 60; // 가운데 도(C4)
// 두 옥타브: 가운데 도(C4)부터 높은 도(C6)까지 — 흰 건반 15개, 검은 건반 10개
const HIGH = 84;
const WHITE = [], BLACK = [];
for (let m = LOW; m <= HIGH; m++) ([1, 3, 6, 8, 10].includes(m % 12) ? BLACK : WHITE).push(m);
const SOLFEGE = { 0: '도', 2: '레', 4: '미', 5: '파', 7: '솔', 9: '라', 11: '시' };
const BLACK_H = 0.58; // 검은 건반 길이(흰 건반 대비)
const BLACK_W = 0.6;

const VOICES = [
  { id: 'piano', emoji: '🎹', label: '피아노', vol: 0.9, damp: 0.35 },
  { id: 'marimba', emoji: '🪘', label: '실로폰', vol: 1, damp: 0 },
  { id: 'musicbox', emoji: '🎁', label: '오르골', vol: 0.7, damp: 0 },
];

const N = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69 };
const tune = (s) => s.replace(/[^A-G]/g, '').split('').map((c) => N[c]);
const SONGS = [
  { name: '반짝반짝 작은 별', notes: tune('CCGGAAG FFEEDDC GGFFEED GGFFEED CCGGAAG FFEEDDC') },
  { name: '비행기', notes: tune('EDCDEEE DDD EEE EDCDEEE DDEDC') },
  { name: '나비야', notes: tune('GEE FDD CDEFGGG GEEE FDD CEGGEEE DDDDDEF EEEEEFG GEE FDD CEGGEEE') },
];

const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function createPianoMode() {
  let voice = 0;
  let song = -1; // -1: 자유 연주
  let step = 0;
  let restartT = 0;
  let lay = null;
  let notesFx = [];
  let songBtn = null;
  // 손가락마다 지금 누르고 있는 건반과 그 소리를 기억한다
  const fingers = Array.from({ length: MAX_HANDS * 5 }, () => ({ key: null, sound: null, cand: null, candT: 0 }));
  const lit = new Map(); // 건반 → { color, t } (눌린 건반 색)

  function layout(app) {
    // 건반은 버튼에 가리지 않는 자리에 작게 놓는다.
    // 오른쪽 버튼 줄 위에 넉넉한 자리가 있으면 가로로 길게, 없으면(가로로 눕힌 휴대폰) 버튼 줄 왼쪽에 놓는다.
    const s = app.safe;
    const band = s.railTop - s.top;
    let x0, w, top, h;
    if (band > app.H * 0.3) {
      x0 = app.W * 0.06; w = app.W * 0.88;
      top = s.top + band * 0.22; h = Math.min(app.H * 0.24, s.railTop - 16 - top);
    } else {
      x0 = s.left + app.W * 0.04; w = app.W - s.right - x0 - app.W * 0.03;
      top = s.top + (app.H - s.top - s.bottom) * 0.12; h = Math.min(app.H * 0.32, app.H - s.bottom - 12 - top);
    }
    const kw = w / WHITE.length;
    const keys = [];
    WHITE.forEach((m, i) => keys.push({ m, black: false, x: x0 + i * kw, y: top, w: kw, h }));
    for (const m of BLACK) {
      const i = WHITE.indexOf(m - 1); // 바로 아래 흰 건반
      keys.push({ m, black: true, x: x0 + (i + 1) * kw - (kw * BLACK_W) / 2, y: top, w: kw * BLACK_W, h: h * BLACK_H });
    }
    lay = { x0, w, top, h, kw, keys, byMidi: new Map(keys.map((k) => [k.m, k])) };
  }

  // 화면의 한 점이 어느 건반 위인지 (없으면 null)
  function hit(x, y) {
    if (x < lay.x0 || x >= lay.x0 + lay.w || y < lay.top || y > lay.top + lay.h) return null;
    for (const k of lay.keys) {
      if (k.black && x >= k.x && x < k.x + k.w && y <= k.y + k.h) return k.m;
    }
    return WHITE[Math.min(WHITE.length - 1, Math.floor((x - lay.x0) / lay.kw))];
  }

  function release(f) {
    if (f.key === null) return;
    const v = VOICES[voice];
    if (v.damp) f.sound?.stop(v.damp);
    f.key = null; f.sound = null; f.cand = null;
  }

  function press(app, f, key, color) {
    release(f);
    const v = VOICES[voice];
    f.key = key;
    f.sound = app.sfx.note(freq(key), v.id, v.vol);
    lit.set(key, { color, t: app.t });
    const k = lay.byMidi.get(key);
    notesFx.push({
      x: k.x + k.w / 2, y: k.y, vy: -90 - Math.random() * 50, vx: (Math.random() - 0.5) * 40,
      life: 1.1, color, ch: Math.random() < 0.5 ? '♪' : '♫',
    });

    if (song >= 0 && !restartT && key === SONGS[song].notes[step]) {
      step++;
      for (let i = 0; i < 6; i++) {
        notesFx.push({
          x: k.x + k.w / 2, y: k.y + k.h * 0.5, vy: -60 - Math.random() * 160, vx: (Math.random() - 0.5) * 220,
          life: 0.7, color: C.accent, ch: '✦',
        });
      }
      if (step >= SONGS[song].notes.length) {
        app.cheer('참 잘했어요! 🎉');
        setTimeout(() => app.sfx.win(), 450);
        restartT = 3.2;
      }
      showProgress(app);
    }
  }

  function showProgress(app) {
    app.setScore(song >= 0 ? `${Math.min(step, SONGS[song].notes.length)}/${SONGS[song].notes.length}` : '');
  }

  function setSong(app, i) {
    song = i;
    step = 0;
    restartT = 0;
    songBtn.querySelector('.lbl').textContent = song >= 0 ? SONGS[song].name : '노래 따라 치기';
    showProgress(app);
    app.setHint(song >= 0
      ? `🎵 ${SONGS[song].name} — 노랗게 빛나는 건반을 차례로 짚어 보세요`
      : '자유 연주예요. 마음대로 쳐 보세요 🎹', 5);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.closePath();
  }

  return {
    id: 'piano',
    emoji: '🎹',
    name: '피아노',
    hint: '☝️ 손가락 끝으로 건반을 콕 짚어 보세요. 아래로 뺐다가 다시 짚으면 또 소리가 나요',
    demoHint: '마우스를 건반 위로 움직이면 소리가 나요. 건반 밖으로 나갔다 들어오면 다시 쳐요',

    enter(app) {
      layout(app);
      const btns = app.setTools([
        {
          emoji: VOICES[voice].emoji, label: VOICES[voice].label,
          onClick: (b) => {
            fingers.forEach(release);
            voice = (voice + 1) % VOICES.length;
            b.querySelector('.emo').textContent = VOICES[voice].emoji;
            b.querySelector('.lbl').textContent = VOICES[voice].label;
            app.sfx.note(freq(72), VOICES[voice].id, VOICES[voice].vol);
          },
        },
        {
          emoji: '🎵', label: '노래 따라 치기', time: 1.1,
          onClick: () => setSong(app, song + 1 >= SONGS.length ? -1 : song + 1),
        },
      ]);
      songBtn = btns[1];
      songBtn.querySelector('.lbl').textContent = song >= 0 ? SONGS[song].name : '노래 따라 치기';
      step = 0; restartT = 0;
      showProgress(app);
    },

    exit() {
      fingers.forEach(release);
      lit.clear();
      notesFx = [];
    },

    resize(app) { layout(app); },

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;
      if (!lay) layout(app);

      if (restartT) {
        restartT -= dt;
        if (restartT <= 0) { restartT = 0; step = 0; showProgress(app); }
      }

      // ── 손가락 → 건반 ──
      // 편 손가락만 건반을 누른다 (접은 손가락은 지나가도 소리가 나지 않는다)
      const use = app.demo ? [1] : [1, 2, 3, 4];
      const slack = app.H * 0.03;
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        const h = hands.find((x) => x.slot === slot);
        for (let fi = 0; fi < 5; fi++) {
          const f = fingers[slot * 5 + fi];
          if (!h || !use.includes(fi) || !h.ext[fi]) { release(f); continue; }
          if (h.stale) continue;
          const p = h.tips[fi];
          let key = hit(p.x, p.y);
          // 건반 아래 끝에서 떨리는 동안은 누른 채로 둔다
          if (key === null && f.key !== null && p.y <= lay.top + lay.h + slack && p.y >= lay.top - slack
            && p.x >= lay.x0 - slack && p.x <= lay.x0 + lay.w + slack) key = f.key;
          if (key === f.key) { f.cand = null; continue; }
          if (key === null) { release(f); continue; }
          if (f.key === null) { press(app, f, key, fingerColor(slot, fi)); continue; }
          // 옆 건반으로 넘어갈 때는 잠깐(0.04초) 머물러야 바뀐다 — 경계에서 따닥거리지 않게
          if (f.cand !== key) { f.cand = key; f.candT = t; }
          else if (t - f.candT > 0.04) press(app, f, key, fingerColor(slot, fi));
        }
      }
      const held = new Set();
      for (const f of fingers) if (f.key !== null) held.add(f.key);

      // ── 건반 그리기 ──
      const target = song >= 0 && !restartT ? SONGS[song].notes[step] : null;
      const rad = Math.min(14, lay.kw * 0.14);
      ctx.save();
      ctx.lineJoin = 'round';
      for (const k of lay.keys) {
        const l = lit.get(k.m);
        const glow = held.has(k.m) ? 1 : l ? Math.max(0, 1 - (t - l.t) / 0.35) : 0;
        const inset = k.black ? 0 : 2;
        roundRect(ctx, k.x + inset, k.y, k.w - inset * 2, k.h, k.black ? rad * 0.7 : rad);
        ctx.globalAlpha = 1;
        ctx.fillStyle = k.black ? 'rgba(13, 13, 18, 0.92)' : 'rgba(255, 255, 255, 0.82)';
        ctx.fill();
        if (glow > 0 && l) {
          ctx.globalAlpha = 0.85 * glow;
          ctx.fillStyle = l.color;
          ctx.fill();
        }
        if (k.m === target) {
          ctx.globalAlpha = 0.55 + Math.sin(t * 7) * 0.25;
          ctx.fillStyle = C.accent;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = k.black ? 'rgba(255, 255, 255, 0.3)' : 'rgba(13, 13, 18, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (!k.black) {
          ctx.fillStyle = 'rgba(13, 13, 18, 0.78)';
          ctx.font = font(Math.min(22, lay.kw * 0.34), 800);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(SOLFEGE[k.m % 12], k.x + k.w / 2, k.y + k.h - lay.h * 0.07);
        }
      }

      // 다음에 누를 건반 아래에서 별이 통통 튄다
      if (target !== null) {
        const k = lay.byMidi.get(target);
        const bounce = Math.abs(Math.sin(t * 5)) * lay.h * 0.08;
        ctx.font = `${Math.min(56, lay.kw * 0.55)}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('👆', k.x + k.w / 2, lay.top + lay.h + lay.h * 0.05 + bounce);
      }

      // 건반에서 음표가 날아오른다
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const n of notesFx) {
        n.life -= dt;
        n.x += n.vx * dt; n.y += n.vy * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, n.life) * 2);
        ctx.fillStyle = n.color;
        ctx.font = `${n.ch === '✦' ? 26 : 44}px serif`;
        ctx.fillText(n.ch, n.x, n.y);
      }
      notesFx = notesFx.filter((n) => n.life > 0);
      ctx.restore();
    },
  };
}
