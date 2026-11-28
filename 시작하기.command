#!/bin/bash
# 손가락 놀이터 실행: 이 파일을 더블클릭하면 브라우저에서 놀이터가 열립니다.
# 끝낼 때는 이 창을 닫으면 됩니다.
cd "$(dirname "$0")" || exit 1
PORT=8642
URL="http://localhost:$PORT"

if lsof -i ":$PORT" >/dev/null 2>&1; then
  echo "이미 실행 중이에요. 브라우저를 엽니다: $URL"
  open "$URL"
  exit 0
fi

echo "손가락 놀이터를 시작합니다: $URL"
echo "(끝내려면 이 창을 닫으세요)"
( sleep 1; open "$URL" ) &
exec python3 -m http.server "$PORT"
