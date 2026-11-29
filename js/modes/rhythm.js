// 🎵 리듬 놀이 — 음표 동그라미가 나타나고 바깥 고리가 줄어든다. 고리가 딱 맞을 때 검지로 콕!
// 맞힌 음표만 소리가 나서, 잘 칠수록 노래가 완성된다. 동그라미 색과 글자는 계이름(도레미)이다.

import { C, label, snap, font } from '../ui.js';

// 음 이름 → MIDI (가운데 도 = 60)
const PITCH = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71, c: 72, d: 74, e: 76 };
// 'E1 D1 C2' 처럼 음과 박자를 적는다
const tune = (s) => s.trim().split(/\s+/).map((tok) => [PITCH[tok[0]], Number(tok.slice(1) || 1)]);

const SONGS = [
  { name: '반짝반짝 작은 별', bpm: 92, notes: tune('C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2') },
  { name: '비행기', bpm: 100, notes: tune('E D C D E E E2 D D D2 E E E2 E D C D E E E2 D D E D C4') },
  { name: '나비야', bpm: 100, notes: tune('G E E2 F D D2 C D E F G G G2 G E E2 F D D2 C E G G E E E2 D D D D D E F2 E E E E E F G2 G E E2 F D D2 C E G G C4') },
  { name: '환희의 송가', bpm: 96, notes: tune('E E F G G F E D C C D E E D D2 E E F G G F E D C C D E D C C2') },
  { name: '생일 축하', bpm: 84, notes: tune('G G A2 G2 c2 B4 G G A2 G2 d2 c4 G G e2 c2 B2 A4 F F e2 c2 d2 c4') },
];
// 계이름 색 (도 빨강 → 시 보라)
const SOLFA = {
  0: ['도', '#FF3B30'], 2: ['레', '#FF9500'], 4: ['미', '#FFD60A'], 5: ['파', '#34C759'],
  7: ['솔', '#32ADE6'], 9: ['라', '#3D6BFF'], 11: ['시', '#AF52DE'],
};
const APPROACH = 1.5; // 동그라미가 미리 보이는 시간(초)
const PERFECT = 0.14;
const GOOD = 0.32;
const LEAD = 2.4; // 시작 전 준비 시간(초)
const freq = (m) => 440 * 2 ** ((m - 69) / 12);
const tri = (x) => { const f = x - Math.floor(x); return f < 0.5 ? f * 2 : 2 - f * 2; };

export function createRhythmMode() {
  let song = 0;
  let slow = false;
  let notes = []; // { m, t(맞힐 시각), x, y, judged: null | 'perfect' | 'good' | 'miss', jt }
  let clock = -1; // 노래 시각 (-1이면 멈춤)
  let score = 0, combo = 0, best = 0;
  let counts = { perfect: 0, good: 0, miss: 0 };
  let beeped = 4;
  let finished = false;
  let listBtns = [];
  let startBtn = null, speedBtn = null;
  let fxs = [];

  function area(app) {
    const s = app.safe;
    const pad = Math.min(app.W, app.H) * 0.09;
    return {
      left: s.left + pad, right: app.W - s.right - pad,
      top: s.top + pad * 1.1, bottom: app.H - s.bottom - pad,
    };
  }

  function build(app) {
    const S = SONGS[song];
    const beat = 60 / (S.bpm * (slow ? 0.8 : 1));
    const a = area(app);
    const ms = S.notes.map((n) => n[0]);
    const lo = Math.min(...ms), hi = Math.max(...ms);
    // 이웃한 음표가 겹치지 않을 만큼만 가로로 나눈다 (좁은 휴대폰은 칸이 적다)
    const R = Math.min(app.W, app.H) * 0.068;
    const span = a.right - a.left;
    const cols = Math.max(2, Math.min(7, Math.floor(span / (R * 2.4))));
    let t = LEAD;
    notes = S.notes.map(([m, b], i) => {
      const n = {
        m, t,
        x: a.left + tri(i / (cols * 2)) * span,
        y: hi === lo ? (a.top + a.bottom) / 2 : a.bottom - ((m - lo) / (hi - lo)) * (a.bottom - a.top),
        judged: null, jt: 0,
      };
      t += b * beat;
      return n;
    });
  }

  function markList() { listBtns.forEach((b, i) => b.classList.toggle('active', i === song)); }

  // 노래 목록은 고를 때만 보이고, 치는 동안에는 치울 자리를 비워 준다
  function showList(app, on) {
    listBtns = on
      ? app.setSide(SONGS.map((s, i) => ({ label: s.name, cls: 'item', time: 0.8, title: s.name, onClick: () => choose(app, i) })))
      : (app.setSide([]), []);
    markList();
  }

  function showScore(app) { app.setScore(`${score}점`); }

  function stop(app) {
    clock = -1;
    finished = false;
    fxs = [];
    if (!listBtns.length) showList(app, true);
    if (startBtn) startBtn.querySelector('.lbl').textContent = '시작';
    app.setProgress(null);
  }

  function play(app) {
    showList(app, false);
    build(app);
    score = combo = 0;
    counts = { perfect: 0, good: 0, miss: 0 };
    clock = 0;
    beeped = 4;
    finished = false;
    fxs = [];
    if (startBtn) startBtn.querySelector('.lbl').textContent = '처음부터';
    showScore(app);
    app.setHint(`🎵 ${SONGS[song].name} — 고리가 동그라미에 딱 닿을 때 검지로 콕!`, 5);
  }

  function choose(app, i) {
    song = i;
    markList();
    stop(app);
    build(app);
    app.setHint(`🎵 ${SONGS[i].name}. 시작을 가리키면 3초 뒤에 노래가 시작돼요`, 5);
  }

  function finish(app) {
    finished = true;
    const total = notes.length;
    const acc = (counts.perfect + counts.good * 0.6) / total;
    const stars = acc > 0.85 ? 3 : acc > 0.6 ? 2 : acc > 0.3 ? 1 : 0;
    best = Math.max(best, score);
    app.cheer(stars ? `${'⭐'.repeat(stars)} ${score}점` : '다시 해 봐요!');
    app.sfx.win();
    app.setHint(`딱 맞음 ${counts.perfect} · 좋아요 ${counts.good} · 놓침 ${counts.miss}. 시작을 가리키면 다시 해요`, 0);
    if (startBtn) startBtn.querySelector('.lbl').textContent = '다시 하기';
    clock = -1;
    app.setProgress(1);
    showList(app, true);
  }

  function judge(app, n, dt) {
    const good = Math.abs(dt) <= PERFECT ? 'perfect' : 'good';
    n.judged = good;
    n.jt = clock;
    counts[good]++;
    combo++;
    score += (good === 'perfect' ? 100 : 50) + Math.min(combo, 20) * 5;
    showScore(app);
    app.sfx.note(freq(n.m), 'musicbox', 0.9);
    fxs.push({ x: n.x, y: n.y, t: clock, color: SOLFA[n.m % 12]?.[1] || C.white, text: good === 'perfect' ? '딱 맞아요!' : '좋아요', good });
    if (combo > 0 && combo % 10 === 0) fxs.push({ x: n.x, y: n.y - 60, t: clock, color: C.accent, text: `${combo} 콤보!`, good: true, big: true });
  }

  return {
    id: 'rhythm',
    emoji: '🎵',
    name: '리듬 놀이',
    fingers: [1],
    hint: '🎵 왼쪽에서 노래를 고르고 시작을 가리켜요. 고리가 동그라미에 닿을 때 검지로 콕!',
    demoHint: '왼쪽에서 노래를 고르고 시작을 눌러요. 고리가 닿을 때 마우스를 동그라미에 올려요',

    enter(app) {
      listBtns = [];
      showList(app, true);
      const btns = app.setTools([
        { emoji: '▶️', label: '시작', time: 1.0, onClick: () => play(app) },
        {
          emoji: '🐢', label: slow ? '천천히' : '보통 빠르기',
          onClick: (b) => {
            slow = !slow;
            b.querySelector('.lbl').textContent = slow ? '천천히' : '보통 빠르기';
            b.classList.toggle('active', slow);
            stop(app);
            build(app);
          },
        },
      ]);
      startBtn = btns[0];
      speedBtn = btns[1];
      speedBtn.classList.toggle('active', slow);
      score = 0;
      showScore(app);
      stop(app);
      build(app);
    },
    exit(app) { clock = -1; finished = false; listBtns = []; notes = []; app.setProgress(null); },
    resize(app) { if (clock < 0) build(app); },

    update(app, hands, dt) {
      const ctx = app.fx;
      const base = Math.min(app.W, app.H);
      const R = base * 0.068;

      if (clock >= 0) {
        clock += dt;
        // 3·2·1
        const left = LEAD - clock;
        const n = Math.ceil(left);
        if (left > 0 && n < beeped && n <= 3) { beeped = n; app.sfx.beep(n === 1 ? 1.5 : 1); }
        if (left > 0) label(ctx, String(n), app.W / 2, app.H / 2, { size: base * 0.22 * (0.7 + snap(1 - (left % 1)) * 0.3), alpha: 0.9, big: true });
        const end = notes[notes.length - 1].t + GOOD + 0.6;
        app.setProgress(Math.min(1, clock / end));

        // 손가락으로 치기
        const tips = hands.filter((h) => !h.stale).map((h) => h.tips[1]);
        for (const nt of notes) {
          if (nt.judged) continue;
          const d = clock - nt.t;
          if (d > GOOD) { nt.judged = 'miss'; nt.jt = clock; counts.miss++; combo = 0; continue; }
          if (d < -GOOD) break;
          if (tips.some((p) => Math.hypot(p.x - nt.x, p.y - nt.y) < R * 1.25)) judge(app, nt, d);
        }
        if (!finished && clock > end) finish(app);
      }

      // ── 그리기 ──
      const now = clock >= 0 ? clock : 0;
      const shown = clock >= 0
        ? notes.filter((nt) => (!nt.judged && nt.t - now < APPROACH) || (nt.judged && now - nt.jt >= 0 && now - nt.jt < 0.4))
        : finished ? [] : notes.slice(0, 1);

      // 다음 음으로 가는 길 (점선)
      const upcoming = clock >= 0 ? notes.filter((nt) => !nt.judged && nt.t - now < APPROACH + 0.5).slice(0, 3) : [];
      if (upcoming.length > 1) {
        ctx.save();
        ctx.setLineDash([6, 10]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        upcoming.forEach((nt, i) => (i ? ctx.lineTo(nt.x, nt.y) : ctx.moveTo(nt.x, nt.y)));
        ctx.stroke();
        ctx.restore();
      }

      for (let i = shown.length - 1; i >= 0; i--) {
        const nt = shown[i];
        const [name, color] = SOLFA[nt.m % 12] || ['?', C.white];
        if (nt.judged) {
          const k = (now - nt.jt) / 0.4;
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - k);
          if (nt.judged === 'miss') {
            ctx.fillStyle = 'rgba(13,13,18,0.5)';
            ctx.beginPath(); ctx.arc(nt.x, nt.y, R * (1 - k * 0.3), 0, 7); ctx.fill();
          } else {
            ctx.strokeStyle = color;
            ctx.lineWidth = R * 0.18 * (1 - k);
            ctx.beginPath(); ctx.arc(nt.x, nt.y, R * (1 + k * 0.9), 0, 7); ctx.stroke();
          }
          ctx.restore();
          continue;
        }
        const until = nt.t - now;
        const appear = clock >= 0 ? Math.min(1, (APPROACH - until) / 0.2) : 1;
        ctx.save();
        ctx.globalAlpha = appear;
        // 줄어드는 고리
        if (clock >= 0) {
          const ring = R * (1 + Math.max(0, until / APPROACH) * 1.6);
          ctx.strokeStyle = Math.abs(until) < PERFECT ? C.accent : 'rgba(255,255,255,0.9)';
          ctx.lineWidth = Math.max(3, R * 0.08);
          ctx.beginPath(); ctx.arc(nt.x, nt.y, ring, 0, 7); ctx.stroke();
        }
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = R * 0.4;
        ctx.shadowOffsetY = R * 0.06;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(nt.x, nt.y, R * snap(appear), 0, 7); ctx.fill();
        ctx.restore();
        ctx.fillStyle = C.ink;
        ctx.font = font(R * 0.72, 900);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = appear;
        ctx.fillText(name, nt.x, nt.y + R * 0.04);
        ctx.globalAlpha = 1;
      }

      for (const f of fxs) {
        const k = (now - f.t) / 0.8;
        if (k < 0 || k > 1) continue;
        label(ctx, f.text, f.x, f.y - R * 1.5 - k * 40, {
          size: base * (f.big ? 0.06 : 0.04), weight: 900, color: f.good ? C.accent : C.white, alpha: 1 - k,
        });
      }
      fxs = fxs.filter((f) => now - f.t < 0.8);
    },
  };
}
