#!/bin/bash
cd "$(dirname "$0")" || exit 1

if [ ! -d "web/dist" ]; then
  echo "Đang dựng giao diện web lần đầu..."
  (cd web && npm install && npm run build)
fi

PORT=${PORT:-4173}
URL="http://127.0.0.1:$PORT"

echo "Đang khởi động AutoSlides tại $URL ..."
(sleep 1.2 && open "$URL") &
exec node server/index.js
