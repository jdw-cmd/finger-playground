// 🔤 영어 단어 — 그림과 뜻을 보고, 떠다니는 알파벳 방울을 순서대로 검지로 눌러 단어를 만든다.
// 다 만들면 영어 발음과 우리말 뜻을 소리 내어 읽어 준다. 틀려도 점수는 깎이지 않는다.

import { C, label, drawEmoji, snap, font } from '../ui.js';

const WORDS = {
  easy: [
    ['CAT', '🐱', '고양이'], ['DOG', '🐶', '강아지'], ['PIG', '🐷', '돼지'], ['COW', '🐮', '소'], ['BEE', '🐝', '벌'],
    ['ANT', '🐜', '개미'], ['FOX', '🦊', '여우'], ['OWL', '🦉', '부엉이'], ['BUS', '🚌', '버스'], ['CAR', '🚗', '자동차'],
    ['SUN', '☀️', '해'], ['HAT', '🎩', '모자'], ['EGG', '🥚', '달걀'], ['CUP', '☕', '컵'], ['BOX', '📦', '상자'],
    ['KEY', '🔑', '열쇠'], ['BED', '🛏️', '침대'], ['ICE', '🧊', '얼음'], ['MAP', '🗺️', '지도'], ['PEN', '🖊️', '펜'],
  ],
  normal: [
    ['FISH', '🐟', '물고기'], ['BIRD', '🐦', '새'], ['FROG', '🐸', '개구리'], ['LION', '🦁', '사자'], ['BEAR', '🐻', '곰'],
    ['DUCK', '🦆', '오리'], ['CAKE', '🍰', '케이크'], ['MILK', '🥛', '우유'], ['BOOK', '📕', '책'], ['BALL', '⚽', '공'],
    ['TREE', '🌳', '나무'], ['STAR', '⭐', '별'], ['MOON', '🌙', '달'], ['RAIN', '🌧️', '비'], ['SHIP', '🚢', '배'],
    ['BIKE', '🚲', '자전거'], ['DOOR', '🚪', '문'], ['HAND', '✋', '손'], ['CORN', '🌽', '옥수수'], ['SOCK', '🧦', '양말'],
  ],
  hard: [
    ['APPLE', '🍎', '사과'], ['GRAPE', '🍇', '포도'], ['LEMON', '🍋', '레몬'], ['MOUSE', '🐭', '쥐'], ['HORSE', '🐴', '말'],
    ['TIGER', '🐯', '호랑이'], ['ROBOT', '🤖', '로봇'], ['PIZZA', '🍕', '피자'], ['CLOCK', '⏰', '시계'], ['HOUSE', '🏠', '집'],
    ['TRAIN', '🚆', '기차'], ['PLANE', '✈️', '비행기'], ['SNAKE', '🐍', '뱀'], ['WHALE', '🐋', '고래'], ['PANDA', '🐼', '판다'],
    ['RABBIT', '🐰', '토끼'], ['BANANA', '🍌', '바나나'], ['ROCKET', '🚀', '로켓'], ['FLOWER', '🌸', '꽃'], ['PENCIL', '✏️', '연필'],
  ],
};
const LEVELS = [
  { id: 'easy', emoji: '🌱', name: '세 글자', extra: 2 },
  { id: 'normal', emoji: '🌿', name: '네 글자', extra: 3 },
  { id: 'hard', emoji: '🌳', name: '다섯 글자+', extra: 3 },
];
const SCALE = [60, 62, 64, 65, 67, 69, 71, 72];
const ABC = 'ABCDEFGHIJKLMNOPRSTUVWY';
const HINT_AFTER = 5;

export function createWordsMode() {
  let level = 'easy';
  let word = null; // [영어, 이모지, 뜻]
  let filled = 0;
  let bubbles = [];
  let flying = [];
  let parts = [];
  let score = 0, count = 0, misses = 0;
  let lastGood = 0, doneT = -9;
  let levelBtn = null;
  let recent = [];

  const geo = (app) => {
    const W = app.W, H = app.H, base = Math.min(W, H), s = app.safe;
    const wide = W > H * 1.15;
    const n = word ? word[0].length : 3;
    const slot = Math.min(base * 0.13, (W * 0.8) / n);
    const band = H - s.top - s.bottom;
    return {
      base, wide,
      emojiY: s.top + band * 0.12,
      slotY: s.top + band * 0.36,
      slot,
      r: Math.min(base * (wide ? 0.06 : 0.068), band * 0.075),
      top: s.top + band * 0.5,
      bottom: H - s.bottom,
      left: s.left + W * 0.04,
      right: W - s.right - W * 0.02,
    };
  };

  function slotX(app, i) {
    const g = geo(app);
    const n = word[0].length;
    return app.W / 2 + (i - (n - 1) / 2) * g.slot;
  }

  function place(app) {
    const g = geo(app);
    const letters = word[0].split('');
    const lv = LEVELS.find((l) => l.id === level);
    const pool = ABC.split('').filter((c) => !letters.includes(c));
    for (let i = 0; i < lv.extra; i++) letters.push(pool.splice((Math.random() * pool.length) | 0, 1)[0]);
    letters.sort(() => Math.random() - 0.5);
    bubbles = [];
    for (const ch of letters) {
      let best = null;
      for (let tries = 0; tries < 60; tries++) {
        const x = g.left + g.r + Math.random() * Math.max(1, g.right - g.left - g.r * 2);
        const y = g.top + g.r + Math.random() * Math.max(1, g.bottom - g.top - g.r * 2);
        const d = Math.min(...bubbles.map((b) => Math.hypot(b.x - x, b.y - y)), 1e9);
        if (!best || d > best.d) best = { x, y, d };
        if (d > g.r * 2.6) break;
      }
      bubbles.push({ ch, x: best.x, y: best.y, ph: Math.random() * 6, shake: 0, cool: 0, born: app.t + bubbles.length * 0.05 });
    }
  }

  function newWord(app) {
    const list = WORDS[level].filter((w) => !recent.includes(w[0]));
    word = list[(Math.random() * list.length) | 0];
    recent = [...recent.slice(-6), word[0]];
    filled = 0;
    misses = 0;
    flying = [];
    lastGood = app.t;
    place(app);
    app.sfx.say(word[0].toLowerCase(), 'en-US');
  }

  const levelLabel = () => `단어 <span class="seg">${LEVELS.find((l) => l.id === level).name}</span>`;
  // 한 칩을 가리킬 때마다 세 글자 → 네 글자 → 다섯 글자+ 차례로 바뀐다
  function nextLevel(app) {
    const i = LEVELS.findIndex((l) => l.id === level);
    level = LEVELS[(i + 1) % LEVELS.length].id;
    if (levelBtn) levelBtn.querySelector('.lbl').innerHTML = levelLabel();
    newWord(app);
  }

  function showScore(app) { app.setScore(`단어 ${count}개 · ${score}점`); }

  function burst(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 150 + Math.random() * 350;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 0.8, r: 3 + Math.random() * 5 });
    }
  }

  function touch(app, b) {
    const need = word[0][filled];
    if (b.ch === need) {
      flying.push({ ch: b.ch, x0: b.x, y0: b.y, i: filled, t: app.t });
      bubbles = bubbles.filter((o) => o !== b);
      app.sfx.note(440 * 2 ** ((SCALE[filled % SCALE.length] - 69) / 12), 'kalimba', 0.8);
      filled++;
      lastGood = app.t;
      if (filled === word[0].length) {
        doneT = app.t;
        count++;
        const gain = 10 + (misses === 0 ? 5 : 0);
        score += gain;
        showScore(app);
        const solved = word;
        setTimeout(() => {
          if (word !== solved) return; // 그 사이 놀이를 나갔거나 다음 단어로 넘어갔다
          app.sfx.say(word[0].toLowerCase(), 'en-US');
          app.sfx.say(word[2], 'ko-KR', true);
          app.sfx.tada();
          app.cheer(`${word[0]} ${word[1]}`);
          for (let i = 0; i < word[0].length; i++) burst(slotX(app, i), geo(app).slotY, 6);
        }, 380);
        setTimeout(() => { if (word && filled === word[0].length) newWord(app); }, 2600);
      }
    } else {
      b.shake = 0.45;
      b.cool = 0.6;
      misses++;
      app.sfx.boing();
    }
  }

  return {
    id: 'words',
    emoji: '🔤',
    name: '영어 단어',
    fingers: [1],
    hint: '🔤 그림을 보고 알파벳 방울을 순서대로 검지로 눌러 단어를 만들어요',
    demoHint: '마우스로 알파벳 방울을 순서대로 건드려 단어를 만들어요',

    enter(app) {
      [levelBtn] = app.setTools([
        { label: levelLabel(), title: '단어 길이 바꾸기', onClick: () => nextLevel(app) },
        { label: '듣기', title: '발음 다시 듣기', onClick: () => word && app.sfx.say(word[0].toLowerCase(), 'en-US') },
        { label: '다음 단어', time: 1.1, onClick: () => newWord(app) },
      ]);
      score = count = 0;
      parts = [];
      showScore(app);
      newWord(app);
    },
    exit() { word = null; bubbles = []; },
    resize(app) { if (word && filled < word[0].length) place(app); },

    update(app, hands, dt) {
      if (!word) return;
      const ctx = app.fx, t = app.t;
      const g = geo(app);
      const n = word[0].length;
      const done = filled === n;

      // ── 손가락으로 방울 누르기 ──
      if (!done) {
        const tips = hands.filter((h) => !h.stale).map((h) => h.tips[1]);
        for (const b of [...bubbles]) {
          b.cool -= dt;
          if (b.cool > 0 || t < b.born + 0.25) continue;
          const by = b.y + Math.sin(t * 1.6 + b.ph) * g.r * 0.12;
          if (tips.some((p) => Math.hypot(p.x - b.x, p.y - by) < g.r * 1.05)) touch(app, b);
        }
      }

      // ── 그림과 뜻 ──
      const pop = done ? snap(Math.min(1, (t - doneT) / 0.3)) : 1;
      drawEmoji(ctx, word[1], app.W / 2, g.emojiY, g.base * 0.13 * (done ? 1 + pop * 0.15 : 1));
      label(ctx, word[2], app.W / 2, g.emojiY + g.base * 0.1, { size: g.base * 0.04, weight: 800 });

      // ── 글자 칸 ──
      for (let i = 0; i < n; i++) {
        const x = slotX(app, i), y = g.slotY;
        const w = g.slot * 0.84, h = g.slot * 0.96;
        const isNext = i === filled && !done;
        ctx.save();
        ctx.fillStyle = i < filled ? C.white : 'rgba(13, 13, 18, 0.45)';
        if (done) ctx.fillStyle = C.accent;
        const jump = done ? Math.max(0, Math.sin((t - doneT) * 9 - i * 0.6)) * g.slot * 0.12 * Math.max(0, 1 - (t - doneT) / 1.5) : 0;
        ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2 - jump, w, h, w * 0.22); ctx.fill();
        if (isNext) {
          ctx.lineWidth = Math.max(3, g.slot * 0.05);
          ctx.strokeStyle = C.accent;
          ctx.globalAlpha = 0.6 + Math.sin(t * 6) * 0.4;
          ctx.stroke();
        }
        ctx.restore();
        const landed = i < filled && !flying.some((f) => f.i === i && t - f.t < 0.35);
        if (landed) {
          ctx.fillStyle = C.ink;
          ctx.font = font(h * 0.62, 900);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(word[0][i], x, y + h * 0.04 - jump);
        }
      }

      // ── 날아가는 글자 ──
      for (const f of flying) {
        const k = Math.min(1, (t - f.t) / 0.35);
        if (k >= 1) continue;
        const s = snap(k);
        const x = f.x0 + (slotX(app, f.i) - f.x0) * s;
        const y = f.y0 + (g.slotY - f.y0) * s - Math.sin(k * Math.PI) * g.base * 0.08;
        ctx.fillStyle = C.accent;
        ctx.beginPath(); ctx.arc(x, y, g.r * (1 - k * 0.3), 0, 7); ctx.fill();
        ctx.fillStyle = C.ink;
        ctx.font = font(g.r * 1.05, 900);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(f.ch, x, y + g.r * 0.05);
      }

      // ── 알파벳 방울 ──
      const hintOn = !done && t - lastGood > HINT_AFTER;
      for (const b of bubbles) {
        const appear = snap(Math.min(1, Math.max(0, (t - b.born) / 0.35)));
        if (appear <= 0) continue;
        b.shake = Math.max(0, b.shake - dt);
        const x = b.x + Math.sin(b.shake * 50) * b.shake * g.r * 0.5;
        const y = b.y + Math.sin(t * 1.6 + b.ph) * g.r * 0.12;
        const r = g.r * appear;
        const glow = hintOn && b.ch === word[0][filled];
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.lineWidth = Math.max(2, r * 0.07);
        ctx.strokeStyle = glow ? C.accent : 'rgba(255, 255, 255, 0.75)';
        if (glow) { ctx.shadowColor = C.accent; ctx.shadowBlur = r * 0.6 * (0.6 + Math.sin(t * 7) * 0.4); }
        ctx.stroke();
        ctx.restore();
        label(ctx, b.ch, x, y + r * 0.04, { size: r * 1.05, weight: 900, color: b.shake > 0 ? C.bad : C.white });
      }

      ctx.save();
      ctx.fillStyle = C.accent;
      for (const p of parts) {
        p.life -= dt;
        p.vy += 700 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, p.life / 0.8);
        ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r * 1.6);
      }
      ctx.restore();
      parts = parts.filter((p) => p.life > 0);
    },
  };
}
