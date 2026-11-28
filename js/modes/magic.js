// ✨ 마법 손가락 — 열 손가락 끝에서 빛 꼬리와 별이 나온다.
// 엄지와 다른 손가락을 맞대면 음이 나고, 두 손을 모으면 불꽃놀이가 터진다.
// 편 손바닥에 주먹을 갖다 대면, 주먹 쥔 쪽 팔에 강철 슈트가 철컥철컥 채워진다.

import { FINGER_COLORS, MAX_HANDS, BONES, fingerColor } from '../hands.js';

// 왼손: 도 레 미 솔 / 오른손: 라 도 레 미 (어떻게 눌러도 어울리는 5음계)
const NOTES = [
  [261.6, 293.7, 329.6, 392.0],
  [440.0, 523.3, 587.3, 659.3],
];
// 사람(손 두 개 묶음)마다 음높이를 달리해 여럿이 눌러도 서로 구별된다
const OCTAVES = [1, 2, 0.5, 1.5];
const TRAIL_LIFE = 0.6;
const MAX_PARTS = 900;

function star(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4;
    const rr = i % 2 ? r * 0.36 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

// 머리는 굵고 꼬리는 가늘어지는 리본 한 장을 그린다
function ribbon(ctx, pts, t, width) {
  const n = pts.length;
  if (n < 2) return;
  const L = new Array(n), R = new Array(n);
  for (let j = 0; j < n; j++) {
    const a = pts[Math.max(0, j - 1)], b = pts[Math.min(n - 1, j + 1)];
    let dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    const k = Math.max(0, 1 - (t - pts[j].t) / TRAIL_LIFE);
    const w = width * k * 0.5;
    L[j] = [pts[j].x - dy * w, pts[j].y + dx * w];
    R[j] = [pts[j].x + dy * w, pts[j].y - dx * w];
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let j = 1; j < n; j++) ctx.lineTo(L[j][0], L[j][1]);
  for (let j = n - 1; j >= 0; j--) ctx.lineTo(R[j][0], R[j][1]);
  ctx.closePath();
  ctx.fill();
}

// ── 강철 슈트 ───────────────────────────────────────────
const ARMOR_BUILD = 1.1; // 다 채워지는 데 걸리는 시간(초)
const ARM_PLATES = 5;
const STEEL = ['#eef3fb', '#9aa7bd', '#56617a', '#2b3247'];
const SEAM = '#5ef0ff';

function steel(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, STEEL[2]);
  g.addColorStop(0.35, STEEL[0]);
  g.addColorStop(0.6, STEEL[1]);
  g.addColorStop(1, STEEL[3]);
  return g;
}

// 손목에서 팔꿈치 쪽으로 판을 하나씩 채우고, 손등과 손가락 마디까지 덮는다
function drawArmor(ctx, h, k, t) {
  const p = h.pts, s = h.size;
  // 팔 방향: 가운데 손가락 뿌리 → 손목을 그대로 이어 간다
  let ux = p[0].x - p[9].x, uy = p[0].y - p[9].y;
  const ul = Math.hypot(ux, uy) || 1;
  ux /= ul; uy /= ul;
  const nx = -uy, ny = ux;
  const armLen = s * 2.6;
  const wNear = s * 0.62, wFar = s * 0.8;
  const armK = Math.min(1, k / 0.7); // 앞의 70% 시간 동안 팔, 나머지로 손
  const handK = Math.max(0, (k - 0.45) / 0.55);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 12;

  for (let i = 0; i < ARM_PLATES; i++) {
    const a = Math.min(1, Math.max(0, armK * ARM_PLATES - i)); // 이 판이 얼마나 채워졌나
    if (a <= 0) break;
    const f0 = i / ARM_PLATES, f1 = (i + 0.92) / ARM_PLATES;
    const w0 = wNear + (wFar - wNear) * f0, w1 = wNear + (wFar - wNear) * f1;
    const pop = 1 + (1 - a) * 0.5; // 바깥에서 날아와 철컥 붙는다
    const c0x = p[0].x + ux * armLen * f0, c0y = p[0].y + uy * armLen * f0;
    const c1x = p[0].x + ux * armLen * f1, c1y = p[0].y + uy * armLen * f1;
    ctx.globalAlpha = a;
    ctx.fillStyle = steel(ctx, c0x - nx * w0, c0y - ny * w0, c0x + nx * w0, c0y + ny * w0);
    ctx.beginPath();
    ctx.moveTo(c0x - nx * w0 * pop, c0y - ny * w0 * pop);
    ctx.lineTo(c0x + nx * w0 * pop, c0y + ny * w0 * pop);
    ctx.lineTo(c1x + nx * w1 * pop, c1y + ny * w1 * pop);
    ctx.lineTo(c1x - nx * w1 * pop, c1y - ny * w1 * pop);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = STEEL[3];
    ctx.lineWidth = Math.max(1.5, s * 0.03);
    ctx.stroke();
    // 판 가운데로 흐르는 빛줄
    ctx.strokeStyle = SEAM;
    ctx.globalAlpha = a * (0.55 + Math.sin(t * 5 - i) * 0.3);
    ctx.lineWidth = Math.max(1.5, s * 0.045);
    ctx.beginPath();
    ctx.moveTo(c0x + ux * s * 0.08, c0y + uy * s * 0.08);
    ctx.lineTo(c1x - ux * s * 0.08, c1y - uy * s * 0.08);
    ctx.stroke();
    ctx.shadowBlur = 12;
  }

  if (handK > 0) {
    ctx.globalAlpha = Math.min(1, handK * 1.5);
    // 손등
    const palm = [0, 1, 5, 9, 13, 17];
    ctx.fillStyle = steel(ctx, p[5].x, p[5].y, p[17].x, p[17].y);
    ctx.strokeStyle = STEEL[3];
    ctx.lineWidth = s * 0.3;
    ctx.beginPath();
    palm.forEach((i, j) => (j ? ctx.lineTo(p[i].x, p[i].y) : ctx.moveTo(p[i].x, p[i].y)));
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    // 손가락 마디: 뿌리부터 끝으로 차례차례 덮인다
    const shown = Math.ceil(handK * BONES.length);
    ctx.shadowBlur = 6;
    for (const pass of [0, 1]) {
      ctx.strokeStyle = pass ? STEEL[0] : STEEL[2];
      ctx.lineWidth = s * (pass ? 0.13 : 0.27);
      for (let b = 0; b < shown; b++) {
        const [i, j] = BONES[b];
        if (i === 0) continue; // 손목에서 뻗는 뼈대는 손등 판이 덮는다
        ctx.beginPath();
        ctx.moveTo(p[i].x, p[i].y);
        ctx.lineTo(p[j].x, p[j].y);
        ctx.stroke();
      }
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = STEEL[3];
    for (let i = 1; i < 21; i++) {
      if (i % 4 === 0) continue;
      ctx.beginPath(); ctx.arc(p[i].x, p[i].y, s * 0.055, 0, 7); ctx.fill();
    }
    // 손등 한가운데의 빛나는 줄무늬
    ctx.strokeStyle = SEAM;
    ctx.shadowColor = SEAM;
    ctx.shadowBlur = 14;
    ctx.globalAlpha = Math.min(1, handK * 1.5) * (0.7 + Math.sin(t * 6) * 0.25);
    ctx.lineWidth = s * 0.06;
    for (const [i, j] of [[5, 9], [9, 13], [13, 17]]) {
      const ax = (p[i].x + p[0].x) / 2, ay = (p[i].y + p[0].y) / 2;
      const bx = (p[j].x + p[0].x) / 2, by = (p[j].y + p[0].y) / 2;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  }
  ctx.restore();
}

export function createMagicMode() {
  // 손 자리마다: 슈트가 얼마나 채워졌는지 (없으면 null)
  const armor = new Array(MAX_HANDS).fill(null);
  let armorArmed = true;

  const trails = Array.from({ length: MAX_HANDS * 5 }, () => []);
  let parts = [];
  let rings = [];
  // 손 두 개가 만나는 순간(박수·하이파이브)을 짝마다 따로 기억한다
  const clapArmed = Array.from({ length: MAX_HANDS }, () => new Array(MAX_HANDS).fill(true));
  let clapCool = 0;

  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      parts.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.6 + Math.random() * 0.6, max: 1.2,
        color: color || FINGER_COLORS[(Math.random() * 10) | 0],
        size: 6 + Math.random() * 10, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8,
      });
    }
  }

  return {
    id: 'magic',
    emoji: '✨',
    name: '마법 손가락',
    hint: '손가락을 흔들어 보세요! 손뼉을 마주치면 불꽃이 🎆, 편 손바닥에 주먹을 대면 강철 슈트가 채워져요 🦾',
    demoHint: '마우스를 움직여 보세요. Shift를 누르면 두 손, G를 누르고 있으면 반대편 손이 주먹이 돼요 🦾',

    enter(app) {
      trails.forEach((tr) => { tr.length = 0; });
      parts = []; rings = [];
      armor.fill(null);
      app.setTools([
        { emoji: '🦾', label: '슈트 벗기', time: 1.1, onClick: () => { armor.fill(null); app.sfx.swoosh(); } },
      ]);
    },
    exit() {},

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;

      for (const h of hands) {
        if (h.stale) continue;
        for (let f = 0; f < 5; f++) {
          const idx = h.slot * 5 + f;
          const p = h.tips[f];
          const tr = trails[idx];
          const lp = tr[tr.length - 1];
          if (lp && t - lp.t > 0.15) tr.length = 0; // 손이 사라졌다 나타나면 새 꼬리
          const q = tr[tr.length - 1];
          const moved = q ? Math.hypot(p.x - q.x, p.y - q.y) : 99;
          if (moved > 2) {
            tr.push({ x: p.x, y: p.y, t });
            if (q && moved > 7 && Math.random() < Math.min(0.9, moved / 45) && parts.length < MAX_PARTS) {
              parts.push({
                x: p.x, y: p.y,
                vx: (Math.random() - 0.5) * 90, vy: (Math.random() - 0.5) * 90 - 20,
                life: 0.5 + Math.random() * 0.5, max: 1,
                color: fingerColor(h.slot, f),
                size: 5 + Math.random() * 9, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 6,
              });
            }
          } else if (q) q.t = t; // 가만히 있어도 꼬리 머리는 살아 있게
        }
        for (let f = 1; f < 5; f++) {
          if (!h.touchStart[f]) continue;
          const a = h.tips[0], b = h.tips[f];
          const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
          const color = fingerColor(h.slot, f);
          app.sfx.note(NOTES[h.slot % 2][f - 1] * OCTAVES[(h.slot >> 1) % OCTAVES.length]);
          burst(x, y, color, 16, 300);
          rings.push({ x, y, r: 12, life: 0.6, color });
        }
      }

      const live = hands.filter((h) => !h.stale);

      // 편 손바닥에 주먹을 갖다 대면, 주먹 쥔 쪽 팔에 강철 슈트가 채워진다
      let touching = false;
      for (const a of live) {
        if (!a.fist) continue;
        for (const b of live) {
          if (b === a || !b.open) continue;
          const d = Math.hypot(a.palm.x - b.palm.x, a.palm.y - b.palm.y);
          if (d > (a.size + b.size) * 0.85) continue;
          touching = true;
          clapCool = 0.6; // 이때는 불꽃놀이 대신 슈트
          if (armorArmed && !armor[a.slot]) {
            armor[a.slot] = { k: 0, plates: 0, done: false };
            burst(a.palm.x, a.palm.y, SEAM, 30, 420);
            rings.push({ x: a.palm.x, y: a.palm.y, r: 16, life: 0.7, color: SEAM });
            app.sfx.whoosh();
            app.setHint('🦾 강철 슈트 장착!', 2.5);
          }
        }
      }
      armorArmed = !touching;
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        const ar = armor[slot];
        if (!ar) continue;
        const h = hands.find((x) => x.slot === slot);
        // 손이 화면에서 사라지면 슈트도 풀린다. 두 손이 겹쳐 잠깐 놓친 것은 기다려 준다.
        if (!h) { ar.gone = (ar.gone || 0) + dt; if (ar.gone > 1.5) armor[slot] = null; continue; }
        ar.gone = 0;
        ar.k = Math.min(1, ar.k + dt / ARMOR_BUILD);
        const plates = Math.floor(Math.min(1, ar.k / 0.7) * ARM_PLATES);
        if (plates > ar.plates) { ar.plates = plates; app.sfx.clank(0.9 + plates * 0.08); }
        if (ar.k >= 1 && !ar.done) {
          ar.done = true;
          app.sfx.armor();
          burst(h.palm.x, h.palm.y, '#ffffff', 40, 520);
          rings.push({ x: h.palm.x, y: h.palm.y, r: 20, life: 0.8, color: '#ffffff' });
        }
        drawArmor(ctx, h, ar.k, t);
      }

      // 손과 손이 만나면 불꽃놀이 (혼자 박수, 둘이 하이파이브 모두)
      clapCool -= dt;
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const a = live[i], b = live[j];
          const d = Math.hypot(a.palm.x - b.palm.x, a.palm.y - b.palm.y);
          const s = (a.size + b.size) / 2;
          if (d < s * 1.6 && clapArmed[a.slot][b.slot] && clapCool <= 0) {
            clapArmed[a.slot][b.slot] = false;
            clapCool = 0.5;
            const x = (a.palm.x + b.palm.x) / 2, y = (a.palm.y + b.palm.y) / 2;
            burst(x, y, null, 80, 620);
            for (let k = 0; k < 3; k++) rings.push({ x, y, r: 20 + k * 30, life: 0.9, color: FINGER_COLORS[(k * 3 + 1) % 10] });
            app.sfx.firework();
          } else if (d > s * 2.6) clapArmed[a.slot][b.slot] = true;
        }
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < trails.length; i++) {
        const tr = trails[i];
        while (tr.length && t - tr[0].t > TRAIL_LIFE) tr.shift();
        if (tr.length < 2) continue;
        ctx.fillStyle = FINGER_COLORS[i % FINGER_COLORS.length];
        ctx.globalAlpha = 0.3;
        ribbon(ctx, tr, t, 46);
        ctx.globalAlpha = 0.95;
        ribbon(ctx, tr, t, 17);
      }

      for (const r of rings) {
        r.life -= dt;
        r.r += 380 * dt;
        ctx.globalAlpha = Math.max(0, r.life) * 1.2 > 1 ? 1 : Math.max(0, r.life) * 1.2;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 7); ctx.stroke();
      }
      rings = rings.filter((r) => r.life > 0);

      for (const p of parts) {
        p.life -= dt;
        p.vy += 220 * dt;
        p.vx *= 1 - 1.2 * dt;
        p.vy *= 1 - 1.2 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const k = Math.max(0, p.life / p.max);
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = p.color;
        star(ctx, p.x, p.y, p.size * (0.5 + k * 0.6), p.rot);
      }
      parts = parts.filter((p) => p.life > 0);

      ctx.restore();
    },
  };
}
