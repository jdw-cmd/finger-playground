// 🧍 바닥 사람들 (AR) — 카메라를 바닥 쪽으로 비추면 바닥 위로 작은 사람들이 지나다닌다.
// 손가락으로 건드리면 쿵 넘어지거나 깜짝 놀라 도망친다.
//
// 바닥은 휴대폰의 기울기 센서로 찾는다: 카메라가 아래를 향하면 "허리 높이쯤에서 내려다본 평평한 바닥"이
// 있다고 보고 그 위에 사람들을 세운다. 휴대폰을 돌려도 사람들은 제자리에 남는다.
// 센서가 없는 컴퓨터에서는 비스듬히 내려다보는 고정된 바닥을 쓴다.

import { IS_MOBILE } from '../hands.js';

const CAM_H = 1.2; // 카메라가 바닥에서 떠 있는 높이(m)로 어림잡은 값
const FOV = (62 * Math.PI) / 180; // 화면 긴 쪽의 시야각
const AREA = 1.3; // 사람들이 돌아다니는 원의 반지름(m)
const START_PEOPLE = 9;
const MAX_PEOPLE = 24;
const SHIRTS = ['#ff5470', '#ff9f1c', '#ffe14d', '#5ee27a', '#3ec5ff', '#7c8cff', '#c77dff', '#ff7ad9', '#2de2c5'];
const PANTS = ['#2b3a67', '#3d405b', '#5b4636', '#264653', '#4a4e69'];
const SKINS = ['#ffd9b8', '#f2c29b', '#d9a070', '#a8744e'];
const HAIRS = ['#2b2118', '#5a3a22', '#111318', '#b5651d', '#e8c170'];
const YELLS = ['으악!', '도망쳐!', '꺅!', '살려줘!', '앗!'];
const pick = (a) => a[(Math.random() * a.length) | 0];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ── 3×3 회전 행렬 (열 벡터) ─────────────────────────────
const mul = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  }
  return o;
};
const rotX = (t) => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (t) => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const DEG = Math.PI / 180;

// ── 기울기 센서 ─────────────────────────────────────────
const sensor = { on: false, live: false, a: 0, b: 0, g: 0 };
function onOrient(e) {
  if (e.beta == null) return;
  sensor.live = true;
  sensor.a = (e.alpha || 0) * DEG;
  sensor.b = e.beta * DEG;
  sensor.g = (e.gamma || 0) * DEG;
}
// 아이폰은 직접 누른 순간에만 센서 허락을 물어볼 수 있다
async function askSensor() {
  if (sensor.on) return true;
  if (typeof DeviceOrientationEvent === 'undefined') return false;
  if (typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return false;
    } catch { return false; }
  }
  window.addEventListener('deviceorientation', onOrient);
  sensor.on = true;
  return true;
}

export function createArMode() {
  let people = [];
  let popups = [];
  let floor = null; // { cx, cz, t: 찾은 뒤 흐른 시간 }
  let seekT = 0; // 바닥 쪽을 보고 있었던 시간
  let lostT = 0;
  let count = 0;
  let taps = []; // 화면을 직접 누른 자리
  let sensorBtn = null;
  let cam = null; // 이번 프레임의 카메라: { R, f, W, H, pitch }
  let onTap = null;

  // 지금 카메라가 어디를 보는지
  function camera(app) {
    let R;
    if (sensor.live) {
      const orient = ((screen.orientation?.angle ?? window.orientation ?? 0) || 0) * DEG;
      R = mul(mul(mul(mul(rotY(sensor.a), rotX(sensor.b)), rotZ(-sensor.g)), rotX(-Math.PI / 2)), rotZ(-orient));
    } else {
      R = rotX(-0.62); // 센서가 없으면 비스듬히 내려다본다
    }
    const f = Math.max(app.W, app.H) / 2 / Math.tan(FOV / 2);
    // 카메라가 보는 방향은 -Z축(R의 셋째 열의 반대)
    const pitch = Math.asin(clamp(R[5], -1, 1)); // 아래를 볼수록 커진다
    return { R, f, W: app.W, H: app.H, pitch };
  }

  // 바닥 위의 점(x, y, z) → 화면
  function project(x, y, z) {
    const { R, f, W, H } = cam;
    const dy = y - CAM_H;
    const cx = x * R[0] + dy * R[3] + z * R[6];
    const cy = x * R[1] + dy * R[4] + z * R[7];
    const cz = x * R[2] + dy * R[5] + z * R[8];
    if (cz > -0.15) return null;
    return { x: W / 2 + (f * cx) / -cz, y: H / 2 - (f * cy) / -cz, d: -cz };
  }

  // 화면의 점 → 바닥 위의 점 (바닥을 안 보고 있으면 null)
  function toFloor(sx, sy) {
    const { R, f, W, H } = cam;
    const a = (sx - W / 2) / f, b = -(sy - H / 2) / f;
    const dx = R[0] * a + R[1] * b - R[2];
    const dy = R[3] * a + R[4] * b - R[5];
    const dz = R[6] * a + R[7] * b - R[8];
    if (dy > -0.05) return null;
    const k = -CAM_H / dy;
    return { x: dx * k, z: dz * k };
  }

  function spot() {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * AREA;
    return { x: floor.cx + Math.cos(a) * r, z: floor.cz + Math.sin(a) * r };
  }

  function addPerson(delay = 0) {
    const p = spot(), t = spot();
    people.push({
      x: p.x, z: p.z, tx: t.x, tz: t.z,
      h: 0.3 + Math.random() * 0.14,
      speed: 0.22 + Math.random() * 0.2,
      phase: Math.random() * 6, face: 1,
      state: 'walk', st: 0, wait: 0, cool: 0,
      tilt: 0, side: 1, grow: -delay, // grow: 0→1 뿅 하고 나타난다
      shirt: pick(SHIRTS), pants: pick(PANTS), skin: pick(SKINS), hair: pick(HAIRS),
    });
  }

  function found(app, at) {
    const d = Math.hypot(at.x, at.z);
    const k = d > 3 ? 3 / d : 1; // 너무 먼 곳이면 가까이 당긴다
    floor = { cx: at.x * k, cz: at.z * k, t: 0 };
    people = [];
    for (let i = 0; i < START_PEOPLE; i++) addPerson(0.4 + i * 0.12);
    app.sfx.sparkle();
    app.cheer('바닥을 찾았어요!');
    app.setHint('☝️ 지나가는 사람들을 손가락으로 톡 건드려 보세요', 6);
  }

  function refind(app) {
    floor = null;
    people = [];
    seekT = 0;
    app.setHint('📱 카메라를 바닥 쪽으로 비춰 주세요', 0);
  }

  function runFrom(p, fx, fz) {
    let dx = p.x - fx, dz = p.z - fz;
    const d = Math.hypot(dx, dz);
    if (d < 0.01) { const a = Math.random() * 6.28; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= d; dz /= d; }
    p.state = 'flee'; p.st = 1.6 + Math.random() * 0.9;
    p.tx = p.x + dx * 3; p.tz = p.z + dz * 3;
  }

  function poke(app, p, at, sx) {
    p.cool = 0.5;
    if (Math.random() < 0.55) {
      p.state = 'fall'; p.st = 0;
      p.side = sx >= at.x ? 1 : -1; // 손가락 반대쪽으로 넘어진다
      count++;
      app.setScore(`😵 ${count}`);
      app.sfx.thud();
      popups.push({ x: sx, y: at.y, life: 0.9, text: '쿵!' });
      if (count % 10 === 0) { app.cheer(`${count}명! 🎉`); app.sfx.tada(); }
      // 옆에 있던 사람들이 놀라서 흩어진다
      for (const q of people) {
        if (q === p || q.state === 'fall' || q.state === 'up' || q.grow < 1) continue;
        if (Math.hypot(q.x - p.x, q.z - p.z) < 0.6) runFrom(q, p.x, p.z);
      }
    } else {
      const from = toFloor(at.x, at.y) || { x: p.x, z: p.z };
      runFrom(p, from.x, from.z);
      app.sfx.swish(0.5);
      popups.push({ x: sx, y: at.y, life: 0.9, text: pick(YELLS) });
    }
  }

  // 사람 한 명 그리기. 발끝이 (0,0), 머리 꼭대기가 (0,-1)인 좌표에서 그린다.
  function drawPerson(ctx, p, t) {
    const run = p.state === 'flee';
    const down = p.state === 'fall' || p.state === 'up';
    const sw = down ? 0 : Math.sin(p.phase) * (run ? 1 : 0.6);
    ctx.lineCap = 'round';
    // 다리
    ctx.strokeStyle = p.pants;
    ctx.lineWidth = 0.1;
    ctx.beginPath();
    ctx.moveTo(-0.05, -0.42); ctx.lineTo(-0.05 + sw * 0.2, -0.03);
    ctx.moveTo(0.05, -0.42); ctx.lineTo(0.05 - sw * 0.2, -0.03);
    ctx.stroke();
    // 몸통
    ctx.fillStyle = p.shirt;
    ctx.beginPath();
    ctx.roundRect(-0.15, -0.76, 0.3, 0.38, 0.09);
    ctx.fill();
    // 팔: 도망칠 때는 번쩍 든다
    ctx.strokeStyle = p.skin;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    if (run) {
      const w = Math.sin(t * 22 + p.phase) * 0.06;
      ctx.moveTo(-0.13, -0.7); ctx.lineTo(-0.27 + w, -0.98);
      ctx.moveTo(0.13, -0.7); ctx.lineTo(0.27 - w, -0.98);
    } else if (down) {
      ctx.moveTo(-0.13, -0.7); ctx.lineTo(-0.3, -0.8);
      ctx.moveTo(0.13, -0.7); ctx.lineTo(0.3, -0.8);
    } else {
      ctx.moveTo(-0.13, -0.7); ctx.lineTo(-0.15 - sw * 0.16, -0.46);
      ctx.moveTo(0.13, -0.7); ctx.lineTo(0.15 + sw * 0.16, -0.46);
    }
    ctx.stroke();
    // 머리
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.arc(0, -0.87, 0.13, 0, 7); ctx.fill();
    ctx.fillStyle = p.hair;
    ctx.beginPath(); ctx.arc(0, -0.89, 0.135, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
    // 얼굴
    ctx.fillStyle = '#1b1b2a';
    ctx.strokeStyle = '#1b1b2a';
    ctx.lineWidth = 0.022;
    if (down) {
      for (const ex of [0.0, 0.07]) {
        ctx.beginPath();
        ctx.moveTo(ex - 0.02, -0.89); ctx.lineTo(ex + 0.02, -0.85);
        ctx.moveTo(ex + 0.02, -0.89); ctx.lineTo(ex - 0.02, -0.85);
        ctx.stroke();
      }
    } else {
      ctx.beginPath(); ctx.arc(0.02, -0.87, 0.018, 0, 7); ctx.arc(0.085, -0.87, 0.018, 0, 7); ctx.fill();
      if (run) { ctx.beginPath(); ctx.arc(0.055, -0.805, 0.028, 0, 7); ctx.fill(); }
    }
  }

  const mode = {
    id: 'ar',
    emoji: '🧍',
    name: '바닥 사람들',
    fingers: [1],
    hint: '📱 카메라를 바닥 쪽으로 비춰 주세요. 사람들이 나타나면 손가락으로 톡 건드려 보세요',
    demoHint: '마우스로 지나가는 사람들을 건드려 보세요. 넘어지거나 도망쳐요',

    enter(app) {
      count = 0;
      taps = [];
      popups = [];
      refind(app);
      app.setScore('😵 0');
      const defs = [
        { emoji: '🧭', label: '바닥 다시 찾기', time: 1.1, onClick: () => refind(app) },
        {
          emoji: '➕', label: '사람 더', onClick: () => {
            if (!floor) return;
            for (let i = 0; i < 3 && people.length < MAX_PEOPLE; i++) addPerson(i * 0.12);
            app.sfx.plop?.();
          },
        },
      ];
      // 휴대폰: 뒤 카메라로 바꾸고 기울기 센서를 켠다
      const needAsk = IS_MOBILE && typeof DeviceOrientationEvent !== 'undefined'
        && typeof DeviceOrientationEvent.requestPermission === 'function' && !sensor.on;
      if (needAsk) {
        defs.push({
          emoji: '📱', label: '기울기 켜기', onClick: async (b) => {
            if (await askSensor()) b.remove();
            else app.setHint('기울기 센서를 쓸 수 없어요. 화면을 직접 눌러 허용해 주세요', 5);
          },
        });
      }
      const btns = app.setTools(defs);
      sensorBtn = needAsk ? btns[2] : null;
      askSensor().then((ok) => { if (ok) sensorBtn?.remove(); });
      if (!app.demo && IS_MOBILE) app.setCamera('environment');

      onTap = (e) => {
        if (e.target.closest?.('.btn')) return;
        taps.push({ x: e.clientX, y: e.clientY });
      };
      app.els.stage.addEventListener('pointerdown', onTap);
    },

    exit(app) {
      app.els.stage.removeEventListener('pointerdown', onTap);
      people = [];
      floor = null;
      if (!app.demo && IS_MOBILE) app.setCamera('user');
    },

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;
      cam = camera(app);

      // ── 바닥 찾기: 카메라가 아래를 충분히 오래 보고 있으면 찾은 것으로 본다 ──
      const looking = cam.pitch > 0.3;
      if (!floor) {
        seekT = looking ? seekT + dt : 0;
        // 찾는 중 표시: 화면 가운데에서 점점 차오르는 고리
        const k = Math.min(1, seekT / 0.9);
        ctx.save();
        ctx.translate(app.W / 2, app.H * 0.55);
        ctx.strokeStyle = 'rgba(94, 240, 255, 0.35)';
        ctx.lineWidth = 6;
        ctx.setLineDash([10, 12]);
        ctx.beginPath(); ctx.ellipse(0, 0, 110, 46, 0, 0, 7); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#5ef0ff';
        ctx.beginPath(); ctx.ellipse(0, 0, 110, 46, 0, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = '26px Jua, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(looking ? '바닥을 찾는 중…' : '카메라를 바닥 쪽으로 ↓', 0, -64);
        ctx.restore();
        const at = looking && seekT > 0.9 ? toFloor(app.W / 2, app.H * 0.55) : null;
        if (at) found(app, at);
        taps.length = 0;
        return;
      }
      floor.t += dt;
      if (looking) lostT = 0;
      else {
        lostT += dt;
        if (lostT > 2.5) { lostT = -6; app.setHint('📱 사람들은 바닥에 있어요. 카메라를 아래로 내려 보세요', 4); }
      }

      // ── 바닥 무늬: 찾은 자리에서 퍼져 나가는 고리 ──
      ctx.save();
      ctx.lineWidth = 2;
      const spread = Math.min(1, floor.t / 0.8);
      for (let i = 1; i <= 4; i++) {
        const r = (AREA * 1.15 * i) / 4 * spread;
        ctx.beginPath();
        let open = false;
        for (let a = 0; a <= 48; a++) {
          const ang = (a / 48) * Math.PI * 2;
          const q = project(floor.cx + Math.cos(ang) * r, 0, floor.cz + Math.sin(ang) * r);
          if (!q) { open = false; continue; }
          if (open) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
          open = true;
        }
        ctx.strokeStyle = `rgba(94, 240, 255, ${0.16 + (i === 4 ? 0.22 : 0) + Math.max(0, 0.5 - floor.t) * 0.8})`;
        ctx.stroke();
      }
      for (let s = 0; s < 8; s++) {
        const ang = (s / 8) * Math.PI * 2;
        const a = project(floor.cx, 0, floor.cz);
        const b = project(floor.cx + Math.cos(ang) * AREA * 1.15 * spread, 0, floor.cz + Math.sin(ang) * AREA * 1.15 * spread);
        if (!a || !b) continue;
        ctx.strokeStyle = 'rgba(94, 240, 255, 0.12)';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();

      // ── 사람들 움직이기 ──
      for (const p of people) {
        p.cool -= dt;
        if (p.grow < 1) { p.grow = Math.min(1, p.grow + dt * 3); if (p.grow <= 0) continue; }
        if (p.state === 'fall') {
          p.st += dt;
          // 넘어지며 한 번 통 튄다
          const k = Math.min(1, p.st / 0.28);
          p.tilt = (Math.PI / 2) * (k < 1 ? k * k : 1 - Math.max(0, 0.1 - (p.st - 0.28)) * 1.2);
          if (p.st > 2.8) { p.state = 'up'; p.st = 0; }
          continue;
        }
        if (p.state === 'up') {
          p.st += dt;
          p.tilt = (Math.PI / 2) * Math.max(0, 1 - p.st / 0.45);
          if (p.st > 0.45) { p.state = 'walk'; p.tilt = 0; const s = spot(); p.tx = s.x; p.tz = s.z; }
          continue;
        }
        if (p.wait > 0) { p.wait -= dt; continue; }
        const run = p.state === 'flee';
        const dx = p.tx - p.x, dz = p.tz - p.z;
        const d = Math.hypot(dx, dz);
        const v = p.speed * (run ? 4.2 : 1);
        if (run) { p.st -= dt; if (p.st <= 0) { p.state = 'walk'; const s = spot(); p.tx = s.x; p.tz = s.z; } }
        if (d < 0.05) {
          const s = spot(); p.tx = s.x; p.tz = s.z;
          if (!run && Math.random() < 0.35) p.wait = 0.6 + Math.random() * 1.6; // 가끔 멈춰 서서 두리번거린다
          continue;
        }
        p.x += (dx / d) * v * dt;
        p.z += (dz / d) * v * dt;
        p.phase += v * dt * 30;
        p.hx = dx / d; p.hz = dz / d;
      }

      // ── 화면에 놓을 자리 계산 (먼 사람부터 그린다) ──
      const shown = [];
      for (const p of people) {
        if (p.grow <= 0) continue;
        const foot = project(p.x, 0, p.z);
        const head = project(p.x, p.h, p.z);
        if (!foot || !head) continue;
        const len = Math.hypot(head.x - foot.x, head.y - foot.y);
        if (len < 4 || foot.x < -200 || foot.x > app.W + 200 || foot.y < -200 || foot.y > app.H + 300) continue;
        // 걷는 방향이 화면에서 왼쪽인지 오른쪽인지
        if (p.hx !== undefined && p.state !== 'fall' && p.state !== 'up') {
          const ahead = project(p.x + p.hx * 0.05, 0, p.z + p.hz * 0.05);
          if (ahead && Math.abs(ahead.x - foot.x) > 0.3) p.face = ahead.x > foot.x ? 1 : -1;
        }
        shown.push({ p, foot, head, len });
      }
      shown.sort((a, b) => b.foot.d - a.foot.d);

      // ── 손가락(과 직접 누른 자리)으로 건드리기 ──
      const pokes = taps.splice(0);
      for (const h of hands) if (!h.stale) pokes.push(h.tips[1]);
      for (const at of pokes) {
        for (const s of shown) {
          const { p, foot, head, len } = s;
          if (p.cool > 0 || p.grow < 1 || p.state === 'fall' || p.state === 'up') continue;
          const mx = (foot.x + head.x) / 2, my = (foot.y + head.y) / 2;
          if (Math.hypot(at.x - mx, at.y - my) < len * 0.55 + 12) poke(app, p, at, mx);
        }
      }

      // ── 그리기 ──
      for (const { p, foot, head, len } of shown) {
        const g = p.grow < 1 ? 1 + Math.sin(p.grow * Math.PI) * 0.35 : 1;
        // 그림자
        ctx.save();
        ctx.translate(foot.x, foot.y);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.beginPath(); ctx.ellipse(0, 0, len * 0.26, len * 0.09, 0, 0, 7); ctx.fill();
        // 사람: 화면에서 "위"가 어디인지에 맞춰 세운다 (휴대폰이 기울어져도 똑바로 선다)
        ctx.rotate(Math.atan2(head.x - foot.x, -(head.y - foot.y)) + p.tilt * p.side);
        ctx.scale(len * g * p.grow * p.face, len * g * p.grow);
        drawPerson(ctx, p, t);
        ctx.restore();
        if (p.state === 'fall') {
          // 머리 위를 도는 별
          ctx.save();
          ctx.font = `${Math.max(12, len * 0.3)}px serif`;
          ctx.textAlign = 'center';
          for (let i = 0; i < 3; i++) {
            const a = t * 5 + (i * Math.PI * 2) / 3;
            ctx.fillText('⭐', foot.x + p.side * len * 0.8 + Math.cos(a) * len * 0.3, foot.y - len * 0.25 + Math.sin(a) * len * 0.1);
          }
          ctx.restore();
        } else if (p.state === 'flee') {
          ctx.save();
          ctx.font = `${Math.max(14, len * 0.4)}px Jua, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffe14d';
          ctx.fillText('!', head.x, head.y - len * 0.15);
          ctx.restore();
        }
      }

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const q of popups) {
        q.life -= dt;
        q.y -= 60 * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, q.life) * 2.5);
        ctx.font = '34px Jua, sans-serif';
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(13, 16, 48, 0.75)';
        ctx.strokeText(q.text, q.x, q.y);
        ctx.fillStyle = '#fff';
        ctx.fillText(q.text, q.x, q.y);
      }
      ctx.restore();
      popups = popups.filter((q) => q.life > 0);
    },
  };
  return mode;
}
