#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-4173}"

# Ràng buộc cho Mac mini M4 16GB RAM: chỉ xử lý tuần tự 1 request Ollama tại một thời điểm
export OLLAMA_NUM_PARALLEL=1
export OLLAMA_MAX_LOADED_MODELS=1
export OLLAMA_KEEP_ALIVE="${OLLAMA_KEEP_ALIVE:-10m}"

if ! command -v ollama >/dev/null 2>&1; then
  echo "Thiếu ollama. Cài đặt tại https://ollama.com rồi chạy: ollama pull qwen2.5-coder:14b"
  exit 1
fi

if ! command -v cloudflared >/dev/null 2>&1; then
  echo "Thiếu cloudflared. Cài bằng Homebrew: brew install cloudflared"
  exit 1
fi

# Khởi động Ollama ở localhost:11434 nếu chưa chạy (KHÔNG expose cổng 11434 ra ngoài)
if ! curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  echo "Đang khởi động Ollama (OLLAMA_NUM_PARALLEL=1)..."
  nohup ollama serve >/tmp/autoslides-ollama.log 2>&1 &
  sleep 2
fi

if [ ! -d "web/dist" ]; then
  echo "Đang build giao diện web..."
  npm run web:build
fi

echo "Đang khởi động AutoSlides Server tại http://127.0.0.1:$PORT ..."
PORT="$PORT" node server/index.js &
SERVER_PID=$!

cleanup() {
  echo "Đang dừng AutoSlides Server..."
  kill "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

sleep 1
echo "Đang mở Cloudflare Tunnel trỏ duy nhất vào cổng $PORT (cổng 11434 được giữ nội bộ)..."
cloudflared tunnel --url "http://127.0.0.1:$PORT"
