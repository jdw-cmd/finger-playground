// 손 인식 엔진: 카메라 영상에서 두 손(손가락 10개)을 찾아
// 화면 좌표와 "집기 / 손가락 맞대기 / 펴기" 같은 동작으로 바꿔 준다.

import { lap, mark } from './perf.js';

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
    pts: raw.map((p) => ({ x: p.x, y: p.y })), // 화면에 쓰는 위치 (조금 앞질러 그린 값)
    // 보정 상태: x,y 걸러 낸 위치 / rx,ry 바로 전 원래 값 / dx,dy 걸러 낸 속도 / vx,vy 앞지르기용 속도
    _f: raw.map((p) => ({ x: p.x, y: p.y, rx: p.x, ry: p.y, dx: 0, dy: 0, vx: 0, vy: 0 })),
    _at: 0,
    tips: [],
    palm: { x: 0, y: 0 },
    size: 1,
    pinch: false, pinchStart: false, pinchEnd: false, _pp: false,
    pinchPos: { x: 0, y: 0 },
    pinchAt: { x: 0, y: 0 }, // 앞지르지 않은 집기 위치 (그림처럼 남는 것에 쓴다)
    touch: [false, false, false, false, false],
    touchStart: [false, false, false, false, false],
    _pt: [false, false, false, false, false],
    ext: [false, false, false, false, false],
    open: false, fist: false, grip: false,
    lastSeen: 0, stale: false,
  };
}

// One Euro 필터: 가만히 있으면 떨림을 줄이고, 빠르면 바로 따라간다.
// 값은 30Hz 인식·60Hz 그리기를 흉내 낸 실험으로 골랐다 (앞지르기와 함께 쓸 때 가장 덜 늦었다).
const MIN_CUTOFF = 1.8, BETA = 0.03, D_CUTOFF = 6;
const alphaOf = (hz, dt) => 1 / (1 + 1 / (2 * Math.PI * hz * dt));

function smooth(t, raw, at) {
  const dt = clamp((at - t._at) / 1000 || 0.033, 0.008, 0.12);
  t._at = at;
  const ad = alphaOf(D_CUTOFF, dt);
  for (let i = 0; i < 21; i++) {
    const s = t._f[i], r = raw[i];
    s.dx += ((r.x - s.rx) / dt - s.dx) * ad;
    s.dy += ((r.y - s.ry) / dt - s.dy) * ad;
    s.rx = r.x; s.ry = r.y;
    const a = alphaOf(MIN_CUTOFF + BETA * Math.hypot(s.dx, s.dy), dt);
    const px = s.x, py = s.y;
    s.x += (r.x - s.x) * a;
    s.y += (r.y - s.y) * a;
    s.vx += ((s.x - px) / dt - s.vx) * 0.6;
    s.vy += ((s.y - py) / dt - s.vy) * 0.6;
  }
}

// 인식과 인식 사이: 움직이던 속도로 최대 45ms만 앞질러 그린다. 가만히 있을 때는 앞지르지 않는다.
const LEAD_MAX = 45, LEAD_K = 0.8;
function predict(t, now, on) {
  const lead = on ? clamp(now - t._at, 0, LEAD_MAX) / 1000 * LEAD_K : 0;
  for (let i = 0; i < 21; i++) {
    const s = t._f[i], p = t.pts[i];
    const k = lead * clamp((Math.hypot(s.vx, s.vy) - 60) / 200, 0, 1);
    p.x = s.x + s.vx * k;
    p.y = s.y + s.vy * k;
  }
  place(t);
}

// 위치에서 바로 나오는 값
function place(t) {
  const p = t.pts;
  t.palm = palmOf(p);
  t.pinchPos.x = (p[4].x + p[8].x) / 2;
  t.pinchPos.y = (p[4].y + p[8].y) / 2;
}

// 3차원에서 손끝이 가운데 마디보다 손목에서 얼마나 먼지 (1.1 안팎이 편 손가락의 경계)
const reach3 = (w, tip) => Math.hypot(w[tip].x - w[0].x, w[tip].y - w[0].y, w[tip].z - w[0].z)
  / (Math.hypot(w[tip - 2].x - w[0].x, w[tip - 2].y - w[0].y, w[tip - 2].z - w[0].z) || 1);

// 걸러 낸 위치(앞지르기 전)로 손 모양을 알아본다
function derive(t, world) {
  const p = t._f;
  const size = Math.max(dist(p[0], p[9]), dist(p[5], p[17]) * 1.5, 1);
  t.size = size;
  t.tips = TIP_IDS.map((i) => t.pts[i]);
  t.pinchAt.x = (p[4].x + p[8].x) / 2;
  t.pinchAt.y = (p[4].y + p[8].y) / 2;

  // 엄지+검지 집기 (붙였다 뗐다 할 때 깜빡이지 않게 기준을 두 개 둔다)
  const d = dist(p[4], p[8]) / size;
  if (t.pinch) { if (d > 0.6) t.pinch = false; }
  else if (d < 0.35) t.pinch = true;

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
    // 화면에서도 3차원에서도 멀어야 편 것으로 본다 (손가락이 카메라를 향해 길어 보이는 착각을 막는다).
    // 켜짐·꺼짐 기준을 조금 달리해 경계에서 깜빡이지 않게 한다. 세계 좌표가 없으면(마우스) 화면만 본다.
    const on = t.ext[f];
    t.ext[f] = dist(p[tip], p[0]) > dist(p[tip - 2], p[0]) * (on ? 1.07 : 1.12)
      && (!world || reach3(world, tip) > (on ? 1.04 : 1.1));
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

// 일부 브라우저는 비디오를 사진으로 떼면 까맣거나 돌아간 채로 나온다. 작게 줄여 원래 화면과 비교한다.
function sameImage(frame, video) {
  try {
    const px = (src) => {
      const c = document.createElement('canvas');
      c.width = c.height = 16;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(src, 0, 0, 16, 16);
      return g.getImageData(0, 0, 16, 16).data;
    };
    const a = px(frame), b = px(video);
    let sum = 0;
    for (let i = 0; i < a.length; i++) if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
    return sum / 768 < 45;
  } catch { return true; }
}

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
    this.worker = null;
    this._pending = null;
    this.mouse = { x: 0, y: 0, down: false, shift: false, inside: false, count: 1, fist: '' };
  }

  // facing: 'user'(앞 카메라) | 'environment'(뒤 카메라)
  async initCamera(facing = 'user') {
    if (!navigator.mediaDevices?.getUserMedia) {
      const e = new Error('no-media'); e.name = 'NotSupportedError'; throw e;
    }
    this._id = (this._id || 0) + 1; // 지금 인식 중인 화면은 버린다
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
    this._id = (this._id || 0) + 1;
    this._pending = null;
    this.tracks.fill(null);
  }

  // 손 인식 준비: 일꾼에서 돌려 보고, 안 되면 예전처럼 본 작업에서 돌린다 (?worker=0 이면 처음부터 본 작업)
  async initModel() {
    this.options = {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: IS_MOBILE ? 4 : MAX_HANDS,
      // 여럿이 서면 손이 작게 잡히므로 처음 찾는 기준을 조금 낮춘다
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };
    if (await this._initWorker()) return;
    await this._initMain();
  }

  async _initMain() {
    const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const opts = (delegate) => ({ ...this.options, baseOptions: { ...this.options.baseOptions, delegate } });
    try {
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, opts('GPU'));
    } catch {
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, opts('CPU'));
    }
  }

  async _initWorker() {
    if (new URLSearchParams(location.search).get('worker') === '0') return false;
    if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) return false;
    // 그림 카드 없이 OffscreenCanvas가 안 되는 기기는 일꾼에서 느려진다
    try { if (!new OffscreenCanvas(1, 1).getContext('webgl2')) return false; } catch { return false; }
    let w;
    try { w = new Worker(new URL('./hand-worker.js', import.meta.url)); } catch { return false; }
    const ok = await new Promise((done) => {
      // 느린 인터넷에서 내려받는 중에 끊지 않도록, 진전이 있을 때마다 기다리는 시간을 새로 잡는다
      let timer = 0;
      const end = (v) => { clearTimeout(timer); done(v); };
      const wait = () => { clearTimeout(timer); timer = setTimeout(() => done(false), 60000); };
      wait();
      w.onmessage = ({ data }) => (data.type === 'step' ? wait() : end(data.type === 'ready'));
      w.onerror = () => end(false);
      w.postMessage({ type: 'init', base: MP_BASE, options: this.options });
    });
    if (!ok) { w.terminate(); return false; }
    this.worker = w;
    this._busy = false; this._got = 0; this._slow = 0; this._fails = 0; this._sentAt = 0;
    // 다른 앱에 다녀오는 동안 멈춘 시간은 세지 않는다
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this._sentAt = performance.now(); });
    w.onmessage = ({ data }) => this._onWorker(data);
    w.onerror = () => this._dropWorker('일꾼 오류');
    return true;
  }

  // 일꾼이 고장 났거나 너무 느리면 본 작업 방식으로 돌아간다
  _dropWorker(why) {
    if (!this.worker) return;
    console.warn('손 인식을 본 작업으로 바꿔요:', why);
    this.worker.terminate();
    this.worker = null;
    this._busy = false;
    this._pending = null;
    const retry = (n) => this._initMain().catch((err) => {
      console.error(err);
      if (n > 0) setTimeout(() => retry(n - 1), 3000);
    });
    retry(5);
  }

  _onWorker(d) {
    this._busy = false;
    if (d.type === 'error') {
      if (++this._fails >= 3) this._dropWorker(d.message);
      return;
    }
    if (d.type !== 'result' || d.id !== this._id) return; // 카메라를 바꾸기 전 화면의 결과는 버린다
    this._fails = 0;
    lap('손 인식(일꾼)', performance.now() - d.ms);
    // 처음 몇 번은 준비하느라 느리다. 그 뒤로도 계속 느리면 포기한다.
    if (++this._got > 10 && this._got <= 50 && d.ms > 350 && ++this._slow >= 15) { this._dropWorker('너무 느림'); return; }
    this._pending = { dets: this._map(d.landmarks, d.world, d.labels), at: d.ts };
  }

  // 새 카메라 화면이 있고 일꾼이 쉬고 있으면 한 장 보낸다
  _send(now) {
    const v = this.video;
    if (this._busy) {
      if (now - this._sentAt > 4000) this._dropWorker('대답 없음');
      return;
    }
    if (v.readyState < 2 || v.currentTime === this._lastVT) return;
    this._lastVT = v.currentTime;
    this._busy = true;
    this._sentAt = now;
    const w = this.worker, id = this._id;
    createImageBitmap(v).then((frame) => {
      if (this.worker !== w) { frame.close(); return; }
      if (id !== this._id || v.readyState < 2) { frame.close(); this._busy = false; return; } // 그 사이 카메라가 바뀌었다
      if (this._got < 3 && !sameImage(frame, v)) { frame.close(); this._dropWorker('화면 사진이 다르게 나옴'); return; }
      w.postMessage({ type: 'frame', frame, ts: now, id }, [frame]);
    }).catch((err) => {
      if (this.worker !== w) return;
      this._busy = false;
      if (++this._fails >= 3) this._dropWorker(String(err));
    });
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
    const m = mark();
    const res = this.landmarker.detectForVideo(v, now);
    lap('손 인식(본)', m);
    const hd = res.handedness || res.handednesses || [];
    return this._map(res.landmarks || [], res.worldLandmarks || [], hd.map((h) => h[0]?.categoryName || 'Right'));
  }

  // 영상은 (앞 카메라면 거울처럼 뒤집어) 화면을 가득 채우도록(cover) 보여 준다
  _map(landmarks, world, labels) {
    const v = this.video, mir = this.mirror;
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
    const s = Math.max(this.W / vw, this.H / vh);
    const dw = vw * s, dh = vh * s;
    const ox = (this.W - dw) / 2, oy = (this.H - dh) / 2;
    return landmarks.map((lm, i) => ({
      label: labels[i] || 'Right',
      world: world[i]?.length === 21 ? world[i] : null,
      pts: lm.map((p) => ({ x: ox + (mir ? 1 - p.x : p.x) * dw, y: oy + p.y * dh })),
    }));
  }

  // 새로 찾은 손을 이전 프레임의 손과 이어 붙인다 (가까운 손끼리 짝짓기)
  // at: 그 화면이 찍힌 때 (일꾼에서 늦게 온 결과는 지금보다 앞선다)
  _ingest(rawDets, now, at = now) {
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
        if (t._at) smooth(t, d.pts, at); else t._at = at;
        t.lastSeen = now;
        derive(t, d.world);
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
    else if (this.worker) {
      const got = this._pending;
      this._pending = null;
      if (got && now - got.at < 600) this._ingest(got.dets, now, got.at); // 너무 묵은 결과는 버린다
      this._send(now);
    } else {
      const dets = this._detect(now);
      if (dets) this._ingest(dets, now);
    }
    const out = [];
    for (const t of this.tracks) {
      if (!t) continue;
      // 인식 결과가 한동안 안 오면(일꾼 멈춤, 영상 멈춤) 손도 놓는다 — 얼어붙은 손이 버튼을 누르지 않게
      const age = now - t.lastSeen;
      if (age > 700) { this.tracks[t.slot] = null; continue; }
      t.stale = t.lastSeen !== this._detTime || age > 450;
      predict(t, now, !this.demo && !t.stale);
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
