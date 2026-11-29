// 🔨 구구단 두더지 — 위에 나온 문제의 답을 든 두더지를 검지(망치)로 콩!
// 구구단, 더하기·빼기, 나누기 중에서 고른다. 10문제가 한 판이고, 틀려도 점수는 깎이지 않는다.

import { C, label, drawEmoji, snap, display } from '../ui.js';

const ROUND = 10;
const UP_TIME = 2.4; // 두더지가 올라와 있는 시간(초)
const LEVELS = [
  { id: 'times', name: '구구단' },
  { id: 'plus', name: '덧셈·뺄셈' },
  { id: 'div', name: '나눗셈' },
];
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// 숫자를 한자어로 읽는다 (구구단 외우는 소리용)
const D = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
function kor(n) {
  if (n === 0) return '영';
  if (n === 100) return '백';
  const t = Math.floor(n / 10), o = n % 10;
  return (t ? (t > 1 ? D[t] : '') + '십' : '') + (o ? D[o] : '');
}
// 받침이 있으면 '은', 없으면 '는'
const eun = (n) => (n % 10 === 0 || [1, 3, 6, 7, 8].includes(n % 10) ? '은' : '는');

function makeQuestion(level) {
  if (level === 'times') {
    const a = rnd(2, 9), b = rnd(1, 9), ans = a * b;
    return {
      text: `${a} × ${b}`, ans,
      say: ans < 10 ? `${D[a]}${D[b]}${eun(b)} ${kor(ans)}` : `${D[a]}${D[b]} ${kor(ans)}`,
      near: [a * (b + 1), a * Math.max(1, b - 1), (a + 1) * b, (a - 1) * b, ans + 1, ans - 1, ans + 10, ans - 10],
    };
  }
  if (level === 'div') {
    const b = rnd(2, 9), ans = rnd(1, 9), a = b * ans;
    return {
      text: `${a} ÷ ${b}`, ans,
      say: `${kor(a)} 나누기 ${kor(b)}${eun(b)} ${kor(ans)}`,
      near: [ans + 1, ans - 1, ans + 2, ans - 2, b, a - b, ans + 3],
    };
  }
  if (Math.random() < 0.5) {
    const a = rnd(11, 69), b = rnd(5, 30), ans = a + b;
    return {
      text: `${a} + ${b}`, ans, say: `${kor(a)} 더하기 ${kor(b)}${eun(b)} ${kor(ans)}`,
      near: [ans + 1, ans - 1, ans + 10, ans - 10, ans + 2, ans - 2, ans + 11],
    };
  }
  const a = rnd(30, 99), b = rnd(5, a - 5), ans = a - b;
  return {
    text: `${a} − ${b}`, ans, say: `${kor(a)} 빼기 ${kor(b)}${eun(b)} ${kor(ans)}`,
    near: [ans + 1, ans - 1, ans + 10, ans - 10, ans + 2, ans - 2, a + b],
  };
}

// 두더지 = 구멍에서 튀어 오르는 숫자 카드. 흰 카드에 검은 숫자,
// 맞히면 연두, 틀리면 산호색으로 바뀌고 흔들린다.
function drawMole(ctx, x, y, r, value, state) {
  const w = r * 1.75, h = r * 2.1;
  const fill = state === 'hit' ? C.accent : state === 'laugh' ? C.coral : '#fff';
  const ink = state === 'laugh' ? '#fff' : C.ink;
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = r * 0.35;
  ctx.shadowOffsetY = r * 0.08;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h, w, h * 1.25, w * 0.2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = ink;
  ctx.font = display(Math.min(w * 0.62, r * 1.25) * (String(value).length > 2 ? 0.8 : 1));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(value), 0, -h * 0.52);
  ctx.restore();
}

export function createMoleMode() {
  let level = 'times';
  let holes = [];
  let q = null;
  let done = 0, right = 0, score = 0, combo = 0;
  let spawnT = 0, sinceRight = 0;
  let solvedT = -9; // 방금 맞힌 시각 (잠깐 답을 보여 준다)
  let over = false;
  let levelBtn = null;
  let hitRings = [];
  let swings = new Map(); // 손 자리 → 망치 휘두른 시각
  let parts = [];
  let popups = [];

  function layout(app) {
    const W = app.W, H = app.H, s = app.safe;
    const wide = W > H * 1.15;
    const cols = wide ? 4 : 3, rows = wide ? 2 : 3;
    const base = Math.min(W, H);
    const top = s.top + base * 0.2, bottom = H - s.bottom - base * 0.02;
    const left = s.left + W * 0.05, right = W - Math.max(s.right, W * 0.05) - W * 0.02;
    const r = Math.min((right - left) / cols * 0.34, (bottom - top) / rows * 0.3);
    const old = holes;
    holes = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        holes.push({
          x: left + ((i + 0.5) * (right - left)) / cols,
          y: top + ((j + 0.62) * (bottom - top)) / rows,
          r, mole: old[holes.length]?.mole || null,
        });
      }
    }
  }

  function showScore(app) {
    app.setScore(`${Math.min(done + (over ? 0 : 1), ROUND)}/${ROUND} · ${score}점`);
    app.setProgress(done / ROUND);
  }

  function next(app) {
    q = makeQuestion(level);
    sinceRight = 0;
    showScore(app);
  }

  function reset(app) {
    done = right = score = combo = 0;
    over = false;
    for (const h of holes) h.mole = null;
    parts = []; popups = [];
    spawnT = 0.6;
    next(app);
  }

  const levelLabel = () => `문제 <span class="seg">${LEVELS.find((l) => l.id === level).name}</span>`;
  // 한 칩을 가리킬 때마다 구구단 → 덧셈·뺄셈 → 나눗셈 차례로 바뀐다
  function nextLevel(app) {
    const i = LEVELS.findIndex((l) => l.id === level);
    level = LEVELS[(i + 1) % LEVELS.length].id;
    if (levelBtn) levelBtn.querySelector('.lbl').innerHTML = levelLabel();
    reset(app);
    app.setHint(`${LEVELS.find((l) => l.id === level).name}! 답을 든 두더지를 검지로 콩 때려요`, 4);
  }

  function spawn() {
    const free = holes.filter((h) => !h.mole);
    if (!free.length || !q || q.solved) return;
    const hole = free[(Math.random() * free.length) | 0];
    const showing = holes.some((h) => h.mole?.value === q.ans && h.mole.state !== 'down');
    const wantRight = !showing && (sinceRight >= 2 || Math.random() < 0.5);
    let value = q.ans;
    if (!wantRight) {
      const used = new Set(holes.filter((h) => h.mole).map((h) => h.mole.value));
      const pool = q.near.filter((v) => v > 0 && v !== q.ans && !used.has(v));
      value = pool.length ? pool[(Math.random() * pool.length) | 0] : q.ans + rnd(2, 5);
      sinceRight++;
    } else sinceRight = 0;
    hole.mole = { value, state: 'rise', t: 0, up: 0 };
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 180 + Math.random() * 380;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 140, life: 0.8, color, r: 4 + Math.random() * 5 });
    }
  }

  function hit(app, hole) {
    const m = hole.mole;
    if (q.solved) return;
    if (m.value === q.ans) {
      q.solved = true;
      m.state = 'hit'; m.t = 0;
      combo++;
      right++;
      const gain = 10 + Math.min(combo - 1, 4) * 2;
      score += gain;
      popups.push({ x: hole.x, y: hole.y - hole.r * 2.4, text: combo > 1 ? `${combo}연속! +${gain}` : `+${gain}`, life: 1, good: true });
      burst(hole.x, hole.y - hole.r, C.accent, 26);
      hitRings.push({ x: hole.x, y: hole.y - hole.r * 1.4, r: hole.r, t: app.t });
      app.sfx.coin();
      app.sfx.say(q.say, 'ko-KR');
      solvedT = app.t;
      done++;
      for (const h of holes) if (h.mole && h !== hole) h.mole.state = 'down';
      if (done >= ROUND) {
        over = true;
        setTimeout(() => {
          app.cheer(right === ROUND ? '다 맞혔어요!' : `${ROUND}문제 중 ${right}개!`);
          app.sfx.win();
          app.setHint('🔄 다시 하기를 누르면 새 문제가 나와요', 6);
        }, 700);
      }
      showScore(app);
      setTimeout(() => { if (!over) next(app); }, 650);
    } else {
      m.state = 'laugh'; m.t = 0;
      combo = 0;
      popups.push({ x: hole.x, y: hole.y - hole.r * 2.4, text: '땡!', life: 0.8 });
      app.sfx.boing();
    }
  }

  return {
    id: 'mole',
    emoji: '🔨',
    name: '구구단 두더지',
    fingers: [1],
    hint: '🔨 위에 나온 문제의 답을 든 두더지를 검지로 콩! 10문제를 풀어요',
    demoHint: '마우스로 답을 든 두더지를 건드려요',

    enter(app) {
      [levelBtn] = app.setTools([
        { label: levelLabel(), title: '문제 종류 바꾸기', onClick: () => nextLevel(app) },
        { label: '다시 하기', time: 1.1, onClick: () => reset(app) },
      ]);
      hitRings = [];
      holes = [];
      layout(app);
      reset(app);
    },
    exit() { holes = []; },
    resize(app) { layout(app); },

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;
      const W = app.W, H = app.H, base = Math.min(W, H);
      if (!holes.length) layout(app);

      // ── 두더지 올리고 내리기 ──
      if (!over) {
        spawnT -= dt;
        const busy = holes.filter((h) => h.mole).length;
        if (spawnT <= 0 && busy < Math.ceil(holes.length / 2)) {
          spawn();
          spawnT = 0.55 + Math.random() * 0.5;
        }
      }
      for (const h of holes) {
        const m = h.mole;
        if (!m) continue;
        m.t += dt;
        if (m.state === 'rise') { m.up = Math.min(1, m.up + dt * 5); if (m.up >= 1) { m.state = 'up'; m.t = 0; } }
        else if (m.state === 'up' && m.t > UP_TIME) m.state = 'down';
        else if ((m.state === 'hit' && m.t > 0.7) || (m.state === 'laugh' && m.t > 0.55)) m.state = 'down';
        if (m.state === 'down') { m.up -= dt * 4; if (m.up <= 0) h.mole = null; }
      }

      // ── 망치(검지)로 때리기 ──
      const tips = hands.filter((h) => !h.stale).map((h) => ({ slot: h.slot, p: h.tips[1] }));
      if (!over && q) {
        for (const { slot, p } of tips) {
          for (const h of holes) {
            const m = h.mole;
            if (!m || (m.state !== 'up' && !(m.state === 'rise' && m.up > 0.6))) continue;
            const headY = h.y - h.r * 0.9 * m.up - h.r * 0.5;
            if (Math.hypot(p.x - h.x, p.y - headY) < h.r * 1.15) {
              swings.set(slot, t);
              hit(app, h);
            }
          }
        }
      }

      // ── 그리기 ──
      // 문제
      const qy = app.safe.top + base * 0.08;
      if (q) {
        // 문제 전체를 구멍 줄의 가운데에 맞춘다
        const gx = holes.length ? (Math.min(...holes.map((h) => h.x)) + Math.max(...holes.map((h) => h.x))) / 2 : W / 2;
        const solved = t - solvedT < 0.65;
        const s = solved ? snap(Math.min(1, (t - solvedT) / 0.25)) : 1;
        const size = base * 0.1;
        const head = `${q.text} = `, tail = solved ? String(q.ans) : '?';
        ctx.font = display(size);
        const hw = ctx.measureText(head).width, tw = ctx.measureText(tail).width;
        const x0 = gx - (hw + tw) / 2;
        label(ctx, head, x0, qy, { size, align: 'left', big: true });
        label(ctx, tail, x0 + hw, qy, { size: size * (solved ? 0.7 + s * 0.3 : 1), align: 'left', color: solved ? C.accent : C.white, big: true });
      }

      for (const h of holes) {
        // 구멍 (테두리 없이 어두운 면만)
        ctx.fillStyle = 'rgba(6, 6, 10, 0.66)';
        ctx.beginPath(); ctx.ellipse(h.x, h.y, h.r * 1.25, h.r * 0.42, 0, 0, 7); ctx.fill();
        const m = h.mole;
        if (m) {
          // 구멍 밖으로 나온 부분만 보이게 자른다
          ctx.save();
          ctx.beginPath();
          ctx.rect(h.x - h.r * 2, h.y - h.r * 4, h.r * 4, h.r * 4);
          ctx.ellipse(h.x, h.y, h.r * 1.25, h.r * 0.42, 0, 0, Math.PI);
          ctx.clip();
          const k = m.state === 'rise' ? snap(m.up) : m.up;
          const shake = m.state === 'laugh' ? Math.sin(m.t * 40) * h.r * 0.08 : 0;
          drawMole(ctx, h.x + shake, h.y + h.r * 0.5 + (1 - k) * h.r * 2.9, h.r, m.value, m.state);
          ctx.restore();
        }
      }

      // 맞힌 순간 퍼지는 연두 고리 (진짜 사건 때만)
      ctx.save();
      for (const g of hitRings) {
        const k = (t - g.t) / 0.45;
        if (k > 1) continue;
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = C.accent;
        ctx.lineWidth = Math.max(3, g.r * 0.12 * (1 - k));
        ctx.beginPath(); ctx.arc(g.x, g.y, g.r * (1 + k * 1.4), 0, 7); ctx.stroke();
      }
      ctx.restore();
      hitRings = hitRings.filter((g) => t - g.t < 0.45);

      // 망치
      for (const { slot, p } of tips) {
        const sw = t - (swings.get(slot) ?? -9);
        const rot = sw < 0.25 ? -0.9 + snap(sw / 0.25) * 0.9 : -0.25;
        drawEmoji(ctx, '🔨', p.x + base * 0.02, p.y - base * 0.02, base * 0.075, rot);
      }

      ctx.save();
      for (const p of parts) {
        p.life -= dt;
        p.vy += 800 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, p.life / 0.8);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r * 1.6);
      }
      ctx.restore();
      parts = parts.filter((p) => p.life > 0);

      for (const p of popups) {
        p.life -= dt;
        p.y -= 60 * dt;
        label(ctx, p.text, p.x, p.y, { size: base * 0.05, weight: 900, color: p.good ? C.accent : C.white, alpha: Math.min(1, p.life * 2.5) });
      }
      popups = popups.filter((p) => p.life > 0);
    },
  };
}
