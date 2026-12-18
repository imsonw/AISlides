# Vận hành AutoSlides + Ollama (`qwen2.5-coder:14b`) trên Mac mini M4 16GB & Cloudflare Tunnel

## 1. Chuẩn bị trên Mac mini M4

1. **Cài Ollama & tải model**:
   ```bash
   ollama pull qwen2.5-coder:14b
   ```
2. **Đặt cấu hình bảo vệ 16GB RAM** (nếu chạy Ollama dạng ứng dụng macOS, thiết lập thêm qua `launchctl`):
   ```bash
   launchctl setenv OLLAMA_NUM_PARALLEL 1
   launchctl setenv OLLAMA_MAX_LOADED_MODELS 1
   launchctl setenv OLLAMA_KEEP_ALIVE 10m
   ```
   Sau đó thoát hẳn app Ollama và mở lại để áp dụng.
3. **Cài Cloudflare Tunnel (`cloudflared`)**:
   ```bash
   brew install cloudflared
   ```

## 2. Chạy nhanh (Quick Tunnel chia sẻ cho nhóm nhỏ)

```bash
chmod +x start-tunnel.sh
AUTOSLIDES_ACCESS_CODE="123456" ./start-tunnel.sh
```

- Lệnh trên sẽ tạo một URL dạng `https://xxxx.trycloudflare.com` trỏ **duy nhất** vào cổng `4173` của AutoSlides.
- Cổng `11434` của Ollama luôn giữ ở `127.0.0.1:11434` (nội bộ), không bao giờ mở ra ngoài.
- Đặt `AUTOSLIDES_ACCESS_CODE` để người dùng trong nhóm nhập mã PIN 1 lần trên trình duyệt trước khi gửi file PDF vào hàng đợi.

## 3. Dùng domain miễn phí cố định (Named Tunnel — khuyến nghị nếu dùng lâu dài)

```bash
cloudflared tunnel login
cloudflared tunnel create autoslides
cloudflared tunnel route dns autoslides slides.ten-mien-cua-ban.com
cloudflared tunnel run --url http://127.0.0.1:4173 autoslides
```
