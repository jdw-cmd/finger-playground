// 손 인식 엔진: 카메라 영상에서 두 손(손가락 10개)을 찾아
// 화면 좌표와 "집기 / 손가락 맞대기 / 펴기" 같은 동작으로 바꿔 준다.

const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// 손가락마다 정해진 색 (왼쪽 화면 손 5개 + 오른쪽 화면 손 5개)
export const FINGER_COLORS = [
  '#ff5470', '#ff9f1c', '#ffe14d', '#5ee27a', '#3ec5ff',
  '#7c8cff', '#c77dff', '#ff7ad9', '#2de2c5', '#c8ff5e',
];

// 한 화면에서 함께 인식하는 손의 최대 개수 (4명 × 두 손)
export const MAX_HANDS = 8;

// 휴대폰·태블릿은 힘이 모자라므로 한 번에 찾는 손을 줄인다
export const IS_MOBILE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  && Math.min(screen.width, screen.height) < 900;

// 손 자리(slot)와 손가락 번호로 색을 고른다. 손이 많아지면 같은 색 묶음을 돌려 쓴다.
export const fingerColor = (slot, f) => FINGER_COLORS[(slot * 5 + f) % FINGER_COLORS.length];

export const TIP_IDS = [4, 8, 12, 16, 20];

export const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const GRACE_MS = 220; // 손이 잠깐 안 보여도 이만큼은 기다려 준다

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function palmOf(pts) {
  let x = 0, y = 0;
  for (const i of [0, 5, 9, 13, 17]) { x += pts[i].x; y += pts[i].y; }
  return { x: x / 5, y: y / 5 };
}

function newTrack(slot, raw) {
  return {
    slot,
    pts: raw.map((p) => ({ x: p.x, y: p.y })),
    tips: [],
    palm: { x: 0, y: 0 },
    size: 1,
    pinch: false, pinchStart: false, pinchEnd: false, _pp: false,
    pinchPos: { x: 0, y: 0 },
    touch: [false, false, false, false, false],
    touchStart: [false, false, false, false, false],
    _pt: [false, false, false, false, false],
    ext: [false, false, false, false, false],
    open: false, fist: false, grip: false,
    lastSeen: 0, stale: false,
  };
}

// 떨림은 줄이고, 빠른 움직임은 바로 따라가도록 속도에 따라 보정 강도를 바꾼다
function smooth(t, raw) {
  const k = Math.max(20, t.size * 0.35);
  for (let i = 0; i < 21; i++) {
    const s = t.pts[i], r = raw[i];
    const a = clamp(0.35 + Math.hypot(r.x - s.x, r.y - s.y) / k, 0.35, 1);
    s.x += (r.x - s.x) * a;
    s.y += (r.y - s.y) * a;
  }
}

function derive(t) {
  const p = t.pts;
  const size = Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.5, 1);
  t.size = size;
  t.palm = palmOf(p);
  t.tips = TIP_IDS.map((i) => p[i]);

  // 엄지+검지 집기 (붙였다 뗐다 할 때 깜빡이지 않게 기준을 두 개 둔다)
  const d = dist(p[4], p[8]) / size;
  if (t.pinch) { if (d > 0.6) t.pinch = false; }
  else if (d < 0.35) t.pinch = true;
  t.pinchPos = { x: (p[4].x + p[8].x) / 2, y: (p[4].y + p[8].y) / 2 };

  // 엄지와 나머지 손가락 맞대기
  for (let f = 1; f < 5; f++) {
    const dd = dist(p[4], p[TIP_IDS[f]]) / size;
    if (t.touch[f]) { if (dd > 0.58) t.touch[f] = false; }
    else if (dd < 0.33) t.touch[f] = true;
  }

  // 손가락 펴짐 여부
  t.ext[0] = dist(p[4], p[17]) > dist(p[2], p[17]) * 1.15;
  let n = 0;
  for (let f = 1; f < 5; f++) {
    const tip = TIP_IDS[f];
    t.ext[f] = dist(p[tip], p[0]) > dist(p[tip - 2], p[0]) * 1.12;
    if (t.ext[f]) n++;
  }
  t.open = n >= 3 && !t.pinch;
  t.fist = n === 0;
  // 꽉 쥔 주먹: 검지·중지 끝이 손바닥 안쪽까지 말려 들어왔다 (집기 모양과 구별된다)
  t.grip = t.fist && dist(p[8], p[0]) < size * 1.12 && dist(p[12], p[0]) < size * 1.12;
  if (t.grip) t.pinch = false; // 꽉 쥔 주먹은 집기로 치지 않는다
}

// 마우스 연습 모드에서 쓰는 손 모양 (손바닥 길이를 1로 본 좌표)
const TEMPLATE = [
  [0, 0],
  [-0.25, -0.15], [-0.5, -0.35], [-0.68, -0.55], [-0.8, -0.75],
  [-0.25, -0.9], [-0.3, -1.3], [-0.33, -1.55], [-0.35, -1.8],
  [0, -1.0], [0, -1.45], [0, -1.72], [0, -1.95],
  [0.22, -0.92], [0.27, -1.32], [0.3, -1.57], [0.32, -1.78],
  [0.42, -0.78], [0.5, -1.08], [0.55, -1.28], [0.58, -1.45],
];

export class HandTracker {
  constructor(video) {
    this.video = video;
    this.tracks = new Array(MAX_HANDS).fill(null);
    this.landmarker = null;
    this.demo = false;
    this.mirror = true; // 앞 카메라는 거울처럼 뒤집어 보여 준다. 뒤 카메라는 그대로.
    this.facing = 'user';
    this.W = 1; this.H = 1;
    this._lastVT = -1;
    this._detTime = 0;
    this.mouse = { x: 0, y: 0, down: false, shift: false, inside: false, count: 1, fist: '' };
  }

  // facing: 'user'(앞 카메라) | 'environment'(뒤 카메라)
  async initCamera(facing = 'user') {
    if (!navigator.mediaDevices?.getUserMedia) {
      const e = new Error('no-media'); e.name = 'NotSupportedError'; throw e;
    }
    // 휴대폰은 카메라 두 개를 동시에 열지 못하므로 먼저 끈다
    this.video.srcObject?.getTracks().forEach((t) => t.stop());
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: facing } },
      audio: false,
    });
    this.video.srcObject = stream;
    await this.video.play();
    // 컴퓨터 웹캠처럼 방향을 알 수 없는 카메라는 앞 카메라로 본다
    const got = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
    this.facing = got === 'environment' ? 'environment' : 'user';
    this.mirror = this.facing === 'user';
    this._lastVT = -1;
    this.tracks.fill(null);
  }

  async initModel() {
    const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numHands: IS_MOBILE ? 4 : MAX_HANDS,
      // 여럿이 서면 손이 작게 잡히므로 처음 찾는 기준을 조금 낮춘다
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, opts('GPU'));
    } catch {
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, opts('CPU'));
    }
  }

  // 카메라 없이 마우스로 손을 흉내 낸다: 움직이기=손, 누르기=집기, Shift=두 손,
  // 숫자 키 1~8 = 손 개수(여러 사람 흉내), F = 모든 손 주먹, G = 반대편 손만 주먹, V = 가위(검지·중지)
  startDemo() {
    this.demo = true;
    const m = this.mouse;
    const move = (e) => { m.x = e.clientX; m.y = e.clientY; m.shift = e.shiftKey; m.inside = true; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', (e) => {
      move(e);
      if (!e.target.closest?.('.btn')) m.down = true; // 버튼을 누를 때는 집기로 치지 않는다
    });
    window.addEventListener('pointerup', () => { m.down = false; });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Shift') m.shift = true;
      else if (e.key >= '1' && e.key <= String(MAX_HANDS)) m.count = Number(e.key);
      else if (e.code === 'KeyF') m.fist = 'all';
      else if (e.code === 'KeyG') m.fist = 'odd';
      else if (e.code === 'KeyV') m.fist = 'v';
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Shift') m.shift = false;
      else if (e.code === 'KeyF' || e.code === 'KeyG' || e.code === 'KeyV') m.fist = '';
    });
    document.addEventListener('pointerleave', () => { m.inside = false; });
  }

  _demoDets() {
    const m = this.mouse;
    if (!m.inside) return [];
    const S = clamp(this.H * 0.11, 55, 110);
    // shape: '' = 편 손, 'fist' = 주먹, 'v' = 가위
    const make = (x, y, flip, label, shape) => {
      const pts = TEMPLATE.map(([tx, ty]) => ({ x: flip ? -tx : tx, y: ty }));
      const tipAt = { x: pts[8].x, y: pts[8].y }; // 주먹을 쥐어도 손 위치는 그대로 둔다
      const fist = shape === 'fist';
      if (shape === 'v') {
        for (const k of [13, 17]) {
          pts[k + 1] = { x: pts[k].x * 1.02, y: pts[k].y - 0.22 };
          pts[k + 2] = { x: pts[k].x * 0.95, y: pts[k].y + 0.02 };
          pts[k + 3] = { x: pts[k].x * 0.8, y: pts[k].y + 0.28 };
        }
        pts[3] = { x: pts[5].x * 1.3, y: pts[5].y + 0.2 };
        pts[4] = { x: pts[13].x, y: pts[13].y + 0.25 };
      } else if (fist) {
        for (const k of [5, 9, 13, 17]) {
          pts[k + 1] = { x: pts[k].x * 1.02, y: pts[k].y - 0.22 };
          pts[k + 2] = { x: pts[k].x * 0.95, y: pts[k].y + 0.02 };
          pts[k + 3] = { x: pts[k].x * 0.8, y: pts[k].y + 0.28 };
        }
        pts[3] = { x: pts[5].x * 1.3, y: pts[5].y + 0.2 };
        pts[4] = { x: pts[9].x + (flip ? 0.08 : -0.08), y: pts[9].y + 0.3 };
      } else if (m.down) {
        pts[4] = { x: pts[8].x + (flip ? -0.04 : 0.04), y: pts[8].y + 0.04 };
        pts[3] = { x: (pts[2].x + pts[8].x) / 2, y: (pts[2].y + pts[8].y) / 2 };
      }
      const ox = x - tipAt.x * S, oy = y - tipAt.y * S;
      return { label, pts: pts.map((p) => ({ x: ox + p.x * S, y: oy + p.y * S })) };
    };
    const n = Math.max(m.count, m.shift || m.fist === 'all' || m.fist === 'odd' ? 2 : 1);
    const dets = [];
    for (let i = 0; i < n; i++) {
      // 두 손씩 한 사람: 짝수 번째는 마우스 쪽, 홀수 번째는 좌우 반대편. 사람마다 조금씩 비켜 선다.
      const person = i >> 1;
      const dx = person * this.W * 0.13 * (person % 2 ? -1 : 1);
      const dy = person * S * 1.1 * (person % 2 ? 1 : -1);
      const x = i % 2 ? this.W - m.x - dx : m.x + dx;
      const shape = m.fist === 'all' || (m.fist === 'odd' && i % 2 === 1) ? 'fist' : m.fist === 'v' ? 'v' : '';
      dets.push(make(x, m.y + dy, i % 2 === 1, i % 2 ? 'Left' : 'Right', shape));
    }
    return dets;
  }

  _detect(now) {
    const v = this.video;
    if (!this.landmarker || v.readyState < 2 || v.currentTime === this._lastVT) return null;
    this._lastVT = v.currentTime;
    const res = this.landmarker.detectForVideo(v, now);
    const hd = res.handedness || res.handednesses || [];
    // 영상은 (앞 카메라면 거울처럼 뒤집어) 화면을 가득 채우도록(cover) 보여 준다
    const mir = this.mirror;
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
    const s = Math.max(this.W / vw, this.H / vh);
    const dw = vw * s, dh = vh * s;
    const ox = (this.W - dw) / 2, oy = (this.H - dh) / 2;
    return (res.landmarks || []).map((lm, i) => ({
      label: hd[i]?.[0]?.categoryName || 'Right',
      pts: lm.map((p) => ({ x: ox + (mir ? 1 - p.x : p.x) * dw, y: oy + p.y * dh })),
    }));
  }

  // 새로 찾은 손을 이전 프레임의 손과 이어 붙인다 (가까운 손끼리 짝짓기)
  _ingest(rawDets, now) {
    const tracks = this.tracks;
    const N = tracks.length;

    // 같은 손이 두 번 잡히는 경우를 걸러 낸다
    const dets = [];
    for (const d of rawDets) {
      d.palm = palmOf(d.pts);
      d.size = dist(d.pts[0], d.pts[9]);
      if (!dets.some((u) => dist(u.palm, d.palm) < Math.max(u.size, d.size) * 0.5)) dets.push(d);
    }

    const assigned = new Array(N).fill(null);
    const used = new Set();
    const pairs = [];
    dets.forEach((d, di) => {
      tracks.forEach((t, ti) => { if (t) pairs.push({ di, ti, d: dist(d.palm, t.palm) }); });
    });
    pairs.sort((a, b) => a.d - b.d);
    for (const p of pairs) {
      if (used.has(p.di) || assigned[p.ti]) continue;
      if (p.d > Math.max(170, tracks[p.ti].size * 2.5)) continue;
      assigned[p.ti] = dets[p.di];
      used.add(p.di);
    }
    dets.forEach((d, di) => {
      if (used.has(di)) return;
      // 새 손은 빈자리에 넣는다. 화면 왼쪽 손은 짝수, 오른쪽 손은 홀수 자리를 먼저 찾아
      // 한 사람의 두 손이 서로 다른 색 묶음을 갖게 한다.
      const parity = d.label === 'Right' ? 0 : 1;
      const free = (s) => !assigned[s] && !tracks[s];
      let slot = -1;
      for (let s = 0; s < N && slot < 0; s++) if (free(s) && s % 2 === parity) slot = s;
      for (let s = 0; s < N && slot < 0; s++) if (free(s)) slot = s;
      for (let s = 0; s < N && slot < 0; s++) if (!assigned[s]) slot = s; // 사라지는 중인 손 자리
      if (slot < 0) return;
      tracks[slot] = null;
      assigned[slot] = d;
    });
    for (let s = 0; s < N; s++) {
      const d = assigned[s];
      let t = tracks[s];
      if (d) {
        if (!t) t = tracks[s] = newTrack(s, d.pts);
        else smooth(t, d.pts);
        t.lastSeen = now;
        derive(t);
      } else if (t && now - t.lastSeen > GRACE_MS) {
        tracks[s] = null;
      }
    }
    this._detTime = now;
  }

  // 매 프레임 호출. 지금 보이는 손 목록을 돌려준다.
  update(now, W, H) {
    this.W = W; this.H = H;
    if (this.demo) this._ingest(this._demoDets(), now);
    else {
      const dets = this._detect(now);
      if (dets) this._ingest(dets, now);
    }
    const out = [];
    for (const t of this.tracks) {
      if (!t) continue;
      t.stale = t.lastSeen !== this._detTime;
      t.pinchStart = t.pinch && !t._pp;
      t.pinchEnd = !t.pinch && t._pp;
      t._pp = t.pinch;
      for (let f = 1; f < 5; f++) {
        t.touchStart[f] = t.touch[f] && !t._pt[f];
        t._pt[f] = t.touch[f];
      }
      out.push(t);
    }
    return out;
  }
}
