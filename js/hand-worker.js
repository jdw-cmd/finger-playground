// 손 인식 일꾼: 화면을 그리는 본 작업과 따로 돌아서, 손을 찾는 동안에도 화면이 멈추지 않는다.
// 일반(classic) 일꾼이어야 한다 — MediaPipe가 importScripts로 wasm을 불러온다.

let lm = null;

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      const vision = await import(`${data.base}/vision_bundle.mjs`);
      self.postMessage({ type: 'step' });
      const fileset = await vision.FilesetResolver.forVisionTasks(`${data.base}/wasm`);
      const res = await fetch(data.options.baseOptions.modelAssetPath);
      if (!res.ok) throw new Error(`모델 ${res.status}`);
      const modelAssetBuffer = new Uint8Array(await res.arrayBuffer());
      self.postMessage({ type: 'step' });
      const baseOptions = { modelAssetBuffer, delegate: data.options.baseOptions.delegate };
      lm = await vision.HandLandmarker.createFromOptions(fileset, { ...data.options, baseOptions });
      self.postMessage({ type: 'ready' });
    } catch (err) {
      self.postMessage({ type: 'error', message: String(err?.message || err) });
    }
    return;
  }
  const { frame, ts, id } = data;
  try {
    const t0 = performance.now();
    const r = lm.detectForVideo(frame, ts);
    const hd = r.handedness || r.handednesses || [];
    self.postMessage({
      type: 'result', id, ts, ms: performance.now() - t0,
      landmarks: r.landmarks || [], world: r.worldLandmarks || [],
      labels: hd.map((h) => h[0]?.categoryName || 'Right'),
    });
  } catch (err) {
    self.postMessage({ type: 'error', id, message: String(err?.message || err) });
  } finally {
    frame.close?.();
  }
};
