// ⚡ 리듬 베기 — 3D 길 저 멀리서 계이름 보석이 박자에 맞춰 날아온다.
// 앞 동그라미에 닿는 순간 검지를 휙! 그어 베면 그 음이 울리고, 잘 벨수록 노래가 이어진다.
// 폭탄은 베면 콤보가 끊긴다. 노래는 모두 옛 동요(저작권이 끝난 곡)만 쓴다.

import { C, label, snap } from '../ui.js';
import { MAX_HANDS, IS_MOBILE } from '../hands.js';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const PITCH = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71, c: 72, d: 74, e: 76 };
const tune = (s) => s.trim().split(/\s+/).map((tok) => [PITCH[tok[0]], Number(tok.slice(1) || 1)]);
const SONGS = [
  { name: '반짝반짝 작은 별', bpm: 92, notes: tune('C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2') },
  { name: '비행기', bpm: 98, notes: tune('E D C D E E E2 D D D2 E E E2 E D C D E E E2 D D E D C4') },
  { name: '나비야', bpm: 98, notes: tune('G E E2 F D D2 C D E F G G G2 G E E2 F D D2 C E G G E E E2 D D D D D E F2 E E E E E F G2 G E E2 F D D2 C E G G C4') },
  { name: '환희의 송가', bpm: 94, notes: tune('E E F G G F E D C C D E E D D2 E E F G G F E D C C D E D C C2') },
  { name: '생일 축하', bpm: 86, notes: tune('G G A2 G2 c2 B4 G G A2 G2 d2 c4 G G e2 c2 B2 A4 F F e2 c2 d2 c4') },
];
// 계이름 색 (도 빨강 → 시 보라)
const SOLFA = {
  0: ['도', '#FF3B30'], 2: ['레', '#FF9500'], 4: ['미', '#FFD60A'], 5: ['파', '#34C759'],
  7: ['솔', '#32ADE6'], 9: ['라', '#3D6BFF'], 11: ['시', '#AF52DE'],
};
const BASS_LOOP = [36, 36, 43, 41]; // 마디마다 낮은 음
const PERFECT = 0.14;
const GOOD = 0.34;
const FAR_Z = -38;
const HIT_Z = 1.2;
const CAM_Z = 6;
const BOMB_PENALTY = 50;
const LIFT = 0.09; // 카메라와 손 인식이 늦는 만큼 판정을 앞당긴다(초)
const freq = (m) => 440 * 2 ** ((m - 69) / 12);
// 음 높이 순서로 이어지는 길: 왼쪽 아래 → 오른쪽 아래 → 오른쪽 위 → 왼쪽 위 (이웃 음은 이웃 칸)
const SNAKE = [3, 4, 5, 2, 1, 0];

export function createSlashMode() {
  let THREE = null, renderer = null, scene = null, camera = null;
  let ready = false, loading = false, active = false;
  let gemGeo = null, bombGeo = null, shardGeo = null, floorLines = null, crossLines = null;
  const gemMats = new Map();
  let bombMat = null;
  let pool = []; // 재사용할 보석 조각(작은 사면체)
  let gems = []; // { mesh, kind: 'gem'|'bomb', t, lane, m, judged, jt, spin }
  let song = 0, slow = false;
  let clock = -1, t0 = 0, lastT = 0, finished = false;
  let chart = [];
  let nextNote = 0, nextDrum = 0;
  let score = 0, combo = 0, best = 0;
  let counts = { perfect: 0, good: 0, miss: 0 };
  let beat = 0.5, endT = 0;
  let lanes = [], gemR = 60, worldR = 0.5, floorY = -2.2;
  let listBtns = [], startBtn = null, speedBtn = null;
  let shards = [], rings = [], pops = [], shake = 0;
  const blades = Array.from({ length: MAX_HANDS }, () => ({ pts: [], last: null }));

  const canvas = (app) => app.els.slash;

  // ── 3D 준비 ─────────────────────────────────────────
  async function init(app) {
    loading = true;
    try {
      THREE = await import(THREE_URL);
      renderer = new THREE.WebGLRenderer({ canvas: canvas(app), alpha: true, antialias: !IS_MOBILE, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_MOBILE ? 1.5 : 2));
      renderer.setClearAlpha(0);
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
      camera.position.set(0, 1.2, CAM_Z);
      camera.lookAt(0, 0.2, -12);
      scene.add(new THREE.AmbientLight(0xffffff, 0.75));
      const key = new THREE.DirectionalLight(0xffffff, 1.6);
      key.position.set(2, 5, 8);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xd7ff3a, 0.6);
      rim.position.set(-4, 2, -6);
      scene.add(rim);

      gemGeo = new THREE.IcosahedronGeometry(1, 0);
      bombGeo = new THREE.SphereGeometry(1, 18, 14);
      shardGeo = new THREE.TetrahedronGeometry(1, 0);
      bombMat = new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: 0.35, metalness: 0.4, emissive: 0x2a0d08, emissiveIntensity: 0.8 });

      // 바닥 선: 멀어질수록 투명해지는 길 (세로줄은 고정, 가로줄은 흘러온다)
      floorLines = new THREE.Group();
      crossLines = new THREE.Group();
      scene.add(floorLines, crossLines);

      for (let i = 0; i < 90; i++) {
        const mesh = new THREE.Mesh(shardGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, transparent: true }));
        mesh.visible = false;
        scene.add(mesh);
        pool.push({ mesh, v: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, max: 1 });
      }
      ready = true;
      resize(app);
      build(app);
      if (active) app.setHint(''); // 준비가 끝나면 기본 안내로
    } catch (err) {
      console.error(err);
      if (active) app.setHint('3D 화면을 불러오지 못했어요. 인터넷 연결을 확인해 주세요', 0);
    }
    loading = false;
  }

  function gemMat(m) {
    const key = m % 12;
    if (!gemMats.has(key)) {
      const c = new THREE.Color(SOLFA[key]?.[1] || '#ffffff');
      gemMats.set(key, new THREE.MeshStandardMaterial({
        color: c, emissive: c, emissiveIntensity: 0.45, roughness: 0.22, metalness: 0.15, flatShading: true,
      }));
    }
    return gemMats.get(key);
  }

  // 화면 한 점에 있는 길 위의 자리(거리 HIT_Z 평면) 구하기
  function unproject(app, sx, sy, z) {
    const v = new THREE.Vector3((sx / app.W) * 2 - 1, -(sy / app.H) * 2 + 1, 0.5).unproject(camera);
    const dir = v.sub(camera.position).normalize();
    const k = (z - camera.position.z) / dir.z;
    return camera.position.clone().add(dir.multiplyScalar(k));
  }

  function resize(app) {
    if (!ready) return;
    renderer.setSize(app.W, app.H, false);
    camera.aspect = app.W / app.H;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    layout(app);
  }

  // 목표 동그라미(가로 3 × 세로 2) 자리와 보석 크기. 버튼에 가리지 않는 곳에 놓는다.
  function layout(app) {
    const s = app.safe, base = Math.min(app.W, app.H), pad = base * 0.06;
    const left = s.left + pad, right = app.W - Math.max(s.right, pad) - pad * 0.4;
    const top = s.top + pad * 1.1, bottom = app.H - s.bottom - pad * 0.6;
    const cw = (right - left) / 3;
    let ch = (bottom - top) / 2;
    // 세로로 긴 화면에서는 위아래 줄 사이를 너무 벌리지 않는다 (가운데에 모은다)
    const maxCh = cw * 1.45;
    let yTop = top;
    if (ch > maxCh) { yTop = top + (bottom - top - maxCh * 2) * 0.42; ch = maxCh; }
    gemR = Math.min(cw * 0.27, ch * 0.27, base * 0.085);
    const f = app.H / 2 / Math.tan((camera.fov * Math.PI) / 360);
    worldR = (gemR * (CAM_Z - HIT_Z)) / f;
    lanes = [];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const sx = left + (c + 0.5) * cw, sy = yTop + (r + 0.5) * ch;
        const w = unproject(app, sx, sy, HIT_Z);
        lanes.push({ sx, sy, x: w.x, y: w.y, c, r });
      }
    }
    floorY = Math.min(...lanes.map((l) => l.y)) - worldR * 1.6;
    rebuildFloor();
  }

  function rebuildFloor() {
    for (const g of [floorLines, crossLines]) {
      g.children.forEach((l) => { l.geometry.dispose(); });
      g.clear();
    }
    const col = new THREE.Color(C.accent);
    const mk = (pts, alphas) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const cols = [];
      for (const a of alphas) cols.push(col.r, col.g, col.b, a);
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 4));
      const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
      return new THREE.LineSegments(g, m);
    };
    for (let i = -4; i <= 4; i++) {
      const x = i * 1.3;
      floorLines.add(mk([x, floorY, 5.5, x, floorY, -38], [0.42, 0.04]));
    }
    for (let k = 0; k < 18; k++) {
      const z = 5.5 - k * 2.4;
      crossLines.add(mk([-5.2, floorY, z, 5.2, floorY, z], [0.4 * Math.max(0, 1 - k / 18), 0.4 * Math.max(0, 1 - k / 18)]));
    }
  }

  // ── 악보 만들기 ─────────────────────────────────────
  function build(app) {
    const S = SONGS[song];
    beat = 60 / (S.bpm * (slow ? 0.8 : 1));
    const lead = Math.max(2.6, beat * 4 + 0.3);
    const ms = S.notes.map((n) => n[0]);
    const lo = Math.min(...ms), hi = Math.max(...ms);
    let t = lead, prev = -1;
    chart = [];
    S.notes.forEach(([m, b], i) => {
      const p = hi === lo ? 0.5 : (m - lo) / (hi - lo);
      let k = Math.min(5, Math.floor(p * 6));
      if (SNAKE[k] === prev && b < 1.5) k = Math.max(0, Math.min(5, k + (i % 2 ? 1 : -1))); // 같은 칸이 이어지면 이웃 칸으로
      const lane = SNAKE[k];
      prev = lane;
      chart.push({ kind: 'gem', m, t, lane });
      // 긴 음 뒤에는 가끔 폭탄: 빈 자리에 놓인다
      if (b >= 2 && Math.random() < 0.45 && i < S.notes.length - 1) {
        chart.push({ kind: 'bomb', t: t + b * beat * 0.5, lane: (lane + 2 + ((Math.random() * 2) | 0)) % 6 });
      }
      t += b * beat;
    });
    chart.sort((a, b) => a.t - b.t);
    endT = t + GOOD + 0.8;
  }

  function dropMesh(g) {
    scene.remove(g.mesh);
    if (g.judged === 'miss' && g.mesh.material !== gemMats.get(g.m % 12)) g.mesh.material.dispose(); // 놓친 보석은 복제한 재질을 쓴다
    for (const ch of g.mesh.children) { ch.geometry.dispose(); ch.material.dispose(); }
  }
  function clearGems() {
    for (const g of gems) dropMesh(g);
    gems = [];
  }

  function start(app) {
    showList(app, false);
    build(app);
    clearGems();
    score = combo = best = 0;
    counts = { perfect: 0, good: 0, miss: 0 };
    nextNote = 0; nextDrum = 0;
    finished = false;
    t0 = app.t;
    lastT = app.t;
    clock = 0;
    shards.forEach((s) => { s.mesh.visible = false; });
    if (startBtn) startBtn.querySelector('.lbl').textContent = '처음부터';
    showScore(app);
    app.setHint(`⚡ ${SONGS[song].name} — 보석이 동그라미에 닿는 순간 검지를 휙! 그어 베어요`, 5);
  }

  function stop(app) {
    clock = -1;
    finished = false;
    if (ready) clearGems();
    if (startBtn) startBtn.querySelector('.lbl').textContent = '시작';
    app.setProgress(null);
    if (!listBtns.length) showList(app, true);
  }

  function choose(app, i) {
    song = i;
    markList();
    stop(app);
    if (ready) build(app);
    app.setHint(`⚡ ${SONGS[i].name}. 시작을 가리키면 노래가 시작돼요`, 5);
  }

  function markList() { listBtns.forEach((b, i) => b.classList.toggle('active', i === song)); }
  function showList(app, on) {
    listBtns = on
      ? app.setSide(SONGS.map((s, i) => ({ label: s.name, cls: 'item', time: 0.8, title: s.name, onClick: () => choose(app, i) })))
      : (app.setSide([]), []);
    markList();
    if (ready) layout(app);
  }

  function showScore(app) { app.setScore(`${score}점${combo >= 5 ? ` · ${combo}콤보` : ''}`); }

  function spawn(app, n) {
    const mesh = new THREE.Mesh(n.kind === 'bomb' ? bombGeo : gemGeo, n.kind === 'bomb' ? bombMat : gemMat(n.m));
    mesh.scale.setScalar(worldR * (n.kind === 'bomb' ? 0.92 : 1));
    scene.add(mesh);
    const g = {
      ...n, mesh, judged: null, jt: 0, spin: 1 + Math.random() * 1.6,
      axis: new THREE.Vector3(Math.random() - 0.5, 1, Math.random() - 0.5).normalize(),
    };
    if (n.kind === 'bomb') {
      const fuse = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5440 }));
      fuse.position.y = 1.1;
      mesh.add(fuse);
    }
    gems.push(g);
  }

  // 보석의 화면 위치와 크기
  function screenOf(app, g) {
    const v = g.mesh.position.clone().project(camera);
    if (v.z > 1) return null;
    const d = camera.position.z - g.mesh.position.z;
    const f = app.H / 2 / Math.tan((camera.fov * Math.PI) / 360);
    return { x: (v.x + 1) / 2 * app.W, y: (1 - v.y) / 2 * app.H, r: Math.max(gemR * 0.6, (worldR * f) / Math.max(0.5, d)) };
  }

  function shatter(g, dirX, dirY) {
    const mat = g.kind === 'bomb' ? bombMat : gemMat(g.m);
    const p = g.mesh.position;
    for (let i = 0; i < 12; i++) {
      const s = pool.find((x) => !x.mesh.visible);
      if (!s) break;
      const side = i % 2 ? 1 : -1;
      s.mesh.material.color.copy(mat.color);
      s.mesh.material.emissive?.copy?.(mat.emissive || mat.color);
      s.mesh.material.emissiveIntensity = 0.4;
      s.mesh.position.set(p.x + (Math.random() - 0.5) * worldR, p.y + (Math.random() - 0.5) * worldR, p.z);
      const sp = 1.4 + Math.random() * 2.6;
      // 벤 방향의 양옆으로 갈라져 날아간다
      const nx = -dirY * side, ny = dirX * side;
      s.v.set(nx * sp + (Math.random() - 0.5) * 1.2, ny * sp + (Math.random() - 0.5) * 1.2 + 0.6, 1.2 + Math.random() * 2);
      s.spin.set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
      s.mesh.scale.setScalar(worldR * (0.18 + Math.random() * 0.22));
      s.mesh.visible = true;
      s.life = s.max = 0.55 + Math.random() * 0.4;
      shards.push(s);
    }
    g.mesh.visible = false;
  }

  function sliced(app, g, d, dirX, dirY) {
    const scr = screenOf(app, g);
    if (g.kind === 'bomb') {
      g.judged = 'bomb'; g.jt = clock;
      combo = 0;
      score = Math.max(0, score - BOMB_PENALTY);
      shatter(g, dirX, dirY);
      shake = 0.3;
      app.sfx.bomb();
      if (scr) pops.push({ x: scr.x, y: scr.y, t: clock, text: `-${BOMB_PENALTY}`, bad: true });
      showScore(app);
      return;
    }
    const perfect = Math.abs(d) <= PERFECT;
    g.judged = perfect ? 'perfect' : 'good'; g.jt = clock;
    counts[g.judged]++;
    combo++;
    best = Math.max(best, combo);
    const mult = 1 + Math.min(4, Math.floor(combo / 10)) * 0.25;
    score += Math.round((perfect ? 100 : 50) * mult);
    shatter(g, dirX, dirY);
    app.sfx.note(freq(g.m), 'pluck', 0.9);
    app.sfx.zap();
    if (scr) {
      rings.push({ x: scr.x, y: scr.y, r: scr.r, t: clock, color: perfect ? C.accent : '#fff' });
      pops.push({ x: scr.x, y: scr.y - scr.r * 1.5, t: clock, text: perfect ? '딱 맞아요!' : '좋아요', good: perfect });
      if (combo % 10 === 0) pops.push({ x: app.W / 2, y: app.H * 0.36, t: clock, text: `${combo} 콤보!`, good: true, big: true });
    }
    showScore(app);
  }

  function finish(app) {
    finished = true;
    clock = -1;
    const total = chart.filter((n) => n.kind === 'gem').length;
    const acc = (counts.perfect + counts.good * 0.6) / Math.max(1, total);
    const stars = acc > 0.85 ? 3 : acc > 0.6 ? 2 : acc > 0.3 ? 1 : 0;
    app.cheer(stars ? `${'⭐'.repeat(stars)} ${score}점` : '다시 해 봐요!');
    if (stars) app.sfx.win();
    app.setProgress(1);
    app.setHint(`딱 맞음 ${counts.perfect} · 좋아요 ${counts.good} · 놓침 ${counts.miss} · 최고 콤보 ${best}. 시작을 가리키면 다시 해요`, 0);
    if (startBtn) startBtn.querySelector('.lbl').textContent = '다시 하기';
    clearGems();
    showList(app, true);
  }

  function drums(app) {
    // 소리 시계에 맞춰 앞으로 0.25초 안의 북을 미리 예약한다
    const ahead = clock + 0.25;
    while (nextDrum * (beat / 2) < endT) {
      const tb = nextDrum * (beat / 2); // 반 박자 단위
      if (tb > ahead) break;
      const at = tb - clock; // 지금부터 몇 초 뒤에 칠지
      const half = nextDrum % 8;
      if (half % 2 === 0) { // 정박
        const b = half / 2;
        if (b % 2 === 0) app.sfx.drum('kick', at, 0.75);
        else app.sfx.drum('clap', at, 0.5);
        app.sfx.drum('hat', at, 0.25);
      } else app.sfx.drum('hat', at, 0.18);
      const bar = Math.floor(nextDrum / 8) % BASS_LOOP.length;
      if (half === 0) app.sfx.bassNote(BASS_LOOP[bar], at, 0.55);
      if (half === 4) app.sfx.bassNote(BASS_LOOP[bar], at, 0.4);
      nextDrum++;
    }
  }

  return {
    id: 'slash',
    emoji: '⚡',
    name: '리듬 베기',
    fingers: [1],
    hint: '⚡ 왼쪽에서 노래를 고르고 시작을 가리켜요. 보석이 동그라미에 닿는 순간 검지를 휙!',
    demoHint: '왼쪽에서 노래를 고르고 시작을 눌러요. 보석이 닿을 때 마우스를 빠르게 그어요',

    enter(app) {
      active = true;
      canvas(app).hidden = false;
      const btns = app.setTools([
        { label: '시작', time: 1.0, onClick: () => (ready ? start(app) : app.setHint('3D 화면을 준비하는 중이에요. 잠시만요', 2)) },
        {
          label: slow ? '천천히' : '보통 빠르기',
          onClick: (b) => {
            slow = !slow;
            b.querySelector('.lbl').textContent = slow ? '천천히' : '보통 빠르기';
            b.classList.toggle('active', slow);
            stop(app);
            if (ready) build(app);
          },
        },
      ]);
      startBtn = btns[0];
      speedBtn = btns[1];
      speedBtn.classList.toggle('active', slow);
      listBtns = [];
      showList(app, true);
      score = combo = 0;
      showScore(app);
      blades.forEach((b) => { b.pts.length = 0; b.last = null; });
      rings = []; pops = [];
      if (!ready && !loading) {
        init(app);
        setTimeout(() => { if (active && !ready) app.setHint('3D 화면을 준비하는 중…', 0); }, 0);
      } else if (ready) { layout(app); }
    },

    exit(app) {
      active = false;
      canvas(app).hidden = true;
      clock = -1;
      if (ready) clearGems();
      app.setProgress(null);
      listBtns = [];
    },

    resize,

    update(app, hands, dt) {
      const fx = app.fx, t = app.t;
      const base = Math.min(app.W, app.H);

      // ── 칼날(검지) 움직임: 모든 손의 검지 끝 ──
      const minSpeed = base * 0.45;
      const segs = [];
      for (const b of blades) { while (b.pts.length && t - b.pts[0].t > 0.16) b.pts.shift(); }
      for (const h of hands) {
        if (h.stale) continue;
        const b = blades[h.slot], p = h.tips[1], q = b.last;
        if (q && t - q.t < 0.12) {
          const moved = Math.hypot(p.x - q.x, p.y - q.y);
          const speed = moved / Math.max(0.008, t - q.t);
          if (moved > 1.5) b.pts.push({ x: p.x, y: p.y, t, fast: speed > minSpeed });
          if (speed > minSpeed) segs.push({ a: q, b: { x: p.x, y: p.y }, dx: (p.x - q.x) / (moved || 1), dy: (p.y - q.y) / (moved || 1) });
        }
        b.last = { x: p.x, y: p.y, t };
      }

      if (!ready) return;
      // ── 노래 시계 (소리 시계 기준; 화면이 멈췄다 오면 그만큼 쉬어 간다) ──
      if (clock >= 0) {
        const gap = t - lastT; // 화면이 멈췄다 돌아오면(다른 앱에 다녀옴) 그만큼 쉬어 간다
        if (gap > 0.6) t0 += gap - 0.02;
        lastT = t;
        clock = t - t0;
        drums(app);
        app.setProgress(Math.min(1, clock / endT));

        // 멀리서 보석 나타나기
        while (nextNote < chart.length && chart[nextNote].t - clock < (slow ? 2.5 : 1.95)) spawn(app, chart[nextNote++]);

        // 보석 움직이기와 베기
        const approach = slow ? 2.5 : 1.95;
        const lag = app.demo ? 0 : LIFT;
        for (const g of gems) {
          const p = 1 - (g.t - clock) / approach;
          const z = p <= 1 ? FAR_Z + p * (HIT_Z - FAR_Z) : HIT_Z + Math.min(1.1, (p - 1) * 3.2); // 놓친 보석은 조금 지나치며 사라진다
          const l = lanes[g.lane];
          g.mesh.position.set(l.x, l.y, z);
          g.mesh.rotateOnAxis(g.axis, dt * g.spin);
          if (g.judged === 'miss') { g.mesh.material.opacity = Math.max(0, 0.3 - (clock - g.jt) * 0.9); if (g.mesh.material.opacity <= 0) g.mesh.visible = false; continue; }
          if (g.judged) continue;
          const d = clock - g.t - lag;
          if (g.kind === 'gem' && d > GOOD) {
            g.judged = 'miss'; g.jt = clock;
            counts.miss++;
            combo = 0;
            g.mesh.material = g.mesh.material.clone();
            g.mesh.material.transparent = true;
            g.mesh.material.opacity = 0.3;
            g.mesh.material.emissiveIntensity = 0;
            showScore(app);
            continue;
          }
          if (g.kind === 'bomb' && d > GOOD) { g.judged = 'gone'; continue; }
          if (Math.abs(d) > GOOD) continue;
          const scr = screenOf(app, g);
          if (!scr) continue;
          for (const s of segs) {
            // 점과 선분 거리
            const ax = s.a.x, ay = s.a.y, bx = s.b.x, by = s.b.y;
            const dx = bx - ax, dy = by - ay;
            const len2 = dx * dx + dy * dy || 1;
            const k = Math.max(0, Math.min(1, ((scr.x - ax) * dx + (scr.y - ay) * dy) / len2));
            if (Math.hypot(scr.x - (ax + dx * k), scr.y - (ay + dy * k)) < Math.max(scr.r * 1.45, base * 0.1)) { sliced(app, g, d, s.dx, s.dy); break; }
          }
        }
        gems = gems.filter((g) => {
          const past = g.t - clock < -1.0;
          if (past || g.judged === 'gone' || (g.judged && !g.mesh.visible && clock - g.jt > 0.2)) { dropMesh(g); return false; }
          return true;
        });
        if (!finished && clock > endT) finish(app);
      }

      // ── 3D 그리기 ──
      const flow = (clock >= 0 ? clock : t * 0.6) / beat * 0.6;
      crossLines.position.z = (flow * 2.4) % 2.4;
      for (const s of shards) {
        s.life -= dt;
        s.v.y -= 2.8 * dt;
        s.mesh.position.addScaledVector(s.v, dt);
        s.mesh.rotation.x += s.spin.x * dt;
        s.mesh.rotation.y += s.spin.y * dt;
        s.mesh.material.opacity = Math.max(0, s.life / s.max);
        if (s.life <= 0) s.mesh.visible = false;
      }
      shards = shards.filter((s) => s.life > 0);
      if (shake > 0) { shake -= dt; camera.position.x = Math.sin(t * 70) * 0.06 * Math.max(0, shake / 0.3); } else camera.position.x = 0;
      renderer.render(scene, camera);

      // ── 화면 위 그리기: 목표 동그라미, 칼날 자국, 글자 ──
      const pulse = 0.5 + Math.sin(t * 3) * 0.12;
      for (const l of lanes) {
        const near = clock >= 0 ? Math.max(0, 1 - Math.abs((gems.find((g) => !g.judged && g.kind === 'gem' && g.lane === lanes.indexOf(l) && g.t - clock > -0.2 && g.t - clock < 0.7)?.t ?? 99) - clock) / 0.7) : 0;
        fx.save();
        fx.globalAlpha = 0.2 * pulse + near * 0.55;
        fx.strokeStyle = near > 0.75 ? C.accent : '#fff';
        fx.lineWidth = Math.max(2, gemR * 0.06) + near * 2;
        fx.beginPath(); fx.arc(l.sx, l.sy, gemR * 1.05, 0, 7); fx.stroke();
        fx.restore();
      }

      // 칼날 자국
      fx.lineCap = 'round';
      for (let slot = 0; slot < MAX_HANDS; slot++) {
        const pts = blades[slot].pts;
        for (let i = 1; i < pts.length; i++) {
          if (!pts[i].fast) continue;
          const k = Math.max(0, 1 - (t - pts[i].t) / 0.16);
          fx.beginPath();
          fx.moveTo(pts[i - 1].x, pts[i - 1].y);
          fx.lineTo(pts[i].x, pts[i].y);
          fx.globalAlpha = 0.35 * k;
          fx.strokeStyle = C.accent;
          fx.lineWidth = 26 * k;
          fx.stroke();
          fx.globalAlpha = 0.95 * k;
          fx.strokeStyle = '#fff';
          fx.lineWidth = 9 * k;
          fx.stroke();
        }
      }
      fx.globalAlpha = 1;

      if (clock >= 0) {
        for (const r of rings) {
          const k = (clock - r.t) / 0.45;
          if (k < 0 || k > 1) continue;
          fx.save();
          fx.globalAlpha = (1 - k) * 0.9;
          fx.strokeStyle = r.color;
          fx.lineWidth = Math.max(2, r.r * 0.14 * (1 - k));
          fx.beginPath(); fx.arc(r.x, r.y, r.r * (1 + k * 1.1), 0, 7); fx.stroke();
          fx.restore();
        }
        rings = rings.filter((r) => clock - r.t < 0.45);
        for (const p of pops) {
          const k = (clock - p.t) / 0.8;
          if (k < 0 || k > 1) continue;
          label(fx, p.text, p.x, p.y - k * 40, {
            size: base * (p.big ? 0.075 : 0.042), color: p.bad ? C.coral : p.good ? C.accent : C.white, alpha: 1 - k * k, big: true,
          });
        }
        pops = pops.filter((p) => clock - p.t < 0.8);
        // 준비 숫자
        const lead = chart.length ? chart[0].t : 3;
        const left = lead - clock;
        const b = Math.ceil(left / beat);
        if (left > 0.05 && b >= 1 && b <= 4) {
          const inBeat = 1 - (left / beat - (b - 1));
          label(fx, String(b), app.W / 2, app.H * 0.42, { size: base * 0.24 * (0.7 + snap(Math.min(1, inBeat * 2)) * 0.3), big: true, alpha: 0.9 });
        }
      } else if (!finished) {
        label(fx, SONGS[song].name, app.W / 2, app.H * 0.4, { size: base * 0.06, big: true, alpha: 0.9 });
      }
    },
  };
}
