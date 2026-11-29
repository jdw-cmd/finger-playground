// 손가락 놀이터 — 화면 뼈대
// 첫 화면(쇼츠 한 편) → 놀이 고르기(@윤우아빠 채널) → 놀이 화면(오른쪽 버튼 줄, 왼쪽 아래 설명).
// 모든 버튼은 마우스·터치로 눌러도 되고, 검지로 잠깐 가리켜도 눌린다.

import { HandTracker, fingerColor, BONES, IS_MOBILE } from './hands.js';
import { FaceTracker } from './face.js';
import { sfx } from './audio.js';
import { C, FONT } from './ui.js';
import { PERF, mark, lap, tickPerf, takePerf } from './perf.js';
import { createMagicMode } from './modes/magic.js';
import { createBubbleMode } from './modes/bubbles.js';
import { createDrawMode } from './modes/draw.js';
import { createToyMode } from './modes/toy3d.js';
import { createFruitMode } from './modes/fruit.js';
import { createPianoMode } from './modes/piano.js';
import { createSpaceMode } from './modes/space.js';
import { createArMode } from './modes/ar.js';
import { createRpsMode } from './modes/rps.js';
import { createMoleMode } from './modes/mole.js';
import { createWordsMode } from './modes/words.js';
import { createRhythmMode } from './modes/rhythm.js';
import { createSlashMode } from './modes/slash.js';

const $ = (s) => document.querySelector(s);
const els = {
  stage: $('#stage'), cam: $('#cam'), three: $('#three'), mol: $('#mol'), space: $('#space'), slash: $('#slash'), paint: $('#paint'),
  fx: $('#fx'), cursor: $('#cursor'),
  top: $('#top'), back: $('#back'), rec: $('#rec'), score: $('#score'),
  side: $('#side'), rail: $('#rail'), dock: $('#dock'), tools: $('#tools'), title: $('#title'), hint: $('#hint'),
  progress: $('#progress'), cheer: $('#cheer'), countdown: $('#countdown'), flash: $('#flash'),
  menu: $('#menu'), tabs: $('#tabs'), grid: $('#grid'), count: $('#count'), menuShare: $('#menu-share'),
  start: $('#start'), startFx: $('#start-fx'), go: $('#go'), goDemo: $('#go-demo'), status: $('#status'), share: $('#share'),
};

const app = {
  W: 0, H: 0, dpr: 1, t: 0,
  fx: els.fx.getContext('2d'),
  paint: els.paint.getContext('2d'),
  els, sfx,
  tracker: null,
  face: null,
  mode: null,
  demo: false,
  // 버튼에 가리지 않는 놀이 자리 (화면 가장자리에서 얼마나 떨어져야 하는지)
  safe: { top: 80, right: 84, bottom: 170, left: 0, railTop: 400 },
  setHint, setScore, setTools, setSide, cheer, setCamera, setProgress,
};

// ── 놀이 목록 ───────────────────────────────────────────
const CATS = [
  { id: 'game', name: '게임', color: C.coral },
  { id: 'learn', name: '배우기', color: C.blue },
  { id: 'play', name: '놀이', color: C.violet },
];
const LIST = [
  { mode: createFruitMode(), cat: 'game' },
  { mode: createBubbleMode(), cat: 'game' },
  { mode: createRpsMode(), cat: 'game', isNew: true },
  { mode: createRhythmMode(), cat: 'game', isNew: true },
  { mode: createSlashMode(), cat: 'game', isNew: true },
  { mode: createMoleMode(), cat: 'learn', isNew: true },
  { mode: createWordsMode(), cat: 'learn', isNew: true },
  { mode: createToyMode('mol'), cat: 'learn' },
  { mode: createSpaceMode(), cat: 'learn' },
  { mode: createMagicMode(), cat: 'play' },
  { mode: createDrawMode(), cat: 'play' },
  { mode: createPianoMode(), cat: 'play' },
  { mode: createToyMode(), cat: 'play' },
  { mode: createArMode(), cat: 'play' },
];
const modes = LIST.map((x) => x.mode);

// ── 저장 (이 기기에만) ──────────────────────────────────
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(`finger-toy:${k}`)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`finger-toy:${k}`, JSON.stringify(v)); } catch { /* 저장소를 못 쓰면 이번만 기억한다 */ } },
};

// ── 선 아이콘 (24칸, 2px 선) ────────────────────────────
const ICON = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6H8l1.5-2h5L16 6h1.5A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.5"/>',
  record: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor" stroke="none"/>',
  sound: '<path d="M4 9.5h3l5-4v13l-5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.6 7.6 0 0 1 0 11"/>',
  mute: '<path d="M4 9.5h3l5-4v13l-5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.7"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/>',
  flip: '<path d="M4.5 11a7.5 7.5 0 0 1 13-4.2L19.5 9"/><path d="M19.5 4.5V9H15"/><path d="M19.5 13a7.5 7.5 0 0 1-13 4.2L4.5 15"/><path d="M4.5 19.5V15H9"/>',
  share: '<path d="M12 4v11"/><path d="M8 8l4-4 4 4"/><path d="M6 13v5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-5"/>',
  point: '<path d="M9.5 12V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M12.5 10.5V9.8a1.5 1.5 0 0 1 3 0v1.5"/><path d="M15.5 11.2a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6H12a6 6 0 0 1-5-2.6l-2.2-3.2a1.5 1.5 0 0 1 2.4-1.8L9.5 15"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2.2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[name] || ''}</svg>`;
function setIcon(btn, name) { const s = btn.querySelector('.ico'); if (s) s.innerHTML = svg(name); }
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = svg(el.dataset.icon);

// ── 놀이 방법 (스토리처럼 한 장씩) ───────────────────────
const GUIDES = {
  basic: {
    title: '손가락 놀이터',
    ok: '알겠어요!',
    steps: [
      ['📱', '휴대폰이나 컴퓨터를 <b>세워 두고</b>, 한두 걸음 뒤에서 손을 보여 줘요.'],
      ['☝️', '버튼은 <b>검지로 1초쯤 가리키면</b> 눌려요. 버튼 아래 줄이 다 차면 눌린 거예요.'],
      ['🤏', '<b>집기</b>는 엄지와 검지 끝을 붙이는 거예요. 어려우면 <b>한 손만</b> 써도 괜찮아요.'],
    ],
  },
  magic: { steps: [
    ['🖐️', '손을 펴고 <b>흔들면</b> 손가락 끝에서 빛이 나와요.'],
    ['👏', '두 손으로 <b>손뼉</b>을 치면 불꽃놀이가 터져요.'],
    ['🦾', '한 손은 펴고, 다른 손 <b>주먹을 갖다 대면</b> 강철 슈트가 채워져요.'],
  ] },
  bubbles: { steps: [
    ['☝️', '<b>검지 하나</b>로 방울을 콕 찔러 터뜨려요.'],
    ['💣', '폭탄 방울은 건드리면 점수가 깎여요. 피해요!'],
  ] },
  fruit: { steps: [
    ['☝️', '<b>검지</b>를 휙! 빠르게 그으면 과일이 잘려요. 폭탄은 피해요.'],
    ['😮', '얼굴이 보이면 <b>입을 크게 벌려</b> 받아먹어요. 보너스 타임의 <b>거대한 과일</b>은 여러 번 그어요.'],
    ['👤', '<b>이름</b>을 넣고 <b>60초 도전</b>을 하면 기록이 남아요.'],
  ] },
  rps: { steps: [
    ['✊', '<b>주먹</b>은 바위, <b>검지·중지</b>는 가위, <b>손바닥</b>은 보예요.'],
    ['👋', '손을 보여 주면 저절로 "가위, 바위, <b>보!</b>"가 시작돼요. 보! 할 때 손 모양을 내요.'],
    ['🧑‍🤝‍🧑', '<b>친구랑</b>을 고르면 왼쪽 사람과 오른쪽 사람이 겨뤄요. 먼저 3번 이기면 승리!'],
  ] },
  rhythm: { steps: [
    ['🎵', '왼쪽에서 <b>노래</b>를 고르고 <b>시작</b>을 가리켜요.'],
    ['⭕', '바깥 고리가 줄어들어 동그라미에 <b>딱 닿을 때</b> 검지로 콕!'],
    ['🌈', '동그라미 색과 글자는 <b>계이름</b>이에요. 잘 맞히면 노래가 완성돼요.'],
  ] },
  slash: { steps: [
    ['🎶', '왼쪽에서 <b>노래</b>를 고르고 <b>시작</b>을 가리켜요. 하나 둘 셋 넷!'],
    ['⚡', '날아온 보석이 <b>동그라미에 닿는 순간</b> 검지를 <b>휙!</b> 그어 베어요.'],
    ['💣', '<b>폭탄</b>은 베지 말고 피해요. 잇달아 베면 콤보 점수가 올라요.'],
  ] },
  mole: { steps: [
    ['🔢', '위에 나온 <b>문제의 답</b>을 생각해요.'],
    ['🔨', '답을 든 두더지를 <b>검지로 콩</b> 때려요. 틀려도 괜찮아요.'],
    ['🎯', '<b>문제</b> 버튼을 가리키면 구구단·덧셈뺄셈·나눗셈이 바뀌어요. 10문제가 한 판이에요.'],
  ] },
  words: { steps: [
    ['🍎', '그림과 뜻을 보고 <b>영어 단어</b>를 떠올려요.'],
    ['🫧', '알파벳 방울을 <b>순서대로</b> 검지로 눌러요.'],
    ['🔊', '다 만들면 <b>발음</b>을 들려줘요. 막히면 다음 글자가 반짝여요.'],
  ] },
  piano: { steps: [
    ['🖐️', '손가락을 편 채로 <b>건반 위에 올리면</b> 소리가 나요.'],
    ['🎵', '노래를 고르면 <b>빛나는 건반</b>을 차례로 누르면 돼요.'],
    ['☝️', '어려우면 <b>검지 하나</b>로만 쳐도 돼요.'],
  ] },
  draw: { steps: [
    ['🤏', '엄지와 검지를 <b>붙인 채 움직이면</b> 선이 그려져요. 떼면 멈춰요.'],
    ['🎨', '왼쪽 색은 <b>검지로 가리켜</b> 골라요. 손을 <b>가까이·멀리</b> 하면 입체가 돼요.'],
    ['🔄', '<b>돌려 보기</b>를 누르고 집어서 움직이면 그림이 돌아가요.'],
  ] },
  toy: { steps: [
    ['🤏', '<b>한 손으로 집고</b> 움직이면 장난감이 돌아가요.'],
    ['🙌', '두 손으로 집고 <b>벌리면 커지고</b> 모으면 작아져요. 어려우면 한 손만 써요.'],
    ['✊', '로켓일 때 <b>두 주먹을 꽉</b> 쥐면 로켓이 날아가요!'],
  ] },
  mol: { steps: [
    ['☝️', '왼쪽 목록에서 보고 싶은 <b>분자를 가리켜</b> 골라요.'],
    ['🤏', '<b>집고 움직이면</b> 분자가 돌아가요.'],
    ['💥', '<b>분해하기</b>를 누르면 원자가 흩어져요.'],
  ] },
  space: { steps: [
    ['🚀', '아래 버튼으로 <b>다음 행성</b>으로 날아가요.'],
    ['🤏', '<b>집고 움직이면</b> 우주를 돌려 볼 수 있어요.'],
    ['🙌', '두 손으로 집고 벌리면 가까이 다가가요. (안 해도 괜찮아요)'],
  ] },
  ar: { steps: [
    ['📱', '휴대폰 카메라를 <b>바닥 쪽으로</b> 비춰요.'],
    ['🧍', '작은 사람들이 나타나서 걸어 다녀요.'],
    ['☝️', '손가락을 카메라 앞에 내밀거나 <b>화면을 톡</b> 누르면 넘어지거나 도망쳐요.'],
  ] },
};
const STEP_MS = 4600;
let seen = store.get('guides', []);
let guideEl = null;

function closeGuide() { guideEl?._stop?.(); guideEl?.remove(); guideEl = null; }

// id: 'basic' 또는 놀이 id. then: 닫은 뒤 이어서 할 일
function showGuide(id, then) {
  const g = GUIDES[id];
  if (!g) { then?.(); return; }
  closeGuide();
  const m = modes.find((x) => x.id === id);
  const steps = g.steps.slice(0, 3); // 언제나 세 장 이하 (마우스 연습 방법은 아래 설명에 나온다)
  // 놀이 방법은 그 놀이 썸네일의 색이 펼쳐진 것처럼 보인다 (첫 안내는 배우기 색)
  const cat = CATS.find((c) => c.id === LIST.find((x) => x.mode.id === id)?.cat);
  const color = cat ? cat.color : C.blue;
  const el = document.createElement('div');
  el.id = 'guide';
  el.innerHTML = `<div class="story" role="dialog" aria-label="놀이 방법" style="--story: ${color}">
    <div class="bars">${steps.map(() => '<i><b></b></i>').join('')}</div>
    <p class="who"><span class="avatar" aria-hidden="true">${m ? m.emoji : '🖐️'}</span><span>${g.title || m.name}</span><span>놀이 방법</span></p>
    <div class="slide"></div>
    <div class="row"></div>
  </div>`;
  const bars = [...el.querySelectorAll('.bars b')];
  const slide = el.querySelector('.slide');
  let i = -1, timer = 0;
  const done = () => {
    if (!seen.includes(id)) { seen.push(id); store.set('guides', seen); }
    closeGuide();
    then?.();
  };
  const next = makeBtn({ label: '다음', time: 0.8, onClick: () => go(i + 1) });
  const ok = makeBtn({ label: g.ok || '시작!', cls: 'active', time: 1.0, onClick: done });
  el.querySelector('.row').append(next, ok);
  function go(k) {
    if (k >= steps.length) return;
    i = k;
    clearTimeout(timer);
    bars.forEach((b, j) => { b.style.transition = 'none'; b.style.transform = `scaleX(${j < i ? 1 : 0})`; });
    void bars[i].offsetWidth;
    bars[i].style.transition = `transform ${STEP_MS}ms linear`;
    bars[i].style.transform = 'scaleX(1)';
    slide.innerHTML = `<div class="big" aria-hidden="true">${steps[i][0]}</div><p>${steps[i][1]}</p>`;
    slide.classList.remove('in'); void slide.offsetWidth; slide.classList.add('in');
    const last = i === steps.length - 1;
    next.hidden = last;
    if (!last) timer = setTimeout(() => go(i + 1), STEP_MS);
  }
  el._stop = () => clearTimeout(timer);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  guideEl = el;
  els.stage.appendChild(el);
  go(0);
}

// ── 버튼 만들기 ─────────────────────────────────────────
function makeBtn({ emoji = '', icon = '', label = '', onClick, time = 0.9, cls = '', color, bg, title, extra = '' }) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn dwell ${cls}`.trim();
  b.innerHTML = (icon ? `<span class="ico">${svg(icon)}</span>` : '')
    + (emoji ? `<span class="emo" aria-hidden="true">${emoji}</span>` : '')
    + (label ? `<span class="lbl">${label}</span>` : '')
    + (/\b(circle|swatch)\b/.test(cls) ? '<span class="ring"></span>' : '')
    + extra;
  if (title || !label) b.setAttribute('aria-label', title || label || emoji);
  if (color) b.style.setProperty('--accent', color);
  if (bg) b.style.background = bg;
  else if (color && /\bswatch\b/.test(cls)) b.style.background = color;
  b._dwell = { p: 0, lock: false, time, last: 0 };
  b.addEventListener('click', () => {
    const now = performance.now();
    if (now - b._dwell.last < 450) return;
    b._dwell.last = now;
    b._dwell.p = 0;
    b._dwell.lock = true;
    b.classList.remove('snap'); void b.offsetWidth; b.classList.add('snap');
    sfx.click();
    onClick(b);
  });
  return b;
}

function fill(container, defs) {
  container.replaceChildren();
  const btns = defs.map((d) => {
    const b = makeBtn(d);
    container.appendChild(b);
    return b;
  });
  layout();
  return btns;
}
function setTools(defs) { return fill(els.tools, defs.map((d) => ({ ...d }))); }
function setSide(defs) { return fill(els.side, defs); }

// 지금 손가락이 누를 수 있는 버튼: 맨 위에 열린 창 안의 것만
function dwellScope() {
  if (guideEl) return guideEl;
  if (!els.menu.hidden) return els.menu;
  return document;
}

// 검지로 가리키면 진행 막대가 차오르고, 다 차면 누른다. 손가락 끝 목록을 돌려준다(커서용).
function updateDwell(hands, dt) {
  const tips = [];
  for (const h of hands) if (!h.stale) tips.push({ x: h.pts[8].x, y: h.pts[8].y, pinch: h.pinch, over: false });
  const scope = dwellScope();
  // 자리를 모두 읽은 뒤에 한꺼번에 쓴다 (읽기·쓰기를 섞으면 버튼마다 화면 배치를 다시 계산한다)
  const list = [];
  const pad = 6;
  for (const el of document.querySelectorAll('.dwell')) {
    let inside = false;
    if (tips.length && (scope === document ? !el.closest('#menu, #guide') : scope.contains(el))) {
      const r = el.getBoundingClientRect();
      if (r.width) {
        for (const p of tips) {
          if (p.pinch) continue;
          if (p.x > r.left - pad && p.x < r.right + pad && p.y > r.top - pad && p.y < r.bottom + pad) { inside = true; p.over = true; }
        }
      }
    }
    list.push(el, inside);
  }
  const pressed = [];
  for (let i = 0; i < list.length; i += 2) {
    const el = list[i], inside = list[i + 1], d = el._dwell;
    if (inside && !d.lock) {
      d.p += dt / d.time;
      if (d.p >= 1) { pressed.push(el); d.p = 0; }
    } else if (!inside) {
      d.p = Math.max(0, d.p - dt * 3);
      d.lock = false;
    }
    // 바뀐 것만 쓴다
    const v = d.p.toFixed(3);
    if (d.shown !== v) { d.shown = v; el.style.setProperty('--p', v); }
    if (d.hover !== inside) { d.hover = inside; el.classList.toggle('hover', inside); }
  }
  // 앞선 버튼이 화면을 바꿨으면 가려진 버튼은 누르지 않는다
  for (const el of pressed) {
    const now = dwellScope();
    if (el.isConnected && el.getClientRects().length && (now === document ? !el.closest('#menu, #guide') : now.contains(el))) el.click();
  }
  return tips;
}

// ── 아래 설명, 점수, 응원, 진행 막대 ─────────────────────
let hintTimer = 0;
function baseHint() {
  const m = app.mode;
  return m ? (app.demo && m.demoHint ? m.demoHint : m.hint) : '';
}
// text를 seconds초 동안 보여 준 뒤 놀이 설명으로 돌아간다 (0이면 계속, ''이면 바로 돌아감)
function setHint(text, seconds = 6) {
  clearTimeout(hintTimer);
  const show = text || baseHint();
  if (els.hint.textContent !== show) {
    els.hint.textContent = show;
    els.hint.classList.remove('swap'); void els.hint.offsetWidth; els.hint.classList.add('swap');
  }
  if (text && seconds) hintTimer = setTimeout(() => setHint(''), seconds * 1000);
}

// 점수: 숫자는 자리가 고정된 칸에서 바뀐 자리만 한 칸씩 굴러간다
let lastScore = '';
const esc = (t) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function setScore(text) {
  text = String(text ?? '');
  const prev = [...lastScore];
  const chars = [...text];
  lastScore = text;
  els.score.innerHTML = chars.map((ch, i) => (/\d/.test(ch)
    ? `<span class="d${prev[i] !== ch ? ' roll' : ''}"><i>${ch}</i></span>`
    : esc(ch))).join('');
}

function cheer(text) {
  els.cheer.textContent = text;
  els.cheer.classList.remove('show');
  void els.cheer.offsetWidth;
  els.cheer.classList.add('show');
}

function setProgress(v) {
  if (v == null) { els.progress.hidden = true; return; }
  els.progress.hidden = false;
  els.progress.style.setProperty('--v', Math.max(0, Math.min(1, v)).toFixed(4));
}

// ── 화면 배치: 버튼에 가리지 않는 놀이 자리를 잰다 ───────
function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  const home = document.body.classList.contains('home');
  const topB = els.top.getBoundingClientRect().bottom;
  const dockT = home ? H : els.dock.getBoundingClientRect().top;
  const rail = els.rail.getBoundingClientRect();
  // 목록이 여러 열로 나뉘어도 맨 오른쪽 버튼까지 피한다
  const side = els.side.childElementCount
    ? { right: Math.max(...[...els.side.children].map((k) => k.getBoundingClientRect().right)), width: 1 }
    : null;
  app.safe = {
    top: Math.round(topB + 8),
    bottom: Math.round(H - dockT + 8),
    right: rail.width ? Math.round(W - rail.left + 6) : 0,
    left: side && side.width ? Math.round(side.right + 8) : 0,
    railTop: rail.height ? Math.round(rail.top - 8) : H,
  };
  els.stage.style.setProperty('--hud-top', `${app.safe.top + 4}px`);
  els.stage.style.setProperty('--hud-bottom', `${app.safe.bottom + 4}px`);
  if (!els.menu.hidden) sizeGrid();
}
if (window.ResizeObserver) {
  const ro = new ResizeObserver(() => layout());
  for (const el of [els.top, els.dock, els.rail]) ro.observe(el);
}

// ── 카메라 앞뒤 바꾸기 (휴대폰) ──────────────────────────
let camWanted = 'user';
let camBusy = Promise.resolve();
function setCamera(facing) {
  if (app.demo || !app.tracker) return camBusy;
  camWanted = facing;
  camBusy = camBusy.then(async () => {
    const tr = app.tracker;
    if (camWanted !== facing || tr.wanted === facing) return;
    tr.wanted = facing;
    try {
      await tr.initCamera(facing);
    } catch (err) {
      console.error(err);
      setHint('카메라를 바꾸지 못했어요', 4);
      try { await tr.initCamera(tr.facing); } catch { /* 다음에 다시 시도한다 */ }
    }
    app.face.mirror = tr.mirror;
    document.body.classList.toggle('rear', !tr.mirror);
  });
  return camBusy;
}

// ── 놀이 고르기: @윤우아빠 채널 ──────────────────────────
let tab = store.get('tab', 'game');
let tabBtns = [];

function openMenu() {
  closeGuide();
  if (app.mode) { app.mode.exit(app); app.mode = null; }
  setTools([]); setSide([]); setScore(''); setProgress(null);
  els.title.textContent = '';
  document.body.classList.add('home');
  els.menu.hidden = false;
  els.menu.classList.remove('in'); void els.menu.offsetWidth; els.menu.classList.add('in');
  els.count.textContent = String(modes.length);
  renderTabs();
  renderGrid();
}

function closeMenu() {
  els.menu.hidden = true;
  document.body.classList.remove('home');
}

function renderTabs() {
  tabBtns = fill(els.tabs, CATS.map((c) => ({
    label: `${c.name}<span class="n">${LIST.filter((x) => x.cat === c.id).length}</span>`,
    cls: `tab${c.id === tab ? ' active' : ''}`, time: 0.7, title: c.name,
    onClick: () => { tab = c.id; store.set('tab', tab); renderTabs(); renderGrid(); },
  })));
}

function renderGrid() {
  const cat = CATS.find((c) => c.id === tab) || CATS[0];
  const items = LIST.filter((x) => x.cat === cat.id);
  const tiles = fill(els.grid, items.map(({ mode, isNew }) => ({
    emoji: mode.emoji, label: mode.name, cls: 'tile', time: 1.0, title: mode.name,
    extra: `${isNew ? '<span class="new">NEW</span>' : ''}<span class="bar"></span>`,
    onClick: (b) => {
      b.classList.add('open');
      sfx.whoosh();
      setTimeout(() => setMode(mode.id), 170);
    },
  })));
  tiles.forEach((b) => b.style.setProperty('--c', cat.color));
  sizeGrid();
}

// 썸네일(9:16)을 남은 자리에 가장 크게 놓고, 채널 머리와 탭이 썸네일 줄과 같은 폭이 되게 맞춘다
function sizeGrid() {
  const n = els.grid.childElementCount;
  if (!n) return;
  const sheet = els.menu.querySelector('.sheet');
  const pad = 36;
  const maxW = Math.min(1600, window.innerWidth) - pad;
  const availH = els.grid.getBoundingClientRect().height;
  const gap = 12;
  const cand = [];
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    let w = (maxW - gap * (cols - 1)) / cols;
    let h = w * 16 / 9;
    const maxH = (availH - gap * (rows - 1)) / rows;
    if (h > maxH) { h = maxH; w = h * 9 / 16; }
    cand.push({ cols, w, h, full: n % cols === 0 });
  }
  // 가장 큰 크기에 가까운 배치 중에서, 마지막 줄이 비지 않는 배치를 먼저 고른다
  const top = Math.max(...cand.map((c) => c.w));
  const near = cand.filter((c) => c.w >= top * 0.96);
  const best = near.filter((c) => c.full).sort((a, b) => b.cols - a.cols)[0] || near.sort((a, b) => b.w - a.w)[0];
  const st = els.grid.style;
  st.setProperty('--cols', best.cols);
  st.setProperty('--tile-w', `${Math.floor(best.w)}px`);
  st.setProperty('--tile-h', `${Math.floor(best.h)}px`);
  const gridW = best.cols * Math.floor(best.w) + gap * (best.cols - 1);
  sheet.style.width = `${Math.min(window.innerWidth, Math.max(gridW + pad, Math.min(window.innerWidth, 520)))}px`;
}

// ── 놀이 들어가기 ───────────────────────────────────────
function setMode(id) {
  closeMenu();
  closeGuide();
  if (app.mode?.id === id) return;
  app.mode?.exit(app);
  setTools([]); setSide([]); setScore(''); setProgress(null);
  const m = modes.find((x) => x.id === id);
  app.mode = m;
  els.title.textContent = `${m.emoji} ${m.name}`;
  layout();
  m.enter(app);
  setHint('');
  noHandT = 0;
  if (!seen.includes(id)) showGuide(id);
}

// ── 위 줄과 오른쪽 버튼 줄 ──────────────────────────────
function buildHud() {
  fill(els.back, [{ icon: 'back', cls: 'circle', title: '놀이 고르기', time: 0.9, onClick: openMenu }]);
  fill(els.rail, [
    { icon: 'camera', label: '사진', cls: 'rail', title: '사진 찍기', time: 1.1, onClick: takePhoto },
    { icon: 'record', label: '녹화', cls: 'rail', title: '동영상 찍기', time: 1.1, onClick: toggleRecord },
    {
      icon: sfx.muted ? 'mute' : 'sound', label: '소리', cls: 'rail', title: '소리 켜기/끄기', time: 1.1,
      onClick: (b) => { sfx.setMuted(!sfx.muted); setIcon(b, sfx.muted ? 'mute' : 'sound'); },
    },
    { icon: 'help', label: '방법', cls: 'rail', title: '놀이 방법 보기', time: 1.0, onClick: () => (guideEl ? closeGuide() : showGuide(app.mode?.id || 'basic')) },
    ...(IS_MOBILE && !app.demo ? [{
      icon: 'flip', label: '카메라', cls: 'rail', title: '카메라 앞뒤 바꾸기', time: 1.3,
      onClick: () => setCamera(app.tracker.facing === 'user' ? 'environment' : 'user'),
    }] : []),
  ]);
  if (location.protocol === 'https:') {
    fill(els.menuShare, [{ icon: 'share', label: '친구에게 보내기', title: '친구에게 링크 보내기', time: 1.1, onClick: share }]);
  }
}

// ── 손 그리기 (놀이 화면) ───────────────────────────────
function drawHands(ctx, hands) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const h of hands) {
    const a = h.stale ? 0.4 : 1;
    ctx.globalAlpha = 0.34 * a;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(2, h.size * 0.03);
    ctx.beginPath();
    for (const [i, j] of BONES) {
      ctx.moveTo(h.pts[i].x, h.pts[i].y);
      ctx.lineTo(h.pts[j].x, h.pts[j].y);
    }
    ctx.stroke();
    const r = Math.max(6, h.size * 0.1);
    const active = app.mode?.fingers;
    for (let f = 0; f < 5; f++) {
      if (active && !active.includes(f)) continue;
      const p = h.tips[f];
      ctx.fillStyle = fingerColor(h.slot, f);
      ctx.globalAlpha = 0.25 * a;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 1.8, 0, 7); ctx.fill();
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.globalAlpha = 0.9 * a;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.36, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

// 버튼 위에서도 보이는 검지 커서 (맨 위 층)
const curCtx = els.cursor.getContext('2d');
let curDrawn = false;
function drawCursor(tips) {
  const g = curCtx;
  const overlay = !els.menu.hidden || guideEl;
  const show = els.start.hidden && tips.some((p) => overlay || p.over);
  if (!show && !curDrawn) return; // 그릴 것도 지울 것도 없다
  g.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
  g.clearRect(0, 0, app.W, app.H);
  curDrawn = show;
  if (!show) return;
  for (const p of tips) {
    if (!overlay && !p.over) continue; // 놀이 중에는 버튼 위에 있을 때만
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 2;
    g.lineWidth = 3;
    g.strokeStyle = p.pinch ? 'rgba(255,255,255,0.5)' : '#fff';
    g.beginPath(); g.arc(p.x, p.y, 15, 0, 7); g.stroke();
    g.fillStyle = p.over ? C.accent : 'rgba(255,255,255,0.85)';
    g.beginPath(); g.arc(p.x, p.y, p.over ? 7 : 4, 0, 7); g.fill();
    g.restore();
  }
}

// ── 화면 한 장으로 합치기 (사진·녹화 대체용) ─────────────
function compose(g, w, h) {
  const v = els.cam;
  if (!app.demo && v.videoWidth) {
    const s = Math.max(w / v.videoWidth, h / v.videoHeight);
    const dw = v.videoWidth * s, dh = v.videoHeight * s;
    g.save();
    g.filter = 'brightness(0.82) saturate(1.1)';
    if (app.tracker.mirror) { g.translate(w, 0); g.scale(-1, 1); }
    g.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
    g.restore();
  } else {
    g.fillStyle = C.ink;
    g.fillRect(0, 0, w, h);
  }
  if (!els.space.hidden) { g.fillStyle = 'rgba(5, 6, 22, 0.86)'; g.fillRect(0, 0, w, h); }
  for (const layer of [els.three, els.mol, els.space, els.slash, els.paint, els.fx]) {
    if (!layer.hidden && layer.width) g.drawImage(layer, 0, 0, w, h);
  }
  // 영상 워터마크처럼 만든 사람을 남긴다
  const s = Math.max(15, Math.min(w, h) * 0.03);
  g.save();
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  g.shadowColor = 'rgba(5,5,10,0.6)';
  g.shadowBlur = s * 0.5;
  g.shadowOffsetY = 1;
  g.fillStyle = '#fff';
  g.font = `800 ${Math.round(s)}px ${FONT}`;
  g.fillText('@윤우아빠', w - s, h - s * 0.8);
  g.font = `600 ${Math.round(s * 0.72)}px ${FONT}`;
  g.globalAlpha = 0.85;
  g.fillText('윤우 아빠가 만든 손가락 놀이터', w - s, h - s * 2.05);
  g.restore();
}

function download(blob, ext) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `손가락놀이터-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ── 동영상 찍기 (화면 그대로 + 마이크 말소리) ───────────
const REC_MAX_SECONDS = 180;
let rec = null; // { recorder, t0, btn, canvas?, g? }
let recStarting = false;

async function captureScreen() {
  if (!navigator.mediaDevices?.getDisplayMedia) return null;
  return navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30, width: { max: 1920 }, height: { max: 1920 } },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  });
}

async function captureMic() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  } catch (err) {
    console.warn(err);
    return null;
  }
}

async function toggleRecord(btn) {
  if (rec) { rec.recorder.stop(); return; }
  if (recStarting) return;
  if (!window.MediaRecorder) { setHint('이 브라우저에서는 동영상을 찍을 수 없어요', 5); return; }
  recStarting = true;
  try {
    // 화면 고르기 창은 마우스·터치로 직접 눌렀을 때만 뜬다. 그래서 화면을 먼저, 마이크를 나중에 받는다.
    let screen = null;
    try {
      screen = await captureScreen();
    } catch (err) {
      console.warn(err);
      setHint(err.name === 'InvalidStateError'
        ? '녹화는 마우스나 손으로 녹화 버튼을 직접 눌러서 시작해 주세요'
        : '화면 찍기를 취소했어요. 녹화를 누르고 "이 탭"을 허용해 주세요', 6);
      return;
    }
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* 무시 */ }
    const mic = await captureMic();
    let canvas = null, g = null, videoTracks;
    if (screen) {
      videoTracks = screen.getVideoTracks();
    } else {
      const k = Math.min(1, 1280 / Math.max(app.W, app.H));
      canvas = document.createElement('canvas');
      canvas.width = Math.round((app.W * k) / 2) * 2;
      canvas.height = Math.round((app.H * k) / 2) * 2;
      g = canvas.getContext('2d');
      compose(g, canvas.width, canvas.height);
      videoTracks = canvas.captureStream(30).getVideoTracks();
    }
    const stream = new MediaStream([...videoTracks, ...(mic?.getAudioTracks() || [])]);
    const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      .find((m) => MediaRecorder.isTypeSupported(m));
    let recorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 128_000 });
    } catch (err) {
      console.error(err);
      stopTracks();
      setHint('동영상 찍기를 시작하지 못했어요', 5);
      return;
    }
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = () => {
      stopTracks();
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 무시 */ }
      setIcon(btn, 'record');
      btn.classList.remove('active');
      els.rec.hidden = true;
      rec = null;
      if (!chunks.length) { setHint('찍힌 내용이 없어요. 다시 해 보세요', 4); return; }
      download(new Blob(chunks, { type: recorder.mimeType }), recorder.mimeType.includes('mp4') ? 'mp4' : 'webm');
      setHint('🎬 동영상을 내려받기 폴더에 담았어요', 5);
    };
    videoTracks[0].addEventListener('ended', () => { if (recorder.state !== 'inactive') recorder.stop(); });
    recorder.start(1000);
    rec = { recorder, canvas, g, t0: performance.now(), btn };
    setIcon(btn, 'stop');
    btn.classList.add('active');
    els.rec.hidden = false;
    setHint(mic
      ? '🎥 화면과 말소리를 찍는 중이에요. 같은 버튼을 한 번 더 누르면 멈춰요'
      : '🎥 찍는 중이에요 (마이크를 쓸 수 없어 소리는 빠져요). 같은 버튼을 누르면 멈춰요', 5);
  } finally {
    recStarting = false;
  }
}

function recordFrame(now) {
  const { g, canvas } = rec;
  if (g) compose(g, canvas.width, canvas.height);
  const sec = Math.floor((now - rec.t0) / 1000);
  els.rec.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  if (sec >= REC_MAX_SECONDS) rec.recorder.stop();
}

// ── 사진 찍기 ───────────────────────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shooting = false;

async function takePhoto() {
  if (shooting) return;
  shooting = true;
  for (const n of [3, 2, 1]) {
    els.countdown.textContent = n;
    els.countdown.classList.remove('tick');
    void els.countdown.offsetWidth;
    els.countdown.classList.add('tick');
    sfx.beep(n === 1 ? 1.5 : 1);
    await sleep(800);
  }
  els.countdown.textContent = '';
  els.flash.classList.remove('go');
  void els.flash.offsetWidth;
  els.flash.classList.add('go');
  sfx.shutter();
  const c = document.createElement('canvas');
  c.width = els.fx.width; c.height = els.fx.height;
  compose(c.getContext('2d'), c.width, c.height);
  c.toBlob((blob) => {
    if (!blob) return;
    download(blob, 'png');
    setHint('📸 찰칵! 사진을 내려받기 폴더에 담았어요', 4);
  }, 'image/png');
  shooting = false;
}

// ── 화면 크기 ───────────────────────────────────────────
function resize() {
  const W = window.innerWidth, H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  let keep = null;
  if (app.W && els.paint.width) {
    keep = document.createElement('canvas');
    keep.width = els.paint.width; keep.height = els.paint.height;
    keep.getContext('2d').drawImage(els.paint, 0, 0);
  }
  for (const c of [els.fx, els.paint, els.cursor]) {
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
  }
  app.paint.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (keep) app.paint.drawImage(keep, 0, 0, app.W, app.H);
  app.W = W; app.H = H; app.dpr = dpr;
  layout();
  app.mode?.resize?.(app);
}

// ── 매 프레임 ───────────────────────────────────────────
let last = 0;
let noHandT = 0;
let noHandShown = false;

function frame(now) {
  step(now);
  requestAnimationFrame(frame);
}
if (PERF) window.__perf = { app, step, takePerf };

function step(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  app.t = now / 1000;

  let m = mark();
  const hands = app.tracker.update(now, app.W, app.H);
  lap('손', m); m = mark();
  const tips = updateDwell(hands, dt);
  lap('버튼', m); m = mark();

  const ctx = app.fx;
  ctx.setTransform(app.dpr, 0, 0, app.dpr, 0, 0);
  ctx.clearRect(0, 0, app.W, app.H);
  app.mode?.update(app, hands, dt);
  lap('놀이', m); m = mark();
  drawHands(ctx, hands);
  drawCursor(tips);
  lap('손그림', m);
  tickPerf(now);
  if (rec) recordFrame(now);

  if (hands.length) {
    noHandT = 0;
    if (noHandShown) { noHandShown = false; setHint(''); }
  } else if (app.mode) {
    noHandT += dt;
    if (noHandT > 5 && !noHandShown) {
      noHandShown = true;
      setHint(app.demo ? '🖱️ 마우스를 화면 위에서 움직여 보세요' : '👋 손을 카메라에 보여 주세요', 0);
    }
  }
}

// ── 첫 화면: 손가락 빛 꼬리 (가만히 있으면 혼자 흐르고, 손·마우스를 대면 따라온다) ──
function startFx() {
  const c = els.startFx, g = c.getContext('2d');
  const colors = ['#FFFFFF', C.accent, C.coral, C.blue, C.violet];
  const trails = colors.map(() => []);
  const ptr = { x: 0, y: 0, t: -9 };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const onMove = (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = performance.now() / 1000; };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerdown', onMove);
  let W = 0, H = 0, dpr = 1;
  const size = () => {
    W = window.innerWidth; H = window.innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
  };
  size();
  window.addEventListener('resize', size);
  const LIFE = 1.7;
  function tick(nowMs) {
    if (els.start.hidden) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('resize', size);
      return;
    }
    const t = still ? 2.2 : nowMs / 1000;
    const follow = t - ptr.t < 1.8;
    const base = Math.min(W, H);
    const reach = base * 0.3;
    // 손바닥이 무대 전체를 크게 쓸고, 다섯 손가락 끝이 헤드라인 뒤로 긴 리본을 남긴다.
    // 혼자 흐를 때는 길을 시간으로 계산해 그리므로 화면이 느려도 리본이 끊기지 않는다.
    const tipAt = (tt, f, px, py) => {
      const x = px ?? W * (0.5 + 0.34 * Math.sin(tt * 0.46));
      const y = py ?? H * (0.48 + 0.17 * Math.sin(tt * 0.77 + 1.2));
      const a = -Math.PI / 2 + Math.sin(tt * 0.6) * 0.5 + (f - 2) * 0.42;
      const r = reach * (f === 0 ? 0.7 : 1 - Math.abs(f - 2) * 0.08);
      return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, t: tt };
    };
    colors.forEach((_, f) => {
      if (follow) {
        const tr = trails[f];
        tr.push(tipAt(t, f, ptr.x, ptr.y));
        while (tr.length && t - tr[0].t > LIFE) tr.shift();
      } else {
        const tr = [];
        for (let k = 0; k <= 40; k++) tr.push(tipAt(t - LIFE + (LIFE * k) / 40, f));
        trails[f] = tr;
      }
    });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    trails.forEach((tr, f) => {
      const n = tr.length;
      if (n < 2) return;
      for (const [width, alpha] of [[base * 0.08, 0.2], [base * 0.024, 0.95]]) {
        g.fillStyle = colors[f];
        g.globalAlpha = alpha;
        g.beginPath();
        const L = [], R = [];
        for (let j = 0; j < n; j++) {
          const p0 = tr[Math.max(0, j - 1)], p1 = tr[Math.min(n - 1, j + 1)];
          let dx = p1.x - p0.x, dy = p1.y - p0.y;
          const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
          const w = width * 0.5 * Math.max(0, 1 - (t - tr[j].t) / LIFE);
          L.push([tr[j].x - dy * w, tr[j].y + dx * w]);
          R.push([tr[j].x + dy * w, tr[j].y - dx * w]);
        }
        g.moveTo(L[0][0], L[0][1]);
        for (const p of L) g.lineTo(p[0], p[1]);
        for (let j = R.length - 1; j >= 0; j--) g.lineTo(R[j][0], R[j][1]);
        g.closePath();
        g.fill();
      }
      const head = tr[n - 1];
      g.globalAlpha = 1;
      g.beginPath(); g.arc(head.x, head.y, base * 0.014, 0, 7); g.fill();
    });
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    if (!still) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// ── 링크 보내기 ─────────────────────────────────────────
async function share() {
  const data = { title: '손가락 놀이터', text: '윤우 아빠가 만든 손가락 놀이터! 카메라 앞에서 손가락으로 놀아요', url: location.href.split('?')[0] };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); cheer('링크 복사!'); }
  } catch { /* 공유 창을 닫은 경우 */ }
}

// ── 시작 ────────────────────────────────────────────────
function explain(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return '카메라를 쓸 수 없어요. 주소창 옆 카메라 아이콘에서 "허용"으로 바꾼 뒤 다시 눌러 주세요.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return '카메라를 찾지 못했어요. 카메라가 연결되어 있는지 확인해 주세요.';
    case 'NotReadableError':
      return '다른 프로그램이 카메라를 쓰고 있어요. 화상회의 앱을 끄고 다시 눌러 주세요.';
    case 'NotSupportedError':
      return '이 브라우저에서는 카메라를 쓸 수 없어요. 크롬이나 사파리로 열어 주세요.';
    default:
      return '손 인식 프로그램을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.';
  }
}

let started = false;
async function start(demo) {
  if (started) return;
  els.go.disabled = true;
  els.goDemo.disabled = true;
  sfx.init();
  const tracker = new HandTracker(els.cam);
  const face = new FaceTracker(els.cam);
  try {
    if (demo) {
      tracker.startDemo();
      face.startDemo();
      document.body.classList.add('demo');
    } else {
      els.status.textContent = '카메라를 켜는 중…';
      await tracker.initCamera();
      els.status.textContent = '손 인식을 준비하는 중… (처음엔 조금 걸려요)';
      await tracker.initModel();
    }
  } catch (err) {
    console.error(err);
    els.cam.srcObject?.getTracks().forEach((t) => t.stop());
    els.cam.srcObject = null;
    els.status.textContent = explain(err);
    els.go.disabled = false;
    els.goDemo.disabled = false;
    return;
  }
  started = true;
  tracker.wanted = 'user';
  navigator.wakeLock?.request('screen').catch(() => {});
  app.tracker = tracker;
  app.face = face;
  app.demo = demo;
  els.status.textContent = '';
  els.start.classList.add('bye');
  setTimeout(() => { els.start.hidden = true; }, 480);
  buildHud();
  resize();
  openMenu();
  if (!seen.includes('basic')) showGuide('basic');
  (sfx.ready || Promise.resolve()).then(() => sfx.tada());
  last = performance.now();
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !started) return;
  if (guideEl) closeGuide();
  else if (app.mode) openMenu();
});
if (location.protocol === 'https:') {
  els.share.hidden = false;
  els.share.addEventListener('click', share);
}
window.addEventListener('resize', resize);
els.go.addEventListener('click', () => start(false));
els.goDemo.addEventListener('click', () => start(true));
document.body.classList.add('home');
startFx();
resize();
