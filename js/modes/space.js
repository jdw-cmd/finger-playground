// 🪐 우주 탐험 — 태양계를 손으로 돌려 보고, 행성마다 날아가 가까이에서 구경한다.
// 한 손 집기 = 둘러보기 / 두 손 집기 = 벌리면 가까이, 모으면 멀리 / 버튼 = 다음 행성으로 날아가기
// (거리와 크기는 한 화면에 보이도록 줄인 것이라 실제 비율과 다르다)

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (a, b) => a + Math.random() * (b - a);

const BODIES = [
  { id: 'sun', name: '태양', emoji: '☀️', r: 3.2, orbit: 0, info: '스스로 빛나는 별이에요. 지구가 100만 개도 넘게 들어갈 만큼 커요' },
  { id: 'mercury', name: '수성', emoji: '🪨', r: 0.45, orbit: 6, speed: 0.42, info: '태양에 가장 가깝고 가장 작은 행성이에요' },
  { id: 'venus', name: '금성', emoji: '🌕', r: 0.8, orbit: 8.6, speed: 0.31, info: '두꺼운 구름에 덮인, 가장 뜨거운 행성이에요' },
  { id: 'earth', name: '지구', emoji: '🌍', r: 0.85, orbit: 11.6, speed: 0.26, info: '우리가 사는 행성! 바다가 있어 파랗게 보여요. 옆에 달이 돌고 있어요' },
  { id: 'mars', name: '화성', emoji: '🔴', r: 0.6, orbit: 14.6, speed: 0.21, info: '붉은 행성이에요. 로봇 탐사차가 돌아다니고 있어요' },
  { id: 'jupiter', name: '목성', emoji: '🟠', r: 2.2, orbit: 20.5, speed: 0.12, info: '가장 큰 행성이에요. 커다란 붉은 점은 거대한 태풍이에요' },
  { id: 'saturn', name: '토성', emoji: '🪐', r: 1.85, orbit: 27, speed: 0.09, info: '얼음과 돌 조각으로 된 멋진 고리가 있어요' },
  { id: 'uranus', name: '천왕성', emoji: '🔵', r: 1.3, orbit: 32.5, speed: 0.065, info: '옆으로 누워서 도는 청록색 얼음 행성이에요' },
  { id: 'neptune', name: '해왕성', emoji: '🌀', r: 1.25, orbit: 37.5, speed: 0.05, info: '태양에서 가장 먼 파란 행성이에요. 바람이 아주 세요' },
];
const OVERVIEW_DIST = 82;

export function createSpaceMode() {
  let THREE = null;
  let renderer, scene, camera;
  let ready = false, loading = false, active = false;
  let focusIdx = -1; // -1: 태양계 전체
  let focus, tmp;
  const cam = { yaw: 0.6, pitch: 0.5, dist: OVERVIEW_DIST, distTarget: OVERVIEW_DIST };
  const st = { grab: null, two: null };

  // ── 행성 겉모습(그려서 만드는 무늬) ───────────────────
  function texture(draw) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    draw(c.getContext('2d'), c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const blotches = (g, w, h, n, colors, rMin, rMax, alpha) => {
    for (let i = 0; i < n; i++) {
      g.globalAlpha = alpha * rnd(0.4, 1);
      g.fillStyle = colors[(Math.random() * colors.length) | 0];
      g.beginPath();
      g.ellipse(rnd(0, w), rnd(0, h), rnd(rMin, rMax) * 1.6, rnd(rMin, rMax), 0, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  };
  const rocky = (base, colors) => texture((g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    blotches(g, w, h, 160, colors, 4, 22, 0.5);
  });
  const gas = (bands, storm) => texture((g, w, h) => {
    const bh = h / bands.length;
    bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * bh - 1, w, bh + 2); });
    for (let i = 0; i < 260; i++) {
      g.globalAlpha = rnd(0.05, 0.22);
      g.fillStyle = bands[(Math.random() * bands.length) | 0];
      g.fillRect(rnd(-40, w), rnd(0, h), rnd(40, 200), rnd(2, 7));
    }
    g.globalAlpha = 1;
    if (storm) {
      g.fillStyle = storm;
      g.beginPath(); g.ellipse(w * 0.3, h * 0.62, 34, 18, 0, 0, 7); g.fill();
    }
  });
  const earthTex = () => texture((g, w, h) => {
    g.fillStyle = '#1d5fd0'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) {
      const cx = rnd(0, w), cy = rnd(h * 0.2, h * 0.8);
      for (let i = 0; i < 26; i++) {
        g.fillStyle = Math.random() < 0.75 ? '#3fae5a' : '#b89a5a';
        g.beginPath();
        g.ellipse(cx + rnd(-46, 46), cy + rnd(-26, 26), rnd(6, 22), rnd(5, 15), 0, 0, 7);
        g.fill();
      }
    }
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, 14); g.fillRect(0, h - 16, w, 16);
    blotches(g, w, h, 70, ['#ffffff'], 3, 12, 0.5);
  });

  function build() {
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1200);
    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    scene.add(new THREE.PointLight(0xffffff, 2.8, 0, 0));

    // 별
    const n = 2600, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(rnd(350, 500));
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.9 })));

    const tex = {
      sun: texture((g, w, h) => {
        g.fillStyle = '#ffb21a'; g.fillRect(0, 0, w, h);
        blotches(g, w, h, 220, ['#ffe066', '#ff8a00', '#fff3a8', '#ff6a00'], 4, 20, 0.5);
      }),
      mercury: rocky('#9a948c', ['#7d7770', '#b8b2a8', '#6a655f']),
      venus: gas(['#e8c47a', '#f2d79a', '#d9ae62', '#f0d08c', '#e0b870', '#f4dca6']),
      earth: earthTex(),
      mars: rocky('#c8552e', ['#a8421f', '#e07a4a', '#8a3518', '#d9683a']),
      jupiter: gas(['#c9a57a', '#e8d2b0', '#b07a4e', '#efe0c4', '#c08a5a', '#e6cfa8', '#a8744a', '#e0c8a0'], '#c8442a'),
      saturn: gas(['#e2c98f', '#f0deb0', '#d4b676', '#ecd6a2', '#dcc288', '#f2e2ba']),
      uranus: gas(['#9fe3e6', '#b4eef0', '#92dadd', '#a8e8ea']),
      neptune: gas(['#3f66e0', '#5078ee', '#3558cc', '#4a70e8', '#3a5fd6']),
    };

    for (const b of BODIES) {
      const geo = new THREE.SphereGeometry(b.r, 48, 32);
      const mat = b.id === 'sun'
        ? new THREE.MeshBasicMaterial({ map: tex.sun })
        : new THREE.MeshStandardMaterial({ map: tex[b.id], roughness: 0.9, metalness: 0 });
      b.mesh = new THREE.Mesh(geo, mat);
      b.pivot = new THREE.Group(); // 행성과 함께 움직이는 것들(고리, 달)
      b.pivot.add(b.mesh);
      scene.add(b.pivot);
      b.angle = rnd(0, Math.PI * 2);

      if (b.orbit) {
        const pts = [];
        for (let i = 0; i < 128; i++) {
          const a = (i / 128) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * b.orbit, 0, Math.sin(a) * b.orbit));
        }
        scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: 0x8fb4ff, transparent: true, opacity: 0.28 })));
      }
      if (b.id === 'sun') {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: texture((g, w, h) => {
            const gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, h / 2);
            gr.addColorStop(0, 'rgba(255, 220, 120, 0.9)');
            gr.addColorStop(0.35, 'rgba(255, 160, 40, 0.35)');
            gr.addColorStop(1, 'rgba(255, 120, 0, 0)');
            g.fillStyle = gr; g.fillRect(0, 0, w, h);
          }),
          blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
        }));
        glow.scale.set(28, 14, 1);
        b.pivot.add(glow);
      }
      if (b.id === 'saturn') {
        const rings = new THREE.Group();
        [[1.3, 1.55, 0xd9c48f, 0.75], [1.6, 1.95, 0xf0deb0, 0.85], [2.0, 2.15, 0xc9b27a, 0.55], [2.2, 2.4, 0xe6d3a0, 0.4]]
          .forEach(([a, c, color, opacity]) => {
            rings.add(new THREE.Mesh(new THREE.RingGeometry(b.r * a, b.r * c, 72),
              new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })));
          });
        rings.rotation.x = Math.PI / 2 - 0.45;
        b.pivot.add(rings);
      }
      if (b.id === 'uranus') b.mesh.rotation.z = Math.PI / 2;
      if (b.id === 'earth') {
        b.moon = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 16),
          new THREE.MeshStandardMaterial({ map: rocky('#c9c9c9', ['#a8a8a8', '#e0e0e0', '#8f8f8f']), roughness: 1 }));
        b.pivot.add(b.moon);
      }
    }
  }

  async function init(app) {
    loading = true;
    try {
      THREE = await import(THREE_URL);
      renderer = new THREE.WebGLRenderer({ canvas: app.els.space, alpha: true, antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      focus = new THREE.Vector3();
      tmp = new THREE.Vector3();
      build();
      ready = true;
      resize(app);
      if (active) app.setHint(app.demo ? mode.demoHint : mode.hint, 8);
    } catch (err) {
      console.error(err);
      if (active) app.setHint('우주를 불러오지 못했어요. 인터넷 연결을 확인해 주세요', 0);
    }
    loading = false;
  }

  function resize(app) {
    if (!ready) return;
    renderer.setSize(app.W, app.H, false);
    camera.aspect = app.W / app.H;
    camera.updateProjectionMatrix();
  }

  // 행성으로 날아간다 (-1이면 태양계 전체 보기)
  function fly(app, i) {
    focusIdx = i;
    st.grab = st.two = null;
    if (i < 0) {
      cam.distTarget = OVERVIEW_DIST;
      app.setHint('🔭 태양계 전체예요. 여덟 행성이 태양 둘레를 돌고 있어요', 6);
    } else {
      const b = BODIES[i];
      // 고리가 있는 토성은 더 멀리서, 세로로 긴 화면에서도 다 보이게 조금 더 물러난다
      cam.distTarget = (b.r * (b.id === 'saturn' ? 8.5 : 5.5) + 2) * Math.max(1, Math.min(1.8, app.H / app.W));
      app.setHint(`${b.emoji} ${b.name} — ${b.info}`, 9);
    }
    app.sfx.rocket();
  }

  const mode = {
    id: 'space',
    emoji: '🪐',
    name: '우주 탐험',
    fingers: [0, 1],
    hint: '🤏 한 손으로 집어 우주를 돌려 보고, 두 손으로 집어 벌리면 가까이 가요. 아래 버튼으로 행성에 날아가요!',
    demoHint: '마우스로 끌면 우주가 돌아가요. Shift를 누른 채 끌면 가까이/멀리 가요',

    enter(app) {
      active = true;
      app.els.space.hidden = false;
      app.setTools([
        { emoji: '⬅️', label: '이전 행성', onClick: () => fly(app, focusIdx <= 0 ? BODIES.length - 1 : focusIdx - 1) },
        { emoji: '🚀', label: '다음 행성', onClick: () => fly(app, (focusIdx + 1) % BODIES.length) },
        { emoji: '🔭', label: '전체 보기', time: 1.1, onClick: () => fly(app, -1) },
      ]);
      if (!ready && !loading) {
        init(app);
        setTimeout(() => { if (active && !ready) app.setHint('우주선에 타는 중…', 0); }, 0);
      }
    },

    exit(app) {
      active = false;
      app.els.space.hidden = true;
      st.grab = st.two = null;
    },

    resize,

    update(app, hands, dt) {
      if (!ready) return;
      const fx = app.fx, t = app.t;

      // ── 행성 움직임 ──
      for (const b of BODIES) {
        if (b.orbit) {
          b.angle += b.speed * dt * 0.35;
          b.pivot.position.set(Math.cos(b.angle) * b.orbit, 0, Math.sin(b.angle) * b.orbit);
        }
        if (b.id === 'uranus') b.mesh.rotation.x += dt * 0.3;
        else b.mesh.rotation.y += dt * (b.id === 'sun' ? 0.05 : 0.3);
        if (b.moon) b.moon.position.set(Math.cos(t * 0.8) * 1.9, 0.2, Math.sin(t * 0.8) * 1.9);
      }

      // ── 손으로 둘러보기 ──
      const pin = hands.filter((h) => h.pinch && !h.stale);
      let pair = null;
      if (pin.length >= 2) {
        const held = st.two && [pin.find((h) => h.slot === st.two.a), pin.find((h) => h.slot === st.two.b)];
        pair = held && held[0] && held[1] ? held : [pin[0], pin[1]];
      }
      const minDist = focusIdx >= 0 ? BODIES[focusIdx].r * 1.8 + 0.6 : 8;
      if (pair) {
        const a = pair[0].pinchPos, b = pair[1].pinchPos;
        const d = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y));
        if (!st.two || st.two.a !== pair[0].slot || st.two.b !== pair[1].slot) {
          st.two = { a: pair[0].slot, b: pair[1].slot, d, dist: cam.distTarget };
        } else {
          cam.distTarget = clamp((st.two.dist * st.two.d) / d, minDist, 150);
        }
        st.grab = null;
        fx.save();
        fx.strokeStyle = '#ffe14d';
        fx.shadowColor = '#ffe14d';
        fx.shadowBlur = 16;
        fx.lineWidth = 4;
        fx.setLineDash([14, 10]);
        fx.beginPath(); fx.moveTo(a.x, a.y); fx.lineTo(b.x, b.y); fx.stroke();
        fx.restore();
      } else if (pin.length === 1) {
        st.two = null;
        const h = (st.grab && pin.find((x) => x.slot === st.grab.slot)) || pin[0], p = h.pinchPos;
        if (st.grab && st.grab.slot === h.slot) {
          const k = (Math.PI * 1.4) / app.H;
          cam.yaw -= (p.x - st.grab.x) * k;
          cam.pitch = clamp(cam.pitch + (p.y - st.grab.y) * k, -1.25, 1.4);
        }
        st.grab = { slot: h.slot, x: p.x, y: p.y };
        fx.save();
        fx.strokeStyle = '#ffe14d';
        fx.shadowColor = '#ffe14d';
        fx.shadowBlur = 16;
        fx.lineWidth = 4;
        fx.beginPath(); fx.arc(p.x, p.y, 26 + Math.sin(t * 8) * 3, 0, 7); fx.stroke();
        fx.restore();
      } else {
        st.two = null;
        st.grab = null;
        cam.yaw += dt * 0.04; // 가만히 두면 천천히 돈다
      }

      // ── 카메라 ──
      if (focusIdx >= 0) tmp.copy(BODIES[focusIdx].pivot.position); else tmp.set(0, 0, 0);
      focus.lerp(tmp, 1 - Math.exp(-3.2 * dt));
      cam.dist += (cam.distTarget - cam.dist) * (1 - Math.exp(-3 * dt));
      const cp = Math.cos(cam.pitch);
      camera.position.set(
        focus.x + cam.dist * cp * Math.sin(cam.yaw),
        focus.y + cam.dist * Math.sin(cam.pitch),
        focus.z + cam.dist * cp * Math.cos(cam.yaw),
      );
      camera.lookAt(focus);
      renderer.render(scene, camera);

      // ── 이름표 ──
      fx.save();
      fx.textAlign = 'center';
      fx.textBaseline = 'bottom';
      fx.lineJoin = 'round';
      const f = app.H / 2 / Math.tan((camera.fov * Math.PI) / 360);
      for (let i = 0; i < BODIES.length; i++) {
        const b = BODIES[i];
        const depth = tmp.copy(b.pivot.position).sub(camera.position).length();
        tmp.copy(b.pivot.position).project(camera);
        if (tmp.z > 1 || Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1) continue;
        const x = (tmp.x * 0.5 + 0.5) * app.W, y = (-tmp.y * 0.5 + 0.5) * app.H;
        const pr = (b.r / depth) * f; // 화면에서의 반지름
        const on = i === focusIdx;
        fx.font = `${on ? 30 : 20}px Jua, sans-serif`;
        fx.globalAlpha = on ? 1 : 0.85;
        fx.lineWidth = 5;
        fx.strokeStyle = 'rgba(5, 6, 22, 0.85)';
        fx.strokeText(b.name, x, y - pr - 8);
        fx.fillStyle = on ? '#ffe14d' : '#fff';
        fx.fillText(b.name, x, y - pr - 8);
      }
      fx.restore();
    },
  };
  return mode;
}
