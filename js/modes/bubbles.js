// 🫧 방울 터뜨리기 — 떠오르는 방울을 검지손가락으로 콕 터뜨린다.
// 터뜨릴수록 점수와 칭찬이 쌓인다. 다만 💣 폭탄 방울을 건드리면 점수가 깎인다.

const ANIMALS = ['🐶', '🐱', '🐰', '🦊', '🐻', '🐼', '🐸', '🐵', '🐥', '🦄', '🐙', '🐳'];
const CHEERS = ['최고야!', '멋져요!', '우와!', '대단해!', '잘한다!'];
const CONFETTI = ['#ff5470', '#ff9f1c', '#ffe14d', '#5ee27a', '#3ec5ff', '#c77dff', '#ff7ad9'];
const MAX_BUBBLES = 12;
const BOMB_PENALTY = 5;
const pick = (a) => a[(Math.random() * a.length) | 0];

export function createBubbleMode() {
  let bubbles = [], drops = [], flyers = [], popups = [];
  let score = 0;
  let spawnT = 0;
  let shake = 0;

  function spawn(app, y) {
    const base = Math.min(app.W, app.H);
    const roll = Math.random();
    const isStar = roll < 0.1;
    const isBomb = !isStar && roll < 0.22 && y === undefined; // 처음 깔리는 방울에는 폭탄이 없다
    const r = isStar || isBomb ? base * 0.075 : base * (0.05 + Math.random() * 0.05);
    bubbles.push({
      x: r + Math.random() * (app.W - 2 * r),
      y: y ?? app.H + r,
      r,
      vy: -(base * 0.07 + Math.random() * base * 0.08),
      ph: Math.random() * 6.28,
      hue: Math.random() * 360,
      star: isStar,
      bomb: isBomb,
      emoji: !isStar && !isBomb && Math.random() < 0.55 ? pick(ANIMALS) : null,
      age: 0,
    });
  }

  function reset(app) {
    bubbles = []; drops = []; flyers = []; popups = [];
    score = 0;
    spawnT = 0;
    for (let i = 0; i < 6; i++) spawn(app, app.H * (0.35 + Math.random() * 0.6));
    app.setScore('⭐ 0');
  }

  function pop(app, b) {
    const base = Math.min(app.W, app.H);
    if (b.bomb) {
      // 폭탄 방울: 쾅! 점수가 깎인다 (0점 아래로는 내려가지 않는다)
      const lost = Math.min(score, BOMB_PENALTY);
      score -= lost;
      app.setScore(`⭐ ${score}`);
      for (let i = 0; i < 44; i++) {
        const a = Math.random() * Math.PI * 2, v = 600 * (0.3 + Math.random() * 0.7);
        drops.push({
          x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          life: 0.5 + Math.random() * 0.4, max: 0.9, size: 4 + Math.random() * 7,
          color: pick(['#ff7a1a', '#ffd23f', '#ff3b3b', '#555']),
        });
      }
      popups.push({ x: b.x, y: b.y - b.r * 0.4, text: lost ? `💥 -${lost}` : '💥 쾅!', life: 1.1, bad: true });
      shake = 0.35;
      app.sfx.bomb();
      return;
    }
    const before = score;
    score += b.star ? 5 : 1;
    app.setScore(`⭐ ${score}`);
    app.sfx.pop((b.r / base - 0.05) / 0.05);

    const n = b.star ? 40 : 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const v = (b.star ? 420 : 240) * (0.5 + Math.random() * 0.5);
      drops.push({
        x: b.x + Math.cos(a) * b.r * 0.7, y: b.y + Math.sin(a) * b.r * 0.7,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0.5 + Math.random() * 0.4, max: 0.9,
        size: b.star ? 7 + Math.random() * 7 : 4 + Math.random() * 5,
        color: b.star ? pick(CONFETTI) : `hsl(${b.hue}, 95%, 78%)`,
      });
    }
    if (b.emoji) {
      flyers.push({
        emoji: b.emoji, x: b.x, y: b.y,
        vx: (Math.random() - 0.5) * 200, vy: -320,
        rot: 0, vr: (Math.random() - 0.5) * 7, life: 1.5, size: b.r * 0.95,
      });
    }
    popups.push({ x: b.x, y: b.y - b.r * 0.4, text: b.star ? '+5' : '+1', life: 0.9, gold: b.star });

    if (Math.floor(score / 10) > Math.floor(before / 10)) {
      app.cheer(`${pick(CHEERS)} 🎉`);
      app.sfx.tada();
    } else if (b.star) app.sfx.sparkle();
  }

  function drawBubble(ctx, b, t) {
    const s = Math.min(1, b.age / 0.3);
    const r = b.r * s * (1 + Math.sin(t * 3 + b.ph) * 0.03);
    const { x, y } = b;
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    if (b.bomb) {
      g.addColorStop(0, 'rgba(120, 120, 140, 0.6)');
      g.addColorStop(0.7, 'rgba(40, 40, 60, 0.55)');
      g.addColorStop(1, `rgba(255, 70, 70, ${0.6 + Math.sin(t * 12) * 0.3})`);
    } else if (b.star) {
      g.addColorStop(0, 'rgba(255, 250, 200, 0.75)');
      g.addColorStop(0.7, 'rgba(255, 210, 70, 0.35)');
      g.addColorStop(1, 'rgba(255, 190, 40, 0.8)');
    } else {
      g.addColorStop(0, `hsla(${b.hue}, 100%, 95%, 0.55)`);
      g.addColorStop(0.7, `hsla(${b.hue}, 90%, 72%, 0.2)`);
      g.addColorStop(1, `hsla(${b.hue}, 95%, 78%, 0.6)`);
    }
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    ctx.strokeStyle = b.bomb ? 'rgba(255, 90, 90, 0.95)' : b.star ? 'rgba(255, 236, 150, 0.95)' : 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = Math.max(2, r * 0.05);
    ctx.stroke();

    const label = b.bomb ? '💣' : b.star ? '⭐' : b.emoji;
    if (label) {
      ctx.font = `${r * 0.95}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, y + r * 0.05);
    }
    // 반짝이는 하이라이트
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.4, y - r * 0.45, r * 0.2, r * 0.11, -0.7, 0, 7);
    ctx.fill();
  }

  return {
    id: 'bubbles',
    emoji: '🫧',
    name: '방울 터뜨리기',
    fingers: [1],
    hint: '☝️ 검지손가락으로 방울을 콕! 터뜨려 보세요. ⭐ 별 방울은 5점, 💣 폭탄 방울은 건드리면 점수가 깎여요',

    enter(app) {
      reset(app);
      app.setTools([{ emoji: '🔄', label: '다시 하기', time: 1.2, onClick: () => reset(app) }]);
    },
    exit() {},

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;

      // 손이 많을수록(여럿이 놀수록) 방울도 더 많이, 더 자주 나온다
      const extra = Math.max(0, hands.length - 2);
      spawnT -= dt;
      if (spawnT <= 0 && bubbles.length < MAX_BUBBLES + extra * 3) {
        spawn(app);
        spawnT = (0.55 + Math.random() * 0.5) / (1 + extra * 0.3);
      }

      const tips = [];
      for (const h of hands) {
        if (h.stale) continue;
        const p = h.tips[1]; // 검지만 방울을 터뜨린다
        tips.push({ x: p.x, y: p.y, r: h.size * 0.15 });
      }

      for (const b of bubbles) {
        b.age += dt;
        b.y += b.vy * dt;
        b.x += Math.sin(t * 1.4 + b.ph) * 22 * dt;
        if (b.age > 0.15) {
          for (const p of tips) {
            if (Math.hypot(p.x - b.x, p.y - b.y) < b.r + p.r) { b.dead = true; pop(app, b); break; }
          }
        }
        if (b.y < -b.r * 1.2) b.dead = true;
      }
      bubbles = bubbles.filter((b) => !b.dead);

      ctx.save();
      if (shake > 0) {
        shake -= dt;
        ctx.globalAlpha = Math.max(0, shake / 0.35) * 0.35;
        ctx.fillStyle = '#ff3b3b';
        ctx.fillRect(0, 0, app.W, app.H);
        ctx.globalAlpha = 1;
      }
      for (const b of bubbles) drawBubble(ctx, b, t);

      for (const d of drops) {
        d.life -= dt;
        d.vy += 500 * dt;
        d.x += d.vx * dt; d.y += d.vy * dt;
        ctx.globalAlpha = Math.max(0, d.life / d.max);
        ctx.fillStyle = d.color;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.size, 0, 7); ctx.fill();
      }
      drops = drops.filter((d) => d.life > 0);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const f of flyers) {
        f.life -= dt;
        f.vy += 700 * dt;
        f.x += f.vx * dt; f.y += f.vy * dt;
        f.rot += f.vr * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, f.life) * 2);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.font = `${f.size * 1.2}px serif`;
        ctx.fillText(f.emoji, 0, 0);
        ctx.restore();
      }
      flyers = flyers.filter((f) => f.life > 0);

      for (const p of popups) {
        p.life -= dt;
        p.y -= 70 * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, p.life) * 2.5);
        ctx.font = `${p.gold ? 54 : 40}px Jua, sans-serif`;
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
