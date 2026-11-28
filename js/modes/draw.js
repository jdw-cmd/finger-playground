// 🎨 3D 그림 그리기 — 엄지와 검지를 붙이고 움직이면 공중에 빛나는 선이 그려진다.
// 손을 카메라 쪽으로 내밀면 앞에, 뒤로 빼면 뒤에 그려져서 입체 그림이 된다.
// "돌려 보기"로 바꾸면 한 손 집기로 돌리고, 두 손 집기로 키우거나 줄여서 볼 수 있다.
// (3D 라이브러리 없이, 점들을 직접 원근 투영해서 그린다)

import { MAX_HANDS } from '../hands.js';

const COLORS = [
  { id: 'red', c: '#ff5470' },
  { id: 'orange', c: '#ff9f1c' },
  { id: 'yellow', c: '#ffe14d' },
  { id: 'green', c: '#5ee27a' },
  { id: 'blue', c: '#3ec5ff' },
  { id: 'purple', c: '#c77dff' },
  { id: 'rainbow', c: '#fff', bg: 'conic-gradient(#ff5470, #ff9f1c, #ffe14d, #5ee27a, #3ec5ff, #c77dff, #ff5470)', title: '무지개' },
  { id: 'eraser', c: '#e8ebff', emoji: '🧽', title: '지우개' },
];
const TITLES = { red: '빨강', orange: '주황', yellow: '노랑', green: '초록', blue: '파랑', purple: '보라' };
const SIZES = [
  { w: 8, label: '가는 붓' },
  { w: 16, label: '보통 붓' },
  { w: 30, label: '굵은 붓' },
];
const CAM = 3.2; // 눈(카메라)에서 그림 한가운데까지의 거리
const DEPTH = 1.2; // 앞뒤로 그릴 수 있는 범위(±)
const MAX_POINTS = 6000;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ── 3×3 회전 행렬 ──
const identity = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mul = (a, b) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  }
  return o;
};
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };

export function createDrawMode() {
  let color = COLORS[6];
  let sizeIdx = 1;
  let strokes = []; // { w, pts: [{ x, y, z, c }] } — 그림 공간(돌리기 전) 좌표
  let total = 0;
  const live = new Array(MAX_HANDS).fill(null); // 손마다 지금 긋고 있는 선
  const hues = Array.from({ length: MAX_HANDS }, (_, i) => (i * 47) % 360);
  const depth = new Array(MAX_HANDS).fill(0); // 손마다 부드럽게 따라가는 깊이
  let ref = 0; // 기준 손 크기: 이보다 크게 보이면(가까우면) 앞, 작으면 뒤
  let demoZ = 0; // 마우스 모드에서는 휠로 깊이를 바꾼다
  let R = identity();
  let zoom = 1;
  let viewing = false;
  let swatches = [], viewBtn = null;
  const st = { grab: null, two: null, vx: 0, vy: 0, lastAng: 0 };
  let W = 1, H = 1, S = 1;

  const onWheel = (e) => { demoZ = clamp(demoZ - e.deltaY * 0.002, -DEPTH, DEPTH); };

  // 그림 공간의 점 → 화면 좌표와 원근 배율
  function project(p) {
    const x = (R[0] * p.x + R[1] * p.y + R[2] * p.z) * zoom;
    const y = (R[3] * p.x + R[4] * p.y + R[5] * p.z) * zoom;
    const z = Math.min((R[6] * p.x + R[7] * p.y + R[8] * p.z) * zoom, CAM - 0.4);
    const k = CAM / (CAM - z);
    return { sx: W / 2 + x * k * S, sy: H / 2 + y * k * S, k, z };
  }

  // 화면의 점(깊이 z) → 그림 공간의 점. 지금 돌려 놓은 방향 그대로 그 자리에 그려진다.
  function unproject(px, py, z) {
    const k = CAM / (CAM - z);
    const x = (px - W / 2) / S / k / zoom, y = (py - H / 2) / S / k / zoom, zz = z / zoom;
    return { x: R[0] * x + R[3] * y + R[6] * zz, y: R[1] * x + R[4] * y + R[7] * zz, z: R[2] * x + R[5] * y + R[8] * zz };
  }

  function spin(dx, dy) { R = mul(rotX(-dy), mul(rotY(dx), R)); }

  function penColor(slot) {
    return color.id === 'rainbow' ? `hsl(${hues[slot]}, 100%, 62%)` : color.c;
  }

  function addPoint(slot, px, py, z) {
    let s = live[slot];
    const p = unproject(px, py, z);
    p.c = penColor(slot);
    if (!s) {
      s = live[slot] = { w: SIZES[sizeIdx].w, pts: [p], lx: px, ly: py };
      strokes.push(s);
      total++;
      return;
    }
    const d = Math.hypot(px - s.lx, py - s.ly);
    if (d < 3) return;
    s.pts.push(p);
    s.lx = px; s.ly = py;
    total++;
    hues[slot] = (hues[slot] + d * 0.6) % 360;
    // 너무 많아지면 가장 오래된 선부터 지운다
    while (total > MAX_POINTS && strokes.length > 1 && !live.includes(strokes[0])) total -= strokes.shift().pts.length;
  }

  // 지우개: 화면에서 지우개 원 안에 들어온 점을 없애고, 끊긴 선은 둘로 나눈다
  function erase(px, py, r) {
    const next = [];
    for (const s of strokes) {
      let run = [];
      let cut = false;
      for (const p of s.pts) {
        const q = project(p);
        if (Math.hypot(q.sx - px, q.sy - py) < r) {
          cut = true;
          if (run.length) next.push({ w: s.w, pts: run });
          run = [];
        } else run.push(p);
      }
      if (!cut) next.push(s);
      else if (run.length) next.push({ w: s.w, pts: run });
    }
    strokes = next;
    total = strokes.reduce((n, s) => n + s.pts.length, 0);
  }

  function clearAll() {
    strokes = [];
    total = 0;
    live.fill(null);
  }

  function setViewing(app, on) {
    viewing = on;
    live.fill(null);
    st.grab = st.two = null;
    st.vx = on ? 0.5 : 0; st.vy = 0;
    if (viewBtn) {
      viewBtn.querySelector('.emo').textContent = on ? '✏️' : '🔄';
      viewBtn.querySelector('.lbl').textContent = on ? '그리기' : '돌려 보기';
    }
    app.setHint(on
      ? (app.demo ? '마우스로 끌면 그림이 돌아가요. Shift를 누른 채 끌면 커져요' : '🤏 한 손으로 집어 그림을 돌리고, 두 손으로 집어 벌리면 커져요')
      : '✏️ 다시 그려요. 돌려 놓은 방향 그대로 이어서 그릴 수 있어요', 6);
  }

  function selectColor(i) {
    color = COLORS[i];
    swatches.forEach((b, j) => b.classList.toggle('active', j === i));
  }

  return {
    id: 'draw',
    emoji: '🎨',
    name: '3D 그림',
    fingers: [0, 1],
    hint: '🤏 엄지와 검지를 붙이고 움직이면 그려져요. 손을 앞으로 내밀거나 뒤로 빼면 입체로 그려져요!',
    demoHint: '마우스를 누른 채 움직이면 그려져요. 마우스 휠로 앞뒤 깊이를 바꿔요',

    enter(app) {
      swatches = app.setSide(COLORS.map((c, i) => ({
        emoji: c.emoji || '',
        cls: 'swatch',
        color: c.c,
        bg: c.bg,
        title: c.title || TITLES[c.id],
        time: 0.7,
        onClick: () => selectColor(i),
      })));
      selectColor(COLORS.indexOf(color));
      const btns = app.setTools([
        {
          emoji: '🖌️', label: SIZES[sizeIdx].label,
          onClick: (b) => {
            sizeIdx = (sizeIdx + 1) % SIZES.length;
            b.querySelector('.lbl').textContent = SIZES[sizeIdx].label;
          },
        },
        { emoji: '🔄', label: '돌려 보기', onClick: () => { setViewing(app, !viewing); app.sfx.swoosh(); } },
        {
          emoji: '🎯', label: '정면으로', time: 1.1,
          onClick: () => { R = identity(); zoom = 1; st.vx = st.vy = 0; },
        },
        { emoji: '🧹', label: '모두 지우기', time: 1.5, onClick: () => { clearAll(); app.sfx.whoosh(); } },
      ]);
      viewBtn = btns[1];
      viewing = false;
      if (app.demo) window.addEventListener('wheel', onWheel, { passive: true });
    },

    exit() {
      live.fill(null);
      st.grab = st.two = null;
      viewBtn = null;
      window.removeEventListener('wheel', onWheel);
    },

    update(app, hands, dt) {
      const fx = app.fx;
      W = app.W; H = app.H; S = Math.min(W, H) / 2;
      const pin = hands.filter((h) => h.pinch && !h.stale);

      // ── 손마다 깊이 재기: 손이 크게 보일수록(가까울수록) 앞쪽 ──
      for (const h of hands) {
        if (h.stale) continue;
        if (!ref) ref = h.size;
        ref += (h.size - ref) * Math.min(1, dt / 30); // 서 있는 자리가 바뀌면 기준도 천천히 따라간다
        const raw = clamp(Math.log(h.size / ref) * 2.2 + demoZ, -DEPTH, DEPTH);
        depth[h.slot] = h.pinchStart ? raw : depth[h.slot] + (raw - depth[h.slot]) * (1 - Math.exp(-10 * dt));
      }

      if (viewing) {
        // ── 돌려 보기: 한 손 = 돌리기, 두 손 = 크기·기울기 ──
        let pair = null;
        if (pin.length >= 2) {
          const held = st.two && [pin.find((h) => h.slot === st.two.a), pin.find((h) => h.slot === st.two.b)];
          pair = held && held[0] && held[1] ? held : [pin[0], pin[1]];
        }
        if (pair) {
          const a = pair[0].pinchPos, b = pair[1].pinchPos;
          const d = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y));
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          if (!st.two || st.two.a !== pair[0].slot || st.two.b !== pair[1].slot) {
            st.two = { a: pair[0].slot, b: pair[1].slot, d, zoom };
          } else {
            zoom = clamp((st.two.zoom * d) / st.two.d, 0.35, 3.5);
            let da = ang - st.lastAng;
            if (da > Math.PI) da -= Math.PI * 2;
            if (da < -Math.PI) da += Math.PI * 2;
            R = mul(rotZ(da), R);
          }
          st.lastAng = ang;
          st.grab = null;
          st.vx = st.vy = 0;
          fx.save();
          fx.strokeStyle = '#66e8ff';
          fx.lineWidth = 4;
          fx.setLineDash([14, 10]);
          fx.beginPath(); fx.moveTo(a.x, a.y); fx.lineTo(b.x, b.y); fx.stroke();
          fx.setLineDash([]);
          fx.font = '30px Jua, sans-serif';
          fx.textAlign = 'center';
          fx.fillStyle = '#fff';
          fx.fillText(`× ${zoom.toFixed(1)}`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 18);
          fx.restore();
        } else if (pin.length === 1) {
          st.two = null;
          const h = (st.grab && pin.find((x) => x.slot === st.grab.slot)) || pin[0], p = h.pinchPos;
          if (st.grab && st.grab.slot === h.slot) {
            const k = (Math.PI * 2 * 0.9) / H;
            const dx = (p.x - st.grab.x) * k, dy = (p.y - st.grab.y) * k;
            spin(dx, dy);
            const m = 1 - Math.exp(-18 * dt);
            st.vx += (dx / dt - st.vx) * m;
            st.vy += (dy / dt - st.vy) * m;
          } else { st.vx = st.vy = 0; }
          st.grab = { slot: h.slot, x: p.x, y: p.y };
        } else {
          // 놓으면 돌던 힘으로 더 돌다가, 천천히 혼자 돈다 (입체인 것이 잘 보이게)
          st.two = null;
          st.grab = null;
          spin(st.vx * dt, st.vy * dt);
          st.vx += (0.5 - st.vx) * (1 - Math.exp(-1.6 * dt));
          st.vy *= Math.exp(-2.6 * dt);
        }
      } else {
        // ── 그리기 ──
        for (let slot = 0; slot < MAX_HANDS; slot++) {
          const h = hands.find((x) => x.slot === slot);
          if (!h || !h.pinch) { live[slot] = null; continue; }
          if (h.stale) continue;
          if (h.pinchStart) app.sfx.pinch();
          const p = h.pinchPos;
          if (color.id === 'eraser') erase(p.x, p.y, SIZES[sizeIdx].w * 1.6);
          else addPoint(slot, p.x, p.y, depth[slot]);
        }
      }

      // ── 그림 그리기: 가까운 선은 굵게, 먼 선은 가늘게 ──
      fx.save();
      fx.lineCap = 'round';
      fx.lineJoin = 'round';
      for (const s of strokes) {
        const q = s.pts.map(project);
        if (q.length === 1) {
          fx.globalAlpha = 1;
          fx.fillStyle = s.pts[0].c;
          fx.beginPath(); fx.arc(q[0].sx, q[0].sy, (s.w * q[0].k * zoom) / 2, 0, 7); fx.fill();
          continue;
        }
        // 빛 번짐: 선 하나를 한 번에 그어 겹침 자국이 생기지 않게 한다
        const mid = q.length >> 1;
        fx.globalAlpha = 0.25;
        fx.strokeStyle = s.pts[mid].c;
        fx.lineWidth = s.w * q[mid].k * zoom * 2.4;
        fx.beginPath();
        fx.moveTo(q[0].sx, q[0].sy);
        for (let i = 1; i < q.length; i++) fx.lineTo(q[i].sx, q[i].sy);
        fx.stroke();
        // 속심: 마디마다 굵기(원근)와 색(무지개)이 달라진다
        fx.globalAlpha = 1;
        for (let i = 1; i < q.length; i++) {
          fx.strokeStyle = s.pts[i].c;
          fx.lineWidth = s.w * ((q[i - 1].k + q[i].k) / 2) * zoom;
          fx.beginPath();
          fx.moveTo(q[i - 1].sx, q[i - 1].sy);
          fx.lineTo(q[i].sx, q[i].sy);
          fx.stroke();
        }
      }
      fx.restore();

      // ── 붓 미리보기: 앞으로 내밀수록 고리가 커진다 ──
      if (!viewing) {
        fx.save();
        fx.textAlign = 'center';
        fx.font = '18px Jua, sans-serif';
        for (const h of hands) {
          if (h.stale) continue;
          const p = h.pinchPos;
          const z = depth[h.slot];
          const k = CAM / (CAM - z);
          const eraser = color.id === 'eraser';
          const r = eraser ? SIZES[sizeIdx].w * 1.6 : Math.max(6, (SIZES[sizeIdx].w * k) / 2 + 3);
          fx.beginPath();
          fx.arc(p.x, p.y, r, 0, 7);
          fx.lineWidth = eraser ? 3 : 4;
          fx.strokeStyle = '#fff';
          if (eraser) fx.setLineDash([6, 6]);
          fx.stroke();
          fx.setLineDash([]);
          if (!eraser) {
            fx.globalAlpha = h.pinch ? 1 : 0.35;
            fx.fillStyle = penColor(h.slot);
            fx.fill();
            fx.globalAlpha = 0.9;
            fx.fillStyle = '#fff';
            fx.fillText(z > 0.25 ? '앞' : z < -0.25 ? '뒤' : '', p.x, p.y - r - 8);
            fx.globalAlpha = 1;
          }
        }
        fx.restore();
      }
    },
  };
}
