// 성능 표시: 주소 끝에 ?perf=1 을 붙였을 때만 보인다. 평소에는 아무 일도 하지 않는다.

export const PERF = new URLSearchParams(location.search).has('perf');

const sums = {};
let box = null, frames = 0, t0 = 0, worst = 0, last = 0;

// 구간 시간 재기: const a = mark(); ... lap('이름', a);
export const mark = () => (PERF ? performance.now() : 0);
export function lap(name, from) {
  if (!PERF) return;
  const s = (sums[name] ||= { ms: 0, n: 0 });
  s.ms += performance.now() - from;
  s.n++;
}

export function tickPerf(now) {
  if (!PERF) return;
  if (!box) {
    box = document.createElement('pre');
    box.style.cssText = 'position:fixed;left:8px;top:72px;z-index:99;margin:0;padding:8px 10px;background:rgba(0,0,0,.7);color:#fff;font:12px/1.45 monospace;pointer-events:none;border-radius:8px';
    document.body.appendChild(box);
    t0 = now;
  }
  frames++;
  if (last) worst = Math.max(worst, now - last);
  last = now;
  if (now - t0 < 1000) return;
  const sec = (now - t0) / 1000;
  box.textContent = [`${(frames / sec).toFixed(0)} fps  최악 ${worst.toFixed(0)}ms`]
    .concat(Object.entries(sums).map(([k, s]) => `${k} ${(s.ms / Math.max(1, s.n)).toFixed(2)}ms × ${(s.n / sec).toFixed(0)}`)).join('\n');
  for (const k of Object.keys(sums)) delete sums[k];
  frames = 0; worst = 0; t0 = now;
}

// 개발용: 쌓인 값을 읽고 비운다
export function takePerf() {
  const out = Object.fromEntries(Object.entries(sums).map(([k, s]) => [k, +(s.ms / s.n).toFixed(3)]));
  for (const k of Object.keys(sums)) delete sums[k];
  return out;
}
