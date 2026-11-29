// 화면 공통 모양: 글꼴, 색, 영상 위 글자 그리기.
// 버튼(CSS)과 놀이 화면(캔버스)이 같은 값을 쓰도록 한곳에 모아 둔다.

export const FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
// 큰 제목·숫자·응원에 쓰는 굵은 글씨 (숏폼 자막 느낌)
export const DISPLAY = '"Black Han Sans", "Pretendard Variable", Pretendard, "Apple SD Gothic Neo", sans-serif';

export const C = {
  ink: '#0D0D12',
  white: '#FFFFFF',
  accent: '#D7FF3A', // 살아 있는 상태 하나만 맡는 색: 가리키는 중, 선택, 정답
  coral: '#FF5440', // 게임
  blue: '#2F5BFF', // 배우기
  violet: '#8A5CFF', // 놀이
  bad: '#FF5440',
  shadow: 'rgba(5, 5, 10, 0.55)',
};

export const font = (px, weight = 800) => `${weight} ${Math.round(px)}px ${FONT}`;
export const display = (px) => `400 ${Math.round(px)}px ${DISPLAY}`;

// 그림자 진 글자는 그리기가 무거워서, 한 번 그린 글자를 그림으로 남겨 두고 다시 쓴다.
const words = new Map(); // 오래 안 쓴 것부터 버린다
let wordPx = 0;
const MAX_WORDS = 300, MAX_WORD_PX = 8e6;
function clearWords() { words.clear(); wordPx = 0; }
// 글꼴이 뒤늦게 도착하면 임시 글꼴로 그려 둔 글자를 버리고 새로 그린다
document.fonts?.addEventListener?.('loadingdone', clearWords);

function wordSprite(text, size, weight, color, big, scale) {
  const key = `${text}|${size}|${weight}|${color}|${big ? 1 : 0}|${scale}`;
  let w = words.get(key);
  if (w) { words.delete(key); words.set(key, w); return w; }
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const f = big ? display(size) : font(size, weight);
  g.font = f;
  const m = g.measureText(text);
  const blur = Math.max(6, size * 0.35);
  const pad = blur + size * 0.25;
  const asc = size * 1.2, desc = size * 0.6;
  c.width = Math.max(1, Math.ceil((m.width + pad * 2) * scale));
  c.height = Math.max(1, Math.ceil((asc + desc + pad * 2) * scale));
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.font = f;
  g.textBaseline = 'alphabetic';
  g.shadowColor = C.shadow;
  g.shadowBlur = blur * scale; // 그림자는 배율을 따르지 않으므로 직접 곱한다
  g.shadowOffsetY = Math.max(1, size * 0.05) * scale;
  g.fillStyle = color;
  g.fillText(text, pad, pad + asc);
  w = { c, pad, asc, width: m.width, w: c.width / scale, h: c.height / scale, px: c.width * c.height };
  words.set(key, w);
  wordPx += w.px;
  for (const [k, old] of words) {
    if (words.size <= MAX_WORDS && wordPx <= MAX_WORD_PX) break;
    if (k === key) break;
    words.delete(k);
    wordPx -= old.px;
  }
  return w;
}

// 글자 기준선 맞추기 값은 글꼴·굵기마다 한 번만 잰다 (middle 등을 alphabetic으로 바꾸는 값, 크기 1 기준)
const shifts = new Map();
function baseShift(ctx, baseline, weight, big) {
  if (baseline === 'alphabetic') return 0;
  const key = `${baseline}|${weight}|${big}`;
  let v = shifts.get(key);
  if (v === undefined) {
    ctx.save();
    ctx.font = big ? display(100) : font(100, weight);
    ctx.textBaseline = 'alphabetic';
    const a = ctx.measureText('가').actualBoundingBoxAscent;
    ctx.textBaseline = baseline;
    v = (a - ctx.measureText('가').actualBoundingBoxAscent) / 100;
    ctx.restore();
    shifts.set(key, v);
  }
  return v;
}
document.fonts?.addEventListener?.('loadingdone', () => shifts.clear());

// 카메라 영상 위에 흰 글자를 쓴다. 테두리 대신 부드러운 그림자로 어떤 배경에서도 읽히게 한다.
export function label(ctx, text, x, y, {
  size = 32, weight = 800, color = C.white, align = 'center', baseline = 'middle', alpha = 1, shadow = true, big = false,
} = {}) {
  if (!(size > 1) || alpha <= 0) return;
  text = String(text);
  if (!shadow) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = big ? display(size) : font(size, weight);
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
    return;
  }
  // 커졌다 작아지는 글자는 8%씩 나눈 크기로만 그려 두고 줄여 쓴다
  const step = Math.ceil(Math.log(Math.max(8, size)) / Math.log(1.08));
  const base = Math.round(1.08 ** step * 2) / 2;
  const tr = ctx.getTransform();
  const scale = Math.min(3, Math.max(1, Math.round(Math.hypot(tr.a, tr.b) * 4) / 4));
  const w = wordSprite(text, base, weight, color, big, scale);
  const k = size / base;
  const left = align === 'center' ? w.width / 2 : align === 'right' || align === 'end' ? w.width : 0;
  const top = w.pad + w.asc - baseShift(ctx, baseline, weight, big) * base;
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * Math.min(1, alpha);
  ctx.drawImage(w.c, x - (w.pad + left) * k, y - top * k, w.w * k, w.h * k);
  ctx.globalAlpha = before;
}

// 부드러운 그림자(네모 카드·동그라미)를 한 번만 그려 두고 늘려 쓴다
const softs = new Map();
export function softShadow(ctx, x, y, w, h, { round = false, alpha = 0.4 } = {}) {
  let c = softs.get(round);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    g.shadowColor = '#000';
    g.shadowBlur = 24;
    g.shadowOffsetX = 400; // 모양은 화면 밖에 두고 그림자만 남긴다
    g.beginPath();
    if (round) g.arc(80 - 400, 80, 50, 0, 7); else g.roundRect(30 - 400, 30, 100, 100, 18);
    g.fill();
    softs.set(round, c);
  }
  const before = ctx.globalAlpha;
  ctx.globalAlpha = before * alpha;
  ctx.drawImage(c, x - w * 0.8, y - h * 0.8, w * 1.6, h * 1.6);
  ctx.globalAlpha = before;
}

// 이모지는 한 번만 그려 두고 계속 다시 쓴다
const sprites = new Map();
export function emojiSprite(emoji, px = 160) {
  const key = `${emoji}|${px}`;
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = Math.round(px * 1.28);
    const g = c.getContext('2d');
    g.font = `${px}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(emoji, c.width / 2, c.height * 0.54);
    sprites.set(key, c);
  }
  return c;
}

export function drawEmoji(ctx, emoji, x, y, size, rot = 0) {
  const s = emojiSprite(emoji);
  const d = size * 1.28;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.drawImage(s, -d / 2, -d / 2, d, d);
  ctx.restore();
}

// "탁" 넘어가 살짝 튕기고 멈추는 움직임 (0→1). 화면 전환과 등장에 공통으로 쓴다.
export function snap(k) {
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  const c = 1.9;
  return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;
}

// 둥근 사각형 채우기
export function pill(ctx, x, y, w, h, r = h / 2) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
