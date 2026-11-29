// 얼굴 인식: 카메라 영상에서 입의 위치와 "벌렸는지"를 찾아 준다 (과일 먹기용).
// 필요한 놀이에서만 켜고, 손 인식보다 드물게(1초에 약 15번) 돌려서 느려지지 않게 한다.

import { IS_MOBILE } from './hands.js';

const MP_VERSION = '0.10.14';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MAX_FACES = IS_MOBILE ? 2 : 4;
const INTERVAL_MS = IS_MOBILE ? 90 : 66;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class FaceTracker {
  constructor(video) {
    this.video = video;
    this.landmarker = null;
    this.loading = null;
    this.failed = false;
    this.demo = false;
    this.mirror = true;
    this.mouths = [];
    this._last = 0;
    this._seen = 0;
    this._space = false;
  }

  // 마우스 모드: 화면 아래 가운데에 가짜 입을 두고, 스페이스바를 누르면 벌린다
  startDemo() {
    this.demo = true;
    window.addEventListener('keydown', (e) => { if (e.code === 'Space') { this._space = true; e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') this._space = false; });
  }

  // 처음 쓸 때 한 번만 모델을 불러온다
  load() {
    if (this.demo || this.landmarker || this.failed) return Promise.resolve();
    this.loading ||= (async () => {
      try {
        const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
        const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
        const opts = (delegate) => ({
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numFaces: MAX_FACES,
          minFaceDetectionConfidence: 0.4,
          minFacePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });
        try {
          this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, opts('GPU'));
        } catch {
          this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, opts('CPU'));
        }
      } catch (err) {
        console.error(err);
        this.failed = true;
      }
    })();
    return this.loading;
  }

  get ready() { return this.demo || !!this.landmarker; }

  // 입 목록을 돌려준다: { x, y, w(입 너비), open(벌렸는지), gape(0~1 벌린 정도) }
  update(now, W, H) {
    if (this.demo) {
      const w = Math.min(W, H) * 0.13;
      this.mouths = [{ x: W / 2, y: H * 0.7, w, open: this._space, gape: this._space ? 1 : 0 }];
      return this.mouths;
    }
    const v = this.video;
    if (!this.landmarker || v.readyState < 2) return this.mouths;
    if (now - this._last < INTERVAL_MS) {
      if (now - this._seen > 400) this.mouths = [];
      return this.mouths;
    }
    this._last = now;
    const res = this.landmarker.detectForVideo(v, now);
    // 손 인식과 같은 방식: 거울처럼 뒤집고 화면을 가득 채운(cover) 좌표로 바꾼다
    const vw = v.videoWidth || 1, vh = v.videoHeight || 1;
    const s = Math.max(W / vw, H / vh);
    const dw = vw * s, dh = vh * s;
    const ox = (W - dw) / 2, oy = (H - dh) / 2;
    const mir = this.mirror;
    const pt = (p) => ({ x: ox + (mir ? 1 - p.x : p.x) * dw, y: oy + p.y * dh });
    const faces = res.faceLandmarks || [];
    if (faces.length) this._seen = now;
    this.mouths = faces.map((lm) => {
      const top = pt(lm[13]), bottom = pt(lm[14]); // 윗입술·아랫입술 안쪽
      const l = pt(lm[61]), r = pt(lm[291]); // 입꼬리
      const w = dist(l, r) || 1;
      const ratio = dist(top, bottom) / w;
      return {
        x: (top.x + bottom.x) / 2, y: (top.y + bottom.y) / 2, w,
        open: ratio > 0.22,
        gape: Math.max(0, Math.min(1, (ratio - 0.08) / 0.4)),
      };
    });
    return this.mouths;
  }
}
