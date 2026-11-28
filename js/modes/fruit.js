// 🍉 과일 자르기 — 아래에서 튀어 오르는 과일을 검지손가락으로 휙 그어 반으로 가른다.
// 입을 크게 벌려 과일을 받아먹을 수도 있다(얼굴 인식). 💣 폭탄을 건드리면 점수가 깎인다.
// 한 번에 여러 개를 가르면 "연속" 점수가 붙고, 60초 도전으로 기록을 겨룰 수 있다.
// 이름을 정해 두면 사람마다 최고 기록이 이 기기에 남는다. 가끔 보너스 타임에는 거대한 과일이 나와
// 여러 번 빠르게 그어야(연타) 터진다.

import { MAX_HANDS, fingerColor } from '../hands.js';

const FRUITS = [
  { e: '🍎', juice: '#ff5a5a', flesh: '#fff3d6' },
  { e: '🍊', juice: '#ff9f1c', flesh: '#ffd08a' },
  { e: '🍋', juice: '#ffe14d', flesh: '#fff7b0' },
  { e: '🍉', juice: '#ff4d6d', flesh: '#ff7a90' },
  { e: '🍇', juice: '#a56bff', flesh: '#dcc8ff' },
  { e: '🍓', juice: '#ff3355', flesh: '#ffc2cc' },
  { e: '🍑', juice: '#ff9e80', flesh: '#ffe0b3' },
  { e: '🥝', juice: '#8bd450', flesh: '#c9f29b' },
  { e: '🍍', juice: '#ffd23f', flesh: '#fff0a3' },
  { e: '🍐', juice: '#c7e86b', flesh: '#f4ffd1' },
];
const STAR = { e: '🌟', juice: '#ffe14d', flesh: '#ffffff', star: true };
const BOMB = { e: '💣', juice: '#ff7a1a', flesh: '#333', bomb: true };
const BOMB_PENALTY = 5;
const EAT_POINTS = 2;
const CHEERS = ['최고야!', '멋져요!', '우와!', '대단해!', '싹둑싹둑!'];
const TRAIL_LIFE = 0.22;
const ROUND_SECONDS = 60;
const pick = (a) => a[(Math.random() * a.length) | 0];
const BONUS_SECONDS = 7;
const BONUS_REWARD = 10;
const MEDALS = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣'];

// ── 플레이어 기록 (이 기기의 브라우저에 저장) ───────────
const STORE_KEY = 'finger-toy:fruit:players';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function loadStore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (d && typeof d.players === 'object') return d;
  } catch { /* 저장소를 못 쓰면 이번 놀이 동안만 기억한다 */ }
  return { current: '', players: {} };
}
function saveStore(d) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(d)); } catch { /* 무시 */ }
}

// 이모지를 한 번만 그려 두고 계속 다시 쓴다 (반쪽으로 잘라 그리기 쉽게)
const sprites = new Map();
function sprite(emoji) {
  let c = sprites.get(emoji);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 192;
    const g = c.getContext('2d');
    g.font = '150px serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, 96, 104);
    sprites.set(emoji, c);
  }
  return c;
}

// 점 c에서 선분 a→b까지의 거리
function distToSeg(c, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const k = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len2));
  return Math.hypot(c.x - (a.x + dx * k), c.y - (a.y + dy * k));
}

export function createFruitMode() {
  let fruits = [], halves = [], drops = [], splats = [], popups = [];
  let score = 0;
  const store = loadStore();
  let dialog = null; // 이름 입력 창
  let bonus = null; // { f: 거대한 과일, left, hp, max }
  let bonusT = 16; // 다음 보너스 타임까지 남은 시간
  let spawnT = 0;
  let round = null; // { left: 남은 초 }
  let roundBtn = null;
  let shake = 0; // 폭탄이 터지면 화면이 잠깐 붉어진다
  const blades = Array.from({ length: MAX_HANDS }, () => ({ pts: [], combo: 0, comboT: 0, swishT: 0, hitT: 0 }));

  const me = () => store.current || '';
  const bestOf = (name) => store.players[name]?.best || 0;

  function showScore(app, bump) {
    const who = me() ? `👤 ${me()}  ` : '';
    const text = round ? `${who}⭐ ${score}  ⏱️ ${Math.ceil(round.left)}` : `${who}⭐ ${score}`;
    if (bump) app.setScore(text);
    else app.els.score.textContent = text;
  }

  // 왼쪽에 기록판을 보여 준다. 이름을 누르면 그 사람 차례가 된다.
  function showBoard(app) {
    const rows = Object.entries(store.players).sort((a, b) => b[1].best - a[1].best).slice(0, 6);
    const btns = app.setSide(rows.map(([name, r], i) => ({
      label: `<b>${MEDALS[i]} ${r.best}</b>${esc(name)}`, cls: 'item', time: 0.9, title: `${name} 최고 ${r.best}점`,
      onClick: () => choose(app, name),
    })));
    btns.forEach((b, i) => b.classList.toggle('active', rows[i][0] === me()));
  }

  function choose(app, name) {
    name = name.trim().slice(0, 8);
    if (!name) return;
    store.current = name;
    store.players[name] ||= { best: 0, plays: 0 };
    saveStore(store);
    showBoard(app);
    reset(app);
    app.setHint(bestOf(name)
      ? `👤 ${name} 차례! 최고 기록은 ${bestOf(name)}점이에요. ⏱️ 60초 도전으로 기록을 깨 보세요`
      : `👤 ${name} 차례! ⏱️ 60초 도전을 누르면 기록이 남아요`, 6);
  }

  // 이름 입력 창: 글자는 키보드로 넣고, 전에 놀았던 이름은 눌러서 고른다
  function openNames(app) {
    closeNames();
    dialog = document.createElement('div');
    dialog.id = 'names';
    const names = Object.keys(store.players);
    dialog.innerHTML = `
      <form class="card">
        <h2>👤 누가 할까요?</h2>
        <input name="who" maxlength="8" autocomplete="off" placeholder="이름을 써 주세요" value="${esc(me())}">
        <div class="chips">${names.map((n) => `<button type="button" class="chip" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>
        <div class="row">
          <button type="submit" class="ok">확인</button>
          <button type="button" class="cancel">닫기</button>
        </div>
        ${names.length ? '<button type="button" class="wipe">기록 모두 지우기</button>' : ''}
      </form>`;
    const form = dialog.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = form.who.value;
      closeNames();
      choose(app, v);
    });
    form.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (chip) { closeNames(); choose(app, chip.dataset.n); }
      else if (e.target.closest('.cancel')) closeNames();
      else if (e.target.closest('.wipe')) {
        if (!e.target.dataset.sure) { e.target.dataset.sure = '1'; e.target.textContent = '정말 지울까요? 한 번 더 누르면 지워져요'; return; }
        store.players = {}; store.current = '';
        saveStore(store);
        closeNames();
        showBoard(app);
        reset(app);
      }
    });
    // 글자를 쓰는 동안 놀이 단축키(스페이스바, 숫자)가 먹지 않게 한다
    for (const ev of ['keydown', 'keyup', 'pointerdown']) dialog.addEventListener(ev, (e) => e.stopPropagation());
    app.els.stage.appendChild(dialog);
    form.who.focus();
  }
  function closeNames() { dialog?.remove(); dialog = null; }

  // ── 보너스 타임: 거대한 과일을 연타로 터뜨린다 ──
  function startBonus(app, hands) {
    const base = Math.min(app.W, app.H);
    const max = 14 + Math.min(4, Math.max(0, hands - 1)) * 4;
    fruits = fruits.filter((f) => !f.kind.bomb); // 보너스 동안에는 폭탄이 없다
    bonus = {
      f: { kind: pick(FRUITS), r: base * 0.25, x: app.W / 2, y: app.H + base * 0.3, rot: 0, squish: 0 },
      left: BONUS_SECONDS, hp: max, max, leaving: false,
    };
    app.cheer('🎉 보너스 타임!');
    app.setHint('거대한 과일이에요! 손가락으로 빠르게 여러 번 그어 터뜨려요', 4);
    app.sfx.tada();
  }

  function hitBonus(app, at, ang) {
    const f = bonus.f;
    bonus.hp--;
    score += 1;
    f.squish = 1;
    showScore(app, true);
    for (let i = 0; i < 9; i++) {
      const a = ang + (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.8;
      const v = 200 + Math.random() * 420;
      drops.push({
        x: at.x, y: at.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80,
        life: 0.4 + Math.random() * 0.4, max: 0.8, size: 4 + Math.random() * 7, color: f.kind.juice,
      });
    }
    popups.push({ x: at.x, y: at.y - 20, life: 0.6, text: '+1' });
    app.sfx.slice();
    if (bonus.hp > 0) return;
    // 터졌다!
    score += BONUS_REWARD;
    showScore(app, true);
    for (const sgn of [-1, 1]) {
      halves.push({
        kind: f.kind, r: f.r, x: f.x, y: f.y, vx: sgn * 320, vy: -380,
        base: f.rot, cut: Math.PI / 2, side: sgn, rot: 0, vr: sgn * 3, life: 2.4,
      });
    }
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, v = 250 + Math.random() * 500;
      halves.push({
        kind: pick(FRUITS), r: f.r * 0.22, x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 250,
        base: 0, cut: a, side: Math.random() < 0.5 ? -1 : 1, rot: 0, vr: (Math.random() - 0.5) * 10, life: 2,
      });
    }
    burst(f, 70, 760, f.kind.juice);
    popups.push({ x: f.x, y: f.y, life: 1.4, gold: true, text: `펑! +${BONUS_REWARD}` });
    app.cheer('🍉 대박!');
    app.sfx.firework();
    app.sfx.coin();
    bonus = null;
    bonusT = 20 + Math.random() * 8;
    spawnT = 0.6;
  }

  function toss(app, delay) {
    const base = Math.min(app.W, app.H);
    const roll = Math.random();
    const kind = roll < 0.08 ? STAR : roll < 0.2 ? BOMB : pick(FRUITS);
    const r = base * (kind.star || kind.bomb ? 0.075 : 0.07 + Math.random() * 0.025);
    const g = app.H * 1.0;
    const x = app.W * (0.12 + Math.random() * 0.76);
    const rise = app.H * (0.45 + Math.random() * 0.3) + r;
    fruits.push({
      kind, r, x, y: app.H + r,
      vx: (app.W * 0.5 - x) * (0.15 + Math.random() * 0.4),
      vy: -Math.sqrt(2 * g * rise),
      rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 4,
      delay,
    });
  }

  function reset(app) {
    fruits = []; halves = []; drops = []; splats = []; popups = [];
    blades.forEach((b) => { b.pts.length = 0; b.combo = 0; });
    bonus = null;
    bonusT = 14 + Math.random() * 6;
    score = 0;
    spawnT = 0.4;
    round = null;
    if (roundBtn) roundBtn.querySelector('.lbl').textContent = '60초 도전';
    showScore(app, true);
  }

  function startRound(app) {
    reset(app);
    round = { left: ROUND_SECONDS, beeped: 4 };
    roundBtn.querySelector('.lbl').textContent = '처음부터';
    showScore(app, true);
    app.setHint('⏱️ 60초 동안 과일을 최대한 많이 잘라 보세요!', 4);
  }

  function endRound(app) {
    round = null;
    roundBtn.querySelector('.lbl').textContent = '60초 도전';
    bonus = null;
    // 이름을 정하지 않았으면 "손님" 기록으로 남긴다
    const name = me() || '손님';
    const rec = (store.players[name] ||= { best: 0, plays: 0 });
    const record = score > rec.best;
    rec.best = Math.max(rec.best, score);
    rec.plays++;
    saveStore(store);
    showBoard(app);
    app.cheer(`끝! ⭐ ${score}`);
    app.sfx.win();
    app.setHint(record
      ? `🏆 ${name}의 새 기록이에요! ${score}점`
      : `${name} ${score}점! 최고 기록은 ${rec.best}점이에요`, 7);
    showScore(app, true);
  }

  function burst(f, n, speed, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      drops.push({
        x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: 0.45 + Math.random() * 0.5, max: 0.95,
        size: 3 + Math.random() * 7, color: typeof color === 'function' ? color() : color,
      });
    }
  }

  // 폭탄을 건드렸다: 쾅! 점수가 깎인다 (0점 아래로는 내려가지 않는다)
  function explode(app, f, blade) {
    const lost = Math.min(score, BOMB_PENALTY);
    score -= lost;
    if (blade) blade.combo = 0;
    showScore(app, true);
    burst(f, 46, 620, () => pick(['#ff7a1a', '#ffd23f', '#ff3b3b', '#555']));
    popups.push({ x: f.x, y: f.y - f.r * 0.6, life: 1.1, bad: true, text: lost ? `💥 -${lost}` : '💥 쾅!' });
    shake = 0.35;
    app.sfx.bomb();
  }

  // 입으로 받아먹었다
  function eat(app, f) {
    const before = score;
    score += EAT_POINTS + (f.kind.star ? 4 : 0);
    showScore(app, true);
    burst(f, 12, 260, f.kind.juice);
    popups.push({ x: f.x, y: f.y - f.r, life: 1, gold: true, text: `냠냠! +${score - before}` });
    app.sfx.munch();
    if (f.kind.star) app.sfx.sparkle();
    if (!round && Math.floor(score / 10) > Math.floor(before / 10)) {
      app.cheer(`${pick(CHEERS)} 🎉`);
      app.sfx.tada();
    }
  }

  function slice(app, f, ang, blade) {
    if (f.kind.bomb) { explode(app, f, blade); return; }
    const before = score;
    const t = app.t;
    blade.combo = t - blade.comboT < 0.5 ? blade.combo + 1 : 1;
    blade.comboT = t;
    const pts = (f.kind.star ? 5 : 1) + (blade.combo >= 2 ? 1 : 0);
    score += pts;
    showScore(app, true);

    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (const s of [-1, 1]) {
      halves.push({
        kind: f.kind, r: f.r, x: f.x + nx * s * f.r * 0.15, y: f.y + ny * s * f.r * 0.15,
        vx: f.vx * 0.6 + nx * s * 170 + Math.cos(ang) * 70,
        vy: Math.min(f.vy, 0) * 0.35 + ny * s * 170 - 90,
        base: f.rot, cut: ang, side: s, rot: 0, vr: s * (2 + Math.random() * 3), life: 2.2,
      });
    }
    const n = f.kind.star ? 30 : 16;
    for (let i = 0; i < n; i++) {
      const a = ang + (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.6;
      const v = 150 + Math.random() * 380;
      drops.push({
        x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60,
        life: 0.45 + Math.random() * 0.45, max: 0.9,
        size: 3 + Math.random() * 6, color: f.kind.juice,
      });
    }
    splats.push({
      x: f.x, y: f.y, color: f.kind.juice, life: 1.6,
      blobs: Array.from({ length: 6 }, () => ({
        dx: (Math.random() - 0.5) * f.r * 2.2, dy: (Math.random() - 0.5) * f.r * 2.2,
        r: f.r * (0.15 + Math.random() * 0.4),
      })),
    });
    popups.push({
      x: f.x, y: f.y - f.r * 0.6, life: 0.9, gold: f.kind.star || blade.combo >= 2,
      text: blade.combo >= 2 ? `${blade.combo}연속! +${pts}` : `+${pts}`,
    });

    app.sfx.slice();
    if (f.kind.star) app.sfx.sparkle();
    else if (blade.combo >= 2) app.sfx.coin();
    if (!round && Math.floor(score / 10) > Math.floor(before / 10)) {
      app.cheer(`${pick(CHEERS)} 🎉`);
      app.sfx.tada();
    }
  }

  function drawHalf(ctx, h) {
    const d = h.r * 2.4;
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(h.rot);
    ctx.rotate(h.cut);
    // 자른 선의 한쪽만 보이게 가린다
    ctx.beginPath();
    ctx.rect(-d, h.side > 0 ? 0 : -d, d * 2, d);
    ctx.clip();
    ctx.rotate(h.base - h.cut);
    ctx.drawImage(sprite(h.kind.e), -d / 2, -d / 2, d, d);
    ctx.rotate(h.cut - h.base);
    // 잘린 면
    ctx.strokeStyle = h.kind.flesh;
    ctx.lineWidth = h.r * 0.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-h.r * 0.72, 0);
    ctx.lineTo(h.r * 0.72, 0);
    ctx.stroke();
    ctx.restore();
  }

  return {
    id: 'fruit',
    emoji: '🍉',
    name: '과일 자르기',
    fingers: [1],
    hint: '☝️ 손가락을 휙! 그어 과일을 자르거나, 😮 입을 크게 벌려 받아먹어요. 💣 폭탄은 피하세요!',
    demoHint: '마우스를 빠르게 움직여 과일을 그어 보세요. 스페이스바를 누르면 입을 벌려요. 💣 폭탄은 피하세요!',

    enter(app) {
      const btns = app.setTools([
        { emoji: '⏱️', label: '60초 도전', time: 1.2, onClick: () => startRound(app) },
        { emoji: '👤', label: '이름', time: 1.2, onClick: () => openNames(app) },
        { emoji: '🔄', label: '다시 하기', time: 1.2, onClick: () => reset(app) },
      ]);
      roundBtn = btns[0];
      showBoard(app);
      reset(app);
      app.face.load(); // 얼굴 인식은 이 놀이에 들어올 때 처음 불러온다
    },
    exit() { round = null; bonus = null; closeNames(); },

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;
      const base = Math.min(app.W, app.H);
      const g = app.H * 1.0;

      // ── 시간 도전 ──
      if (round) {
        const prev = Math.ceil(round.left);
        round.left -= dt;
        const now = Math.ceil(round.left);
        if (round.left <= 0) endRound(app);
        else if (now !== prev) {
          showScore(app, false);
          if (now <= 3 && now < round.beeped) { round.beeped = now; app.sfx.beep(); }
        }
      }

      // ── 과일 던지기: 손이 많을수록(여럿이 놀수록) 더 많이 ──
      const extra = Math.max(0, hands.length - 2);
      spawnT -= dt;
      if (!bonus) {
        bonusT -= dt;
        // 끝나기 직전에는 시작하지 않는다
        if (bonusT <= 0 && hands.length && (!round || round.left > BONUS_SECONDS + 3)) startBonus(app, hands.length);
      }
      if (spawnT <= 0 && !bonus) {
        const n = 1 + (Math.random() < 0.5) + (Math.random() < 0.2) + Math.round(extra * 0.6);
        for (let i = 0; i < n; i++) toss(app, i * 0.14);
        spawnT = (1.0 + Math.random() * 0.8) / (round ? 1.3 : 1);
      }

      // ── 칼날(검지 끝) 움직임과 자르기 ──
      const minSpeed = base * 0.5;
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        const b = blades[slot];
        while (b.pts.length && t - b.pts[0].t > TRAIL_LIFE) b.pts.shift();
        const h = hands.find((x) => x.slot === slot);
        if (!h || h.stale) continue;
        const p = h.tips[1];
        const q = b.pts[b.pts.length - 1];
        if (!q) { b.pts.push({ x: p.x, y: p.y, t }); continue; }
        const moved = Math.hypot(p.x - q.x, p.y - q.y);
        if (moved < 2) { q.t = t; continue; }
        const speed = moved / Math.max(0.008, t - q.t);
        if (speed > minSpeed) {
          const ang = Math.atan2(p.y - q.y, p.x - q.x);
          const reach = h.size * 0.12;
          if (bonus && !bonus.leaving && t - b.hitT > 0.09 && distToSeg(bonus.f, q, p) < bonus.f.r * 0.9 + reach) {
            b.hitT = t;
            hitBonus(app, p, ang);
          }
          for (const f of fruits) {
            if (f.delay > 0 || f.dead) continue;
            if (distToSeg(f, q, p) < f.r * 0.95 + reach) { f.dead = true; slice(app, f, ang, b); }
          }
          if (speed > base * 2.2 && t - b.swishT > 0.3) { b.swishT = t; app.sfx.swish(0.35); }
        }
        b.pts.push({ x: p.x, y: p.y, t });
      }

      // ── 입으로 받아먹기 ──
      const mouths = app.face.update(performance.now(), app.W, app.H);
      for (const m of mouths) {
        if (!m.open) continue;
        const reach = Math.max(m.w * 0.75, base * 0.05);
        for (const f of fruits) {
          if (f.delay > 0 || f.dead || f.kind.bomb) continue;
          if (Math.hypot(f.x - m.x, f.y - m.y) < reach + f.r * 0.6) { f.dead = true; eat(app, f); }
        }
      }

      // ── 그리기 ──
      ctx.save();
      if (shake > 0) {
        shake -= dt;
        ctx.globalAlpha = Math.max(0, shake / 0.35) * 0.35;
        ctx.fillStyle = '#ff3b3b';
        ctx.fillRect(0, 0, app.W, app.H);
        ctx.globalAlpha = 1;
      }
      // 입 표시: 다물면 점선 고리, 벌리면 환하게 커진다
      for (const m of mouths) {
        const r = Math.max(m.w * 0.75, base * 0.05) * (m.open ? 1.15 : 0.9);
        ctx.beginPath();
        ctx.arc(m.x, m.y, r, 0, 7);
        ctx.lineWidth = m.open ? 6 : 3;
        ctx.strokeStyle = m.open ? '#ffe14d' : 'rgba(255, 255, 255, 0.6)';
        ctx.setLineDash(m.open ? [] : [8, 8]);
        ctx.stroke();
        ctx.setLineDash([]);
        if (m.open) {
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = '#ffe14d';
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      for (const s of splats) {
        s.life -= dt;
        ctx.globalAlpha = Math.max(0, s.life / 1.6) * 0.45;
        ctx.fillStyle = s.color;
        for (const o of s.blobs) {
          ctx.beginPath(); ctx.arc(s.x + o.dx, s.y + o.dy, o.r, 0, 7); ctx.fill();
        }
      }
      splats = splats.filter((s) => s.life > 0);
      ctx.globalAlpha = 1;

      for (const f of fruits) {
        if (f.delay > 0) {
          f.delay -= dt;
          if (f.delay <= 0) app.sfx.toss();
          continue;
        }
        f.vy += g * dt;
        f.x += f.vx * dt; f.y += f.vy * dt;
        f.rot += f.vr * dt;
        if (f.y > app.H + f.r * 1.5 && f.vy > 0) f.dead = true;
        if (f.dead) continue;
        const d = f.r * 2.4;
        if (f.kind.star || f.kind.bomb) {
          ctx.globalAlpha = 0.35 + Math.sin(t * (f.kind.bomb ? 14 : 8)) * 0.12;
          ctx.fillStyle = f.kind.bomb ? '#ff3b3b' : '#ffe14d';
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 1.5, 0, 7); ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.drawImage(sprite(f.kind.e), -d / 2, -d / 2, d, d);
        ctx.restore();
      }
      fruits = fruits.filter((f) => !f.dead);

      // 거대한 보너스 과일
      if (bonus) {
        const f = bonus.f;
        bonus.left -= dt;
        if (bonus.left <= 0 && !bonus.leaving) {
          bonus.leaving = true;
          app.setHint('아깝다! 다음 보너스 타임에 다시 도전해요', 3);
        }
        const targetY = bonus.leaving ? app.H + f.r * 2.5 : app.H * 0.52;
        f.y += (targetY - f.y) * (1 - Math.exp(-(bonus.leaving ? 2.2 : 5) * dt));
        f.squish = Math.max(0, f.squish - dt * 7);
        f.rot = Math.sin(t * 2.2) * 0.12 + f.squish * Math.sin(t * 60) * 0.08;
        const k = 1 + Math.sin(t * 5) * 0.03 - f.squish * 0.1;
        const d = f.r * 2.4 * k;
        ctx.globalAlpha = 0.3 + Math.sin(t * 9) * 0.1;
        ctx.fillStyle = '#ffe14d';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 1.25, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.drawImage(sprite(f.kind.e), -d / 2, -d / 2, d, d);
        ctx.restore();
        if (!bonus.leaving) {
          // 남은 힘(막대)과 남은 시간
          const bw = f.r * 1.8, bh = Math.max(10, f.r * 0.1), bx = f.x - bw / 2, by = f.y - f.r * 1.45;
          ctx.fillStyle = 'rgba(13, 16, 48, 0.7)';
          ctx.fillRect(bx - 3, by - 3, bw + 6, bh + 6);
          ctx.fillStyle = '#ffe14d';
          ctx.fillRect(bx, by, bw * (bonus.hp / bonus.max), bh);
          ctx.font = `${Math.round(f.r * 0.28)}px Jua, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.lineWidth = 6;
          ctx.strokeStyle = 'rgba(13, 16, 48, 0.75)';
          const label = `연타! ⏱️ ${Math.ceil(bonus.left)}`;
          ctx.strokeText(label, f.x, by - 8);
          ctx.fillStyle = '#fff';
          ctx.fillText(label, f.x, by - 8);
        } else if (f.y > app.H + f.r * 1.5) {
          bonus = null;
          bonusT = 18 + Math.random() * 8;
          spawnT = 0.4;
        }
      }

      for (const h of halves) {
        h.life -= dt;
        h.vy += g * dt;
        h.x += h.vx * dt; h.y += h.vy * dt;
        h.rot += h.vr * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, h.life) * 2);
        drawHalf(ctx, h);
      }
      halves = halves.filter((h) => h.life > 0 && h.y < app.H + h.r * 2);

      for (const d of drops) {
        d.life -= dt;
        d.vy += 900 * dt;
        d.x += d.vx * dt; d.y += d.vy * dt;
        ctx.globalAlpha = Math.max(0, d.life / d.max);
        ctx.fillStyle = d.color;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.size, 0, 7); ctx.fill();
      }
      drops = drops.filter((d) => d.life > 0);

      // 칼날 자국: 머리는 굵고 꼬리는 가늘게
      ctx.lineCap = 'round';
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        const pts = blades[slot].pts;
        for (let i = 1; i < pts.length; i++) {
          const k = Math.max(0, 1 - (t - pts[i].t) / TRAIL_LIFE);
          ctx.beginPath();
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
          ctx.lineTo(pts[i].x, pts[i].y);
          ctx.globalAlpha = 0.35 * k;
          ctx.strokeStyle = fingerColor(slot, 1);
          ctx.lineWidth = 30 * k;
          ctx.stroke();
          ctx.globalAlpha = 0.95 * k;
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 11 * k;
          ctx.stroke();
        }
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const p of popups) {
        p.life -= dt;
        p.y -= 70 * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, p.life) * 2.5);
        ctx.font = `${p.gold ? 50 : 40}px Jua, sans-serif`;
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(13, 16, 48, 0.75)';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = p.bad ? '#ff6b6b' : p.gold ? '#ffe14d' : '#fff';
        ctx.fillText(p.text, p.x, p.y);
      }
      popups = popups.filter((p) => p.life > 0);

      ctx.restore();
    },
  };
}
