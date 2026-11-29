// 🚀 3D 장난감 — 공중에 뜬 장난감을 손으로 집어서 돌리고, 두 손으로 늘리고, 분해해 본다.
// 한 손 집기 = 돌리기 / 두 손 집기 = 크기·기울기·위치 바꾸기
// 같은 틀로 놀이 두 개를 만든다: 장난감(🚀 3D 장난감)과 분자 모형(⚗️ 분자).

import { label, C } from '../ui.js';
import { IS_MOBILE } from '../hands.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 원소: 과학책에서 흔히 쓰는 색 (수소 흰색, 탄소 검정, 질소 파랑, 산소 빨강 …)
const ELEMENTS = {
  H: { color: 0xf4f6ff, r: 0.3, name: '수소' },
  C: { color: 0x4a5072, r: 0.46, name: '탄소' },
  N: { color: 0x4f7bff, r: 0.44, name: '질소' },
  O: { color: 0xff4d5e, r: 0.43, name: '산소' },
  Na: { color: 0xb07cff, r: 0.34, name: '나트륨' },
  Cl: { color: 0x5ee27a, r: 0.46, name: '염소' },
};

// 분자: 원자 자리(Å 단위 근사)와 결합(원자 번호 둘, 결합 수)
const hex = (r, fn) => Array.from({ length: 6 }, (_, k) => fn(Math.cos((k * Math.PI) / 3) * r, Math.sin((k * Math.PI) / 3) * r));
const MOLECULES = [
  {
    name: '물', formula: 'H₂O', info: '산소 1개에 수소 2개가 붙어 있어요. 살짝 꺾인 모양이에요',
    atoms: [['O', 0, 0.12, 0], ['H', 0.76, -0.47, 0], ['H', -0.76, -0.47, 0]],
    bonds: [[0, 1, 1], [0, 2, 1]], scale: 1.7,
  },
  {
    name: '이산화탄소', formula: 'CO₂', info: '탄소 1개 양쪽에 산소가 하나씩! 우리가 내쉬는 숨에 들어 있어요',
    atoms: [['C', 0, 0, 0], ['O', 1.16, 0, 0], ['O', -1.16, 0, 0]],
    bonds: [[0, 1, 2], [0, 2, 2]], scale: 1.35,
  },
  {
    name: '산소', formula: 'O₂', info: '산소 원자 2개가 짝꿍이에요. 우리가 들이마시는 공기예요',
    atoms: [['O', 0.6, 0, 0], ['O', -0.6, 0, 0]], bonds: [[0, 1, 2]], scale: 1.7,
  },
  {
    name: '질소', formula: 'N₂', info: '공기의 대부분은 질소예요. 세 겹으로 단단히 붙어 있어요',
    atoms: [['N', 0.55, 0, 0], ['N', -0.55, 0, 0]], bonds: [[0, 1, 3]], scale: 1.7,
  },
  {
    name: '메탄', formula: 'CH₄', info: '탄소 1개에 수소 4개. 가스레인지 불을 켜는 가스예요',
    atoms: [['C', 0, 0, 0], ['H', 0.63, 0.63, 0.63], ['H', 0.63, -0.63, -0.63], ['H', -0.63, 0.63, -0.63], ['H', -0.63, -0.63, 0.63]],
    bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]], scale: 1.5,
  },
  {
    name: '암모니아', formula: 'NH₃', info: '질소 1개에 수소 3개. 삼각뿔 모양이에요',
    atoms: [['N', 0, 0.25, 0], ['H', 0.94, -0.13, 0], ['H', -0.47, -0.13, 0.81], ['H', -0.47, -0.13, -0.81]],
    bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]], scale: 1.55,
  },
  {
    name: '에탄올', formula: 'C₂H₅OH', info: '손 소독제에 들어 있는 알코올이에요',
    atoms: [
      ['C', -1.2, -0.25, 0], ['C', 0, 0.55, 0], ['O', 1.2, -0.2, 0], ['H', 1.95, 0.35, 0],
      ['H', -2.1, 0.35, 0], ['H', -1.25, -0.9, 0.88], ['H', -1.25, -0.9, -0.88], ['H', 0.05, 1.2, 0.88], ['H', 0.05, 1.2, -0.88],
    ],
    bonds: [[0, 1, 1], [1, 2, 1], [2, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1], [1, 7, 1], [1, 8, 1]], scale: 0.95,
  },
  {
    name: '벤젠', formula: 'C₆H₆', info: '탄소 6개가 손을 잡고 육각형 고리를 만들어요',
    atoms: [...hex(1.39, (x, y) => ['C', x, y, 0]), ...hex(2.48, (x, y) => ['H', x, y, 0])],
    bonds: [...Array.from({ length: 6 }, (_, k) => [k, (k + 1) % 6, k % 2 ? 1 : 2]), ...Array.from({ length: 6 }, (_, k) => [k, k + 6, 1])],
    scale: 0.75,
  },
  {
    name: '소금', formula: 'NaCl', info: '나트륨과 염소가 번갈아 차곡차곡 쌓인 결정이에요',
    atoms: (() => {
      const a = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        a.push([(i + j + k) % 2 === 0 ? 'Na' : 'Cl', i, j, k]);
      }
      return a;
    })(),
    bonds: [], scale: 1.05,
  },
];

// variant: 'toy'(장난감) 또는 'mol'(분자). 놀이마다 자기 3D 화면(canvas)을 따로 쓴다.
export function createToyMode(variant = 'toy') {
  const isMol = variant === 'mol';
  const canvasOf = (app) => (isMol ? app.els.mol : app.els.three);
  let THREE = null;
  let renderer, scene, camera, root, holo;
  let toys = [];
  let cur = 0;
  // 꺼내 볼 물건 묶음: 장난감 / 분자
  const sets = { toy: [], mol: [] };
  const index = { toy: 0, mol: 0 };
  const kind = variant;
  let nextBtn = null;
  let listBtns = []; // 분자 놀이: 화면 왼쪽의 분자 목록
  const labelTex = new Map();
  let ready = false, loading = false, active = false;
  let explode = 0, explodeTarget = 0;
  let explodeBtn = null;
  let AX, AY, AZ, qTmp, posTarget;
  const st = { scale: 1, targetScale: 1, vx: 0.35, vy: 0, grab: null, two: null, lastAng: 0 };
  // 로켓 발사: 두 주먹을 꽉 쥐면 로켓이 바라보는 쪽으로 날아간다
  let flight = null; // { dir, v, t }
  let gripT = 0;
  let puffs = []; // 로켓이 남기는 연기 (화면 좌표)
  let vTmp = null;

  function launch(app) {
    flight = { dir: new THREE.Vector3(0, 1, 0).applyQuaternion(root.quaternion).normalize(), v: 1.5, t: 0 };
    gripT = 0;
    st.grab = st.two = null;
    st.vx = st.vy = 0;
    app.sfx.rocket();
    app.sfx.whoosh();
    app.cheer('🚀 발사!');
  }

  function toScreen(app, v) {
    vTmp.copy(v).project(camera);
    return { x: (vTmp.x + 1) / 2 * app.W, y: (1 - vTmp.y) / 2 * app.H, ok: vTmp.z < 1 };
  }

  // ── 장난감 부품 ──────────────────────────────────────
  function part(group, geo, color, pos, opt = {}) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color, roughness: 0.4, metalness: 0.15, emissive: color, emissiveIntensity: opt.glow ?? 0.2,
    }));
    m.position.set(...pos);
    if (opt.rot) m.rotation.set(...opt.rot);
    if (opt.scale) m.scale.set(...opt.scale);
    m.userData.home = m.position.clone();
    // 분해할 때 날아갈 방향: 가운데에서 바깥쪽으로
    m.userData.out = opt.out
      ? new THREE.Vector3(...opt.out)
      : m.position.clone().multiplyScalar(0.8).add(m.position.clone().normalize().multiplyScalar(0.45));
    if (opt.edges !== false) {
      m.add(new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 25),
        new THREE.LineBasicMaterial({ color: 0xa8f6ff, transparent: true, opacity: 0.6 }),
      ));
    }
    group.add(m);
    return m;
  }

  function buildRocket() {
    const g = new THREE.Group();
    part(g, new THREE.CylinderGeometry(0.6, 0.6, 1.6, 24), 0xf4f6ff, [0, 0, 0]);
    part(g, new THREE.ConeGeometry(0.6, 0.95, 24), 0xff5470, [0, 1.27, 0]);
    part(g, new THREE.SphereGeometry(0.24, 20, 14), 0x3ec5ff, [0, 0.3, 0.52], { glow: 0.5, out: [0, 0.2, 1.1] });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      part(g, new THREE.BoxGeometry(0.12, 0.75, 0.6), 0xff9f1c,
        [Math.sin(a) * 0.82, -0.7, Math.cos(a) * 0.82], { rot: [0, a, 0] });
    }
    part(g, new THREE.CylinderGeometry(0.34, 0.5, 0.34, 20), 0x8b93b8, [0, -0.97, 0]);
    const flame = part(g, new THREE.ConeGeometry(0.34, 0.9, 16), 0xffc93c, [0, -1.6, 0],
      { rot: [Math.PI, 0, 0], glow: 1, edges: false });
    // boost: 날아가는 동안에는 불꽃이 길어진다
    g.userData.tick = (t, boost = 0) => {
      flame.scale.y = (1 + Math.sin(t * 28) * 0.18) * (1 + boost * 2.2);
      flame.scale.x = flame.scale.z = (1 + Math.sin(t * 19) * 0.08) * (1 + boost * 0.35);
      flame.position.y = flame.userData.home.y - boost * 0.5;
    };
    g.userData.rocket = true;
    g.userData.name = '로켓';
    return g;
  }

  function buildRobot() {
    const g = new THREE.Group();
    part(g, new THREE.BoxGeometry(1.2, 1.1, 0.8), 0xffe14d, [0, -0.05, 0]);
    part(g, new THREE.BoxGeometry(1.0, 0.8, 0.8), 0x2de2c5, [0, 1.0, 0]);
    for (const sx of [-1, 1]) {
      part(g, new THREE.SphereGeometry(0.14, 16, 12), 0xffffff, [sx * 0.25, 1.08, 0.42], { glow: 0.8, out: [sx * 0.3, 1.0, 1.2] });
      part(g, new THREE.BoxGeometry(0.26, 0.9, 0.26), 0x2de2c5, [sx * 0.82, 0, 0]);
      part(g, new THREE.BoxGeometry(0.36, 0.7, 0.36), 0x3ec5ff, [sx * 0.3, -0.98, 0]);
    }
    part(g, new THREE.BoxGeometry(0.42, 0.09, 0.06), 0x1b1d3a, [0, 0.78, 0.42], { glow: 0, out: [0, 0.6, 1.2] });
    part(g, new THREE.CylinderGeometry(0.18, 0.18, 0.08, 20), 0xff5470, [0, 0.08, 0.42], { rot: [Math.PI / 2, 0, 0], glow: 0.6, out: [0, 0, 1.2] });
    part(g, new THREE.CylinderGeometry(0.035, 0.035, 0.4, 8), 0x8b93b8, [0, 1.6, 0]);
    const tip = part(g, new THREE.SphereGeometry(0.11, 14, 10), 0xff5470, [0, 1.88, 0], { glow: 0.9 });
    g.userData.tick = (t) => { tip.material.emissiveIntensity = 0.5 + (Math.sin(t * 5) + 1) * 0.5; };
    g.userData.name = '로봇';
    return g;
  }

  function buildPlanet() {
    const g = new THREE.Group();
    part(g, new THREE.SphereGeometry(0.95, 32, 22), 0xc77dff, [0, 0, 0]);
    part(g, new THREE.TorusGeometry(1.55, 0.13, 10, 56), 0xffe14d, [0, 0, 0],
      { rot: [Math.PI / 2.35, 0, 0.25], scale: [1, 1, 0.35], out: [0, 1.5, 0] });
    part(g, new THREE.SphereGeometry(0.22, 16, 12), 0x3ec5ff, [1.95, 0.55, 0.2]);
    part(g, new THREE.SphereGeometry(0.16, 16, 12), 0xff7ad9, [-1.7, -0.75, 0.8]);
    part(g, new THREE.SphereGeometry(0.12, 16, 12), 0x5ee27a, [-0.9, 1.35, -0.6]);
    g.userData.name = '행성';
    return g;
  }

  function buildCar() {
    const g = new THREE.Group();
    part(g, new THREE.BoxGeometry(2.3, 0.5, 1.0), 0xff5470, [0, -0.1, 0], { out: [0, -0.5, 0] });
    part(g, new THREE.BoxGeometry(1.15, 0.5, 0.9), 0x3ec5ff, [-0.1, 0.42, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      part(g, new THREE.CylinderGeometry(0.33, 0.33, 0.22, 20), 0x2a2d52, [sx * 0.72, -0.42, sz * 0.58],
        { rot: [Math.PI / 2, 0, 0], glow: 0.05, out: [sx * 0.5, -0.3, sz * 1.0] });
    }
    for (const sz of [-1, 1]) {
      part(g, new THREE.SphereGeometry(0.11, 14, 10), 0xffe14d, [1.15, -0.05, sz * 0.3], { glow: 1, out: [1.0, 0, sz * 0.2] });
    }
    g.userData.name = '자동차';
    return g;
  }

  // 원자 위에 띄우는 원소 기호 딱지
  function label(symbol) {
    let tex = labelTex.get(symbol);
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.font = `bold ${symbol.length > 1 ? 64 : 80}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 10;
      g.strokeStyle = 'rgba(13, 16, 48, 0.9)';
      g.strokeText(symbol, 64, 68);
      g.fillStyle = '#fff';
      g.fillText(symbol, 64, 68);
      tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      labelTex.set(symbol, tex);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.renderOrder = 10;
    return sp;
  }

  function buildMolecule(def) {
    const g = new THREE.Group();
    const k = def.scale;
    const pos = def.atoms.map(([, x, y, z]) => new THREE.Vector3(x * k, y * k, z * k));
    const up = new THREE.Vector3(0, 1, 0);
    // 결합 막대 (이중·삼중 결합은 막대를 나란히 여러 개)
    for (const [i, j, order] of def.bonds) {
      const a = pos[i], b = pos[j];
      const dir = b.clone().sub(a);
      const len = dir.length();
      dir.normalize();
      let side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1));
      if (side.lengthSq() < 0.01) side = new THREE.Vector3().crossVectors(dir, up);
      side.normalize();
      const mid = a.clone().add(b).multiplyScalar(0.5);
      for (let n = 0; n < order; n++) {
        const off = side.clone().multiplyScalar((n - (order - 1) / 2) * 0.2);
        const m = part(g, new THREE.CylinderGeometry(0.07, 0.07, len, 10), 0xc4cbea,
          [mid.x + off.x, mid.y + off.y, mid.z + off.z], { edges: false, glow: 0.35, out: [0, 0, 0] });
        m.quaternion.setFromUnitVectors(up, dir);
      }
    }
    def.atoms.forEach(([el], i) => {
      const e = ELEMENTS[el];
      const p = pos[i];
      const m = part(g, new THREE.SphereGeometry(e.r * Math.min(1.25, Math.max(0.8, k / 1.2)), 28, 20), e.color,
        [p.x, p.y, p.z], { edges: false, glow: 0.25, out: [p.x * 0.9, p.y * 0.9, p.z * 0.9] });
      const sp = label(el);
      sp.scale.setScalar(m.geometry.parameters.radius * 1.5);
      m.add(sp);
    });
    g.userData.name = `${def.name} ${def.formula}`;
    g.userData.info = def.info;
    return g;
  }

  // 장난감 아래에서 도는 홀로그램 받침
  function buildHolo() {
    const g = new THREE.Group();
    const lm = (op) => new THREE.LineBasicMaterial({
      color: 0x66e8ff, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const circle = (r, op) => {
      const pts = [];
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
      }
      return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lm(op));
    };
    g.add(circle(2.1, 0.95), circle(1.9, 0.4), circle(1.2, 0.55), circle(0.5, 0.4));
    const ticks = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const r2 = i % 4 === 0 ? 2.42 : 2.24;
      ticks.push(new THREE.Vector3(Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1), new THREE.Vector3(Math.cos(a) * r2, 0, Math.sin(a) * r2));
    }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), lm(0.75)));
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(2.1, 64),
      new THREE.MeshBasicMaterial({ color: 0x1fb6ff, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    g.add(disc);
    return g;
  }

  async function init(app) {
    loading = true;
    try {
      THREE = await import(THREE_URL);
      renderer = new THREE.WebGLRenderer({ canvas: canvasOf(app), alpha: true, antialias: !IS_MOBILE, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2));
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
      camera.position.set(0, 1.2, 9.6);
      camera.lookAt(0, -0.45, 0);
      scene.add(new THREE.AmbientLight(0xffffff, 1.1));
      const sun = new THREE.DirectionalLight(0xffffff, 1.8);
      sun.position.set(3, 5, 6);
      scene.add(sun);
      const under = new THREE.PointLight(0x66e8ff, 30, 12);
      under.position.set(0, -2.5, 2);
      scene.add(under);

      AX = new THREE.Vector3(1, 0, 0);
      AY = new THREE.Vector3(0, 1, 0);
      AZ = new THREE.Vector3(0, 0, 1);
      qTmp = new THREE.Quaternion();
      posTarget = new THREE.Vector3();
      vTmp = new THREE.Vector3();

      root = new THREE.Group();
      scene.add(root);
      holo = buildHolo();
      scene.add(holo);
      if (isMol) sets.mol = MOLECULES.map(buildMolecule);
      else sets.toy = [buildRocket(), buildRobot(), buildPlanet(), buildCar()];
      for (const g of [...sets.toy, ...sets.mol]) { g.visible = false; root.add(g); }
      toys = sets[kind];
      cur = index[kind];
      toys[cur].visible = true;
      ready = true;
      resize(app);
      resetPose();
      if (active) announce(app);
    } catch (err) {
      console.error(err);
      if (active) app.setHint('3D 모형을 불러오지 못했어요. 인터넷 연결을 확인해 주세요', 0);
    }
    loading = false;
  }

  function resize(app) {
    if (!ready) return;
    renderer.setSize(app.W, app.H, false);
    camera.aspect = app.W / app.H;
    camera.updateProjectionMatrix();
  }

  function spin(dx, dy) {
    qTmp.setFromAxisAngle(AY, dx);
    root.quaternion.premultiply(qTmp);
    qTmp.setFromAxisAngle(AX, dy);
    root.quaternion.premultiply(qTmp);
  }

  function resetPose() {
    if (!ready) return;
    root.quaternion.identity();
    spin(-0.5, 0.12);
    posTarget.set(0, 0, 0);
    st.targetScale = 1;
    st.vx = 0.35; st.vy = 0;
    st.grab = st.two = null;
    flight = null;
    setExplode(false);
  }

  function setExplode(on) {
    explodeTarget = on ? 1 : 0;
    if (explodeBtn) {
      explodeBtn.querySelector('.emo').textContent = on ? '🧩' : '💥';
      explodeBtn.querySelector('.lbl').textContent = on ? '조립하기' : '분해하기';
    }
  }

  // 분자는 이름과 설명을, 장난감은 놀이 방법을 알려 준다
  function announce(app) {
    const { name, info } = toys[cur].userData;
    if (info) app.setHint(`⚗️ ${name} — ${info}`, 9);
    else app.setHint(app.demo ? mode.demoHint : mode.hint, 7);
  }

  function markList() {
    listBtns.forEach((b, i) => b.classList.toggle('active', i === index[kind]));
  }

  // 지금 것을 넣고 i번째 것을 꺼낸다
  function showAt(app, i) {
    if (!ready) { index[kind] = i; markList(); return; } // 아직 불러오는 중이면 골라 둔 것부터 보여 준다
    toys[cur].visible = false;
    cur = index[kind] = i % toys.length;
    markList();
    toys[cur].visible = true;
    st.scale = 0.15; // 뿅 하고 커지며 등장
    setExplode(false);
    explode = 0;
    app.sfx.sparkle();
    const { name, info } = toys[cur].userData;
    flight = null;
    if (toys[cur].userData.rocket) app.setHint(app.demo ? '로켓 등장! F를 누르고 있으면 두 주먹 → 발사 🚀' : '로켓 등장! 두 주먹을 꽉 쥐면 바라보는 쪽으로 날아가요 🚀', 5);
    else app.setHint(info ? `⚗️ ${name} — ${info}` : `${name} 등장!`, info ? 9 : 2.5);
  }

  function nextToy(app) { showAt(app, cur + 1); }

  const mode = {
    id: isMol ? 'mol' : 'toy',
    emoji: isMol ? '⚗️' : '🚀',
    name: isMol ? '분자' : '3D 장난감',
    fingers: [0, 1],
    hint: '🤏 한 손으로 집어서 돌리고, 두 손으로 집어서 쭉 늘려 보세요!',
    demoHint: '마우스로 끌면 돌아가요. Shift를 누른 채 끌면 두 손으로 늘려요',

    enter(app) {
      active = true;
      canvasOf(app).hidden = false;
      // 분자는 왼쪽 목록에서 바로 고르고, 장난감은 "다음" 버튼으로 넘긴다
      listBtns = isMol
        ? app.setSide(MOLECULES.map((m, i) => ({
          label: `<b>${m.formula}</b>${m.name}`, cls: 'item', time: 0.8, title: `${m.name} ${m.formula}`,
          onClick: () => showAt(app, i),
        })))
        : [];
      markList();
      const btns = app.setTools([
        ...(isMol ? [] : [{ emoji: '➡️', label: '다음 장난감', onClick: () => nextToy(app) }]),
        { emoji: '💥', label: '분해하기', onClick: () => { setExplode(explodeTarget === 0); app.sfx.swoosh(); } },
        { emoji: '🔄', label: '처음으로', time: 1.1, onClick: resetPose },
      ]);
      nextBtn = isMol ? null : btns[0];
      explodeBtn = btns[isMol ? 0 : 1];
      // 분자는 다시 들어올 때도 어떤 분자인지 알려 준다 (놀이 안내 글보다 나중에 뜨도록 한 박자 늦춘다)
      if (ready && isMol) setTimeout(() => { if (active) announce(app); }, 0);
      setExplode(explodeTarget === 1);
      if (!ready && !loading) {
        init(app);
        setTimeout(() => { if (active && !ready) app.setHint(isMol ? '분자 모형을 꺼내는 중…' : '3D 장난감을 꺼내는 중…', 0); }, 0);
      }
    },

    exit(app) {
      active = false;
      canvasOf(app).hidden = true;
      explodeBtn = nextBtn = null;
      listBtns = [];
      st.grab = st.two = null;
      flight = null; gripT = 0; puffs = [];
      if (ready) root.position.copy(posTarget);
    },

    resize,

    update(app, hands, dt) {
      if (!ready) return;
      const fx = app.fx, t = app.t;
      const visH = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.length();
      const wpp = visH / app.H; // 화면 1픽셀이 3D 공간에서 얼마인지
      const pin = flight ? [] : hands.filter((h) => h.pinch && !h.stale);

      // ── 로켓 발사 ──
      const toyNow = toys[cur];
      if (toyNow.userData.rocket && !flight && explodeTarget === 0) {
        const grips = hands.filter((h) => h.grip && !h.stale);
        gripT = grips.length >= 2 ? gripT + dt : 0;
        if (gripT > 0) {
          // 주먹에 힘이 모이는 표시
          fx.save();
          fx.strokeStyle = '#ffc93c';
          fx.shadowColor = '#ff7a1a';
          fx.shadowBlur = 18;
          fx.lineWidth = 6;
          for (const h of grips) {
            fx.beginPath();
            fx.arc(h.palm.x, h.palm.y, h.size * (1.3 - Math.min(1, gripT / 0.4) * 0.5), 0, 7);
            fx.stroke();
          }
          fx.restore();
        }
        if (gripT > 0.4) launch(app);
      } else if (!flight) gripT = 0;

      if (flight) {
        flight.t += dt;
        flight.v += 24 * dt;
        root.position.addScaledVector(flight.dir, flight.v * dt);
        // 꼬리에서 연기가 나온다
        const tail = toScreen(app, vTmp.copy(root.position).addScaledVector(flight.dir, -1.7 * st.scale));
        if (tail.ok) {
          for (let i = 0; i < 2; i++) {
            puffs.push({
              x: tail.x + (Math.random() - 0.5) * 16, y: tail.y + (Math.random() - 0.5) * 16,
              vx: (Math.random() - 0.5) * 60, vy: (Math.random() - 0.5) * 60,
              r: 10 + Math.random() * 14, life: 0.9, hot: Math.random() < 0.4,
            });
          }
        }
        if (flight.t > 2.3) {
          // 멀리 날아간 뒤 새 로켓이 뿅 하고 돌아온다
          flight = null;
          root.position.copy(posTarget);
          st.scale = 0.15;
          app.sfx.sparkle();
          app.setHint('로켓이 돌아왔어요! 방향을 돌리고 다시 발사해 보세요 🚀', 4);
        }
      }
      if (puffs.length) {
        fx.save();
        for (const q of puffs) {
          q.life -= dt;
          q.x += q.vx * dt; q.y += q.vy * dt;
          q.r += 40 * dt;
          fx.globalAlpha = Math.max(0, q.life) * 0.55;
          fx.fillStyle = q.hot ? '#ffb347' : '#e9ecf5';
          fx.beginPath(); fx.arc(q.x, q.y, q.r, 0, 7); fx.fill();
        }
        fx.restore();
        puffs = puffs.filter((q) => q.life > 0);
      }

      // 여럿이 동시에 집고 있으면, 먼저 잡고 있던 두 손을 계속 따른다
      let pair = null;
      if (pin.length >= 2) {
        const held = st.two && [pin.find((h) => h.slot === st.two.a), pin.find((h) => h.slot === st.two.b)];
        pair = held && held[0] && held[1] ? held : [pin[0], pin[1]];
      }

      if (pair) {
        // 두 손: 벌리면 커지고, 비틀면 기울고, 같이 움직이면 따라온다
        const a = pair[0].pinchPos, b = pair[1].pinchPos;
        const d = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y));
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        if (!st.two || st.two.a !== pair[0].slot || st.two.b !== pair[1].slot) {
          st.two = { a: pair[0].slot, b: pair[1].slot, d, scale: st.targetScale, mx, my, pos: posTarget.clone() };
        } else {
          st.targetScale = clamp((st.two.scale * d) / st.two.d, 0.35, 3.2);
          let da = ang - st.lastAng;
          if (da > Math.PI) da -= Math.PI * 2;
          if (da < -Math.PI) da += Math.PI * 2;
          qTmp.setFromAxisAngle(AZ, -da);
          root.quaternion.premultiply(qTmp);
          posTarget.set(st.two.pos.x + (mx - st.two.mx) * wpp, st.two.pos.y - (my - st.two.my) * wpp, 0);
        }
        st.lastAng = ang;
        st.grab = null;
        st.vx = st.vy = 0;

        fx.save();
        fx.strokeStyle = C.accent;
        fx.shadowColor = C.accent;
        fx.shadowBlur = 16;
        fx.lineWidth = 4;
        fx.setLineDash([14, 10]);
        fx.beginPath(); fx.moveTo(a.x, a.y); fx.lineTo(b.x, b.y); fx.stroke();
        fx.setLineDash([]);
        fx.shadowBlur = 0;
        label(fx, `× ${st.targetScale.toFixed(1)}`, mx, my - 22, { size: 26, weight: 900 });
        fx.restore();
      } else if (pin.length === 1) {
        // 한 손: 집고 움직인 만큼 돌린다
        st.two = null;
        const h = (st.grab && pin.find((x) => x.slot === st.grab.slot)) || pin[0], p = h.pinchPos;
        if (st.grab && st.grab.slot === h.slot) {
          const k = (Math.PI * 2 * 0.9) / app.H;
          const dx = (p.x - st.grab.x) * k, dy = (p.y - st.grab.y) * k;
          spin(dx, dy);
          const m = 1 - Math.exp(-18 * dt);
          st.vx += (dx / dt - st.vx) * m;
          st.vy += (dy / dt - st.vy) * m;
        } else { st.vx = st.vy = 0; }
        st.grab = { slot: h.slot, x: p.x, y: p.y };

        fx.save();
        fx.strokeStyle = C.accent;
        fx.shadowColor = C.accent;
        fx.shadowBlur = 16;
        fx.lineWidth = 4;
        fx.beginPath(); fx.arc(p.x, p.y, 26 + Math.sin(t * 8) * 3, 0, 7); fx.stroke();
        fx.restore();
      } else if (flight || gripT > 0) {
        // 날아가는 동안과 주먹을 쥐는 동안에는 방향을 그대로 둔다
        st.two = null;
        st.grab = null;
      } else {
        // 놓으면 돌던 힘으로 조금 더 돌다가, 천천히 혼자 돈다
        st.two = null;
        st.grab = null;
        spin(st.vx * dt, st.vy * dt);
        st.vx += (0.35 - st.vx) * (1 - Math.exp(-1.6 * dt));
        st.vy *= Math.exp(-2.6 * dt);
      }

      const ease = 1 - Math.exp(-14 * dt);
      st.scale += (st.targetScale - st.scale) * ease;
      root.scale.setScalar(st.scale);
      if (!flight) root.position.lerp(posTarget, ease);

      explode += (explodeTarget - explode) * (1 - Math.exp(-6 * dt));
      const toy = toys[cur];
      for (const m of toy.children) {
        const { home, out } = m.userData;
        m.position.set(home.x + out.x * explode, home.y + out.y * explode, home.z + out.z * explode);
      }
      toy.userData.tick?.(t, flight ? 1 : Math.min(1, gripT / 0.4) * 0.4);

      // 받침 빛은 로켓이 날아가도 제자리에 남는다
      const hp = flight ? posTarget : root.position;
      holo.position.set(hp.x, hp.y - 2.15 * st.scale, hp.z);
      holo.scale.setScalar(st.scale);
      holo.rotation.y += dt * 0.6;

      renderer.render(scene, camera);
    },
  };
  return mode;
}
