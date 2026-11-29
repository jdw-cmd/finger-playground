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

// 카메라 영상 위에 흰 글자를 쓴다. 테두리 대신 부드러운 그림자로 어떤 배경에서도 읽히게 한다.
export function label(ctx, text, x, y, {
  size = 32, weight = 800, color = C.white, align = 'center', baseline = 'middle', alpha = 1, shadow = true, big = false,
} = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = big ? display(size) : font(size, weight);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (shadow) {
    ctx.shadowColor = C.shadow;
    ctx.shadowBlur = Math.max(6, size * 0.35);
    ctx.shadowOffsetY = Math.max(1, size * 0.05);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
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
