// ✌️ 가위바위보 — 손 모양을 카메라가 알아보고 컴퓨터(또는 옆 친구)와 겨룬다.
// 주먹 = 바위, 검지·중지(또는 엄지·검지) = 가위, 손바닥 = 보. 먼저 3번 이기면 승리.
// 손을 보여 주면 저절로 시작하므로 버튼을 누를 필요가 없다.

import { C, label, drawEmoji, snap, font } from '../ui.js';

const HANDS = {
  rock: { e: '✊', name: '바위' },
  scissors: { e: '✌️', name: '가위' },
  paper: { e: '🖐️', name: '보' },
};
const KINDS = ['rock', 'scissors', 'paper'];
const BEATS = { rock: 'scissors', scissors: 'paper', paper: 'rock' };
const WIN_SETS = 3;
const WORDS = ['가위', '바위', '보!'];
const BEAT = 0.62; // 구호 한 박자(초)
const LOCK = 0.38; // "보!" 뒤 이만큼 기다렸다가 손 모양을 확정한다

// 손 하나의 모양을 읽는다 (모르면 null)
function gesture(h) {
  const [th, i, m, r, p] = h.ext;
  const n = i + m + r + p;
  if (n === 0) return 'rock';
  if (i && m && !r && !p) return 'scissors';
  if (th && i && !m && !r && !p) return 'scissors'; // 엄지·검지로 내는 가위도 인정
  if (n >= 3) return 'paper';
  return null;
}

export function createRpsMode() {
  let vsFriend = false;
  let state = 'wait'; // wait → count → show → (match) → wait
  let t0 = 0, seenT = 0;
  let score = [0, 0];
  let result = null; // { a, b, win: 0 | 1 | -1(비김), t }
  let cpu = 'rock';
  let words = -1;
  const live = [{ g: null, raw: null, rawT: 0 }, { g: null, raw: null, rawT: 0 }];
  let modeBtns = [];
  let parts = [];

  const sideName = (i) => (vsFriend ? (i ? '오른쪽' : '왼쪽') : i ? '컴퓨터' : '나');

  function showScore(app) {
    app.setScore(`${sideName(0)} ${score[0]} : ${score[1]} ${sideName(1)}`);
  }

  function setVs(app, friend) {
    vsFriend = friend;
    modeBtns.forEach((b, i) => b.classList.toggle('active', i === (friend ? 1 : 0)));
    reset(app);
    app.setHint(friend
      ? '🧑‍🤝‍🧑 두 사람이 나란히 서서 한 손씩 내요. 왼쪽 사람 대 오른쪽 사람!'
      : '🤖 컴퓨터와 겨뤄요. 손을 보여 주면 시작해요', 5);
  }

  function reset(app) {
    score = [0, 0];
    state = 'wait';
    result = null;
    seenT = 0;
    showScore(app);
  }

  // 지금 놀고 있는 손: 컴퓨터랑은 가장 가까운(큰) 손, 친구랑은 왼쪽·오른쪽에서 하나씩
  function players(app, hands) {
    const ok = hands.filter((h) => !h.stale);
    if (!vsFriend) {
      const h = ok.sort((a, b) => b.size - a.size)[0];
      return [h || null, null];
    }
    const left = ok.filter((h) => h.palm.x < app.W / 2).sort((a, b) => b.size - a.size)[0];
    const right = ok.filter((h) => h.palm.x >= app.W / 2).sort((a, b) => b.size - a.size)[0];
    return [left || null, right || null];
  }

  // 손 모양이 0.12초 넘게 그대로일 때만 바뀐 것으로 본다 (깜빡임 방지)
  function track(slot, h, t) {
    const L = live[slot];
    const raw = h ? gesture(h) : null;
    if (raw !== L.raw) { L.raw = raw; L.rawT = t; }
    if (t - L.rawT > 0.12) L.g = L.raw;
    if (!h) L.g = null;
  }

  function burst(x, y, color, n = 28) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = 200 + Math.random() * 420;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 0.9, color, r: 4 + Math.random() * 6 });
    }
  }

  function judge(app, a, b) {
    const win = a === b ? -1 : BEATS[a] === b ? 0 : 1;
    result = { a, b, win, t: app.t };
    if (win >= 0) score[win]++;
    showScore(app);
    const cx = app.W / 2, cy = app.safe.top + (app.H - app.safe.top - app.safe.bottom) * 0.4;
    if (win === -1) app.sfx.pop(0.5);
    else if (!vsFriend && win === 1) app.sfx.boing();
    else { app.sfx.coin(); burst(cx, cy, C.accent); }
    if (score[0] >= WIN_SETS || score[1] >= WIN_SETS) {
      const w = score[0] >= WIN_SETS ? 0 : 1;
      setTimeout(() => {
        if (state !== 'show') return;
        app.cheer(vsFriend ? `${sideName(w)} 승리!` : w === 0 ? '내가 이겼어요!' : '컴퓨터 승리!');
        if (vsFriend || w === 0) { app.sfx.win(); burst(cx, cy, C.accent, 60); } else app.sfx.boing();
      }, 500);
      state = 'match';
    } else state = 'show';
  }

  return {
    id: 'rps',
    emoji: '✌️',
    name: '가위바위보',
    hint: '✊ ✌️ 🖐️ 손을 보여 주면 시작해요. "보!" 할 때 손 모양을 내요',
    demoHint: '마우스를 화면에 올리면 시작해요. 그냥 두면 보, F는 바위, V는 가위예요',

    enter(app) {
      modeBtns = app.setTools([
        { emoji: '🤖', label: '컴퓨터랑', onClick: () => setVs(app, false) },
        { emoji: '🧑‍🤝‍🧑', label: '친구랑', onClick: () => setVs(app, true) },
        { emoji: '🔄', label: '다시 하기', time: 1.1, onClick: () => reset(app) },
      ]).slice(0, 2);
      modeBtns.forEach((b, i) => b.classList.toggle('active', i === (vsFriend ? 1 : 0)));
      parts = [];
      reset(app);
    },
    exit() { state = 'wait'; },

    update(app, hands, dt) {
      const ctx = app.fx, t = app.t;
      const W = app.W, H = app.H;
      const base = Math.min(W, H);
      const ps = players(app, hands);
      ps.forEach((h, i) => track(i, h, t));
      const ready = vsFriend ? ps[0] && ps[1] : ps[0];

      // ── 흐름 ──
      if (state === 'wait') {
        seenT = ready ? seenT + dt : 0;
        if (seenT > 0.7) { state = 'count'; t0 = t; words = -1; cpu = KINDS[(Math.random() * 3) | 0]; result = null; }
      } else if (state === 'count') {
        const k = Math.floor((t - t0) / BEAT);
        if (k !== words && k < 3) { words = k; app.sfx.beep(k === 2 ? 1.5 : 1); }
        if (t - t0 > BEAT * 2 + LOCK) {
          const a = live[0].g;
          const b = vsFriend ? live[1].g : cpu;
          if (!a || !b) {
            state = 'wait'; seenT = 0;
            app.setHint(vsFriend ? '두 사람 손 모양을 다 못 봤어요. 다시 해요!' : '손 모양을 못 봤어요. 손을 카메라 쪽으로 쫙 보여 줘요!', 3);
          } else judge(app, a, b);
        }
      } else if (state === 'show' || state === 'match') {
        const wait = state === 'match' ? 3.2 : 1.7;
        if (t - result.t > wait) {
          if (state === 'match') { score = [0, 0]; showScore(app); }
          state = 'wait'; seenT = 0.4; // 손이 그대로 있으면 금방 다음 판
        }
      }

      // ── 그리기 ──
      const s = app.safe;
      const cx = W / 2, cy = s.top + (H - s.top - s.bottom) * 0.4;
      const R = Math.min(base * 0.17, (H - s.top - s.bottom) * 0.22);
      const lowY = H - s.bottom - base * 0.07;

      // 가운데 상대 손 (컴퓨터 모드) 또는 두 사람 결과 (친구 모드)
      if (!vsFriend) {
        let e = '✊', rot = 0, y = cy;
        if (state === 'count') {
          const ph = ((t - t0) % BEAT) / BEAT;
          y = cy - Math.sin(Math.min(1, ph * 1.6) * Math.PI) * R * 0.35; // 구호에 맞춰 주먹을 흔든다
          rot = -0.15;
          if (t - t0 > BEAT * 2) e = '✊';
        } else if (result) e = HANDS[result.b].e;
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = 'rgba(13, 13, 18, 0.42)';
        ctx.beginPath(); ctx.arc(cx, cy, R * 1.25, 0, 7); ctx.fill();
        if (result && state !== 'count') {
          ctx.lineWidth = Math.max(4, R * 0.06);
          ctx.strokeStyle = result.win === 0 ? C.accent : 'rgba(255,255,255,0.35)'; // 내가 이기면 연두
          ctx.stroke();
        }
        ctx.restore();
        const pop = result && state !== 'count' ? snap(Math.min(1, (t - result.t) / 0.28)) : 1;
        drawEmoji(ctx, e, cx, y, R * 1.25 * pop, rot);
        label(ctx, '컴퓨터', cx, cy - R * 1.25 - base * 0.035, { size: base * 0.03, weight: 700, alpha: 0.9 });
      }

      // 내 손(들) 위에 지금 알아본 모양을 띄운다 — 카메라가 어떻게 보는지 아이가 바로 알 수 있게
      ps.forEach((h, i) => {
        if (!h) return;
        const g = live[i].g;
        const x = h.palm.x, y = h.palm.y - h.size * 1.55;
        const text = g ? `${HANDS[g].e} ${HANDS[g].name}` : '…';
        ctx.save();
        ctx.font = font(base * 0.034, 800);
        const w = ctx.measureText(text).width + base * 0.04, hh = base * 0.058;
        ctx.fillStyle = g ? C.accent : 'rgba(13,13,18,0.5)';
        ctx.beginPath(); ctx.roundRect(x - w / 2, y - hh / 2, w, hh, hh / 2); ctx.fill();
        ctx.restore();
        label(ctx, text, x, y + 1, { size: base * 0.034, color: g ? C.ink : C.white, shadow: !g });
        if (vsFriend) label(ctx, sideName(i), x, y - hh, { size: base * 0.026, weight: 700 });
      });

      // 구호: 가위 · 바위 · 보!
      if (state === 'count') {
        const k = Math.min(2, Math.floor((t - t0) / BEAT));
        const ph = Math.min(1, ((t - t0) - k * BEAT) / 0.22);
        const sn = snap(ph);
        label(ctx, WORDS[k], cx, vsFriend ? cy : lowY, {
          size: base * (k === 2 ? 0.15 : 0.11) * (0.6 + sn * 0.4), color: k === 2 ? C.accent : C.white, big: true,
        });
      } else if (state === 'wait') {
        const msg = vsFriend
          ? (!ps[0] && !ps[1] ? '두 사람이 한 손씩 보여 주세요' : !ps[0] ? '왼쪽 사람 손을 보여 주세요' : !ps[1] ? '오른쪽 사람 손을 보여 주세요' : '준비!')
          : (ps[0] ? '준비!' : '손을 보여 주면 시작해요');
        label(ctx, msg, cx, vsFriend ? cy : lowY, { size: base * 0.045, weight: 800, alpha: 0.95 });
      }

      // 결과
      if (result && state !== 'count') {
        const k = Math.min(1, (t - result.t) / 0.3);
        const sn = snap(k);
        let text, color = C.white;
        if (result.win === -1) text = '비겼어요!';
        else if (vsFriend) { text = `${sideName(result.win)} 승!`; color = C.accent; }
        else if (result.win === 0) { text = '이겼어요!'; color = C.accent; }
        else text = '졌어요';
        if (vsFriend) {
          label(ctx, `${HANDS[result.a].e}  vs  ${HANDS[result.b].e}`, cx, cy - base * 0.1, { size: base * 0.12 * sn });
          label(ctx, text, cx, cy + base * 0.07, { size: base * 0.075 * sn, color, big: true });
        } else {
          label(ctx, text, cx, lowY - base * 0.04, { size: base * 0.075 * (0.5 + sn * 0.5), color, big: true });
          label(ctx, `나 ${HANDS[result.a].e}  ·  컴퓨터 ${HANDS[result.b].e}`, cx, lowY + base * 0.035, { size: base * 0.03, weight: 700, alpha: k });
        }
      }

      // 이긴 순간 터지는 조각 (진짜 사건 때만)
      ctx.save();
      for (const p of parts) {
        p.life -= dt;
        p.vy += 700 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, p.life / 0.9);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r * 1.6);
      }
      ctx.restore();
      parts = parts.filter((p) => p.life > 0);
    },
  };
}
