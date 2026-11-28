---
status: accepted
---
# Tách web và server, giữ nguyên lõi dựng slide

Giao diện làm bằng React + Vite + TypeScript + Tailwind ở `web/`; một máy chủ Node nhỏ ở `server/` bọc các script dựng slide hiện có, ffmpeg, CSDL SQLite và lệnh `claude`. Các script dựng slide (`.claude/skills/*/scripts/`) là lõi dùng chung và không bị sửa để phục vụ web. Dự án trước đó chỉ có Node thuần; chọn React thay vì trang HTML đơn giản vì người dùng muốn giao diện đẹp, dễ mở rộng và có thể tách web ra riêng để công khai, nên phần giao diện phải tách khỏi phần máy chủ ngay từ đầu. Đổi cấu trúc này về sau đồng nghĩa với việc viết lại cả giao diện.

## Considered Options

- Node thuần, một trang HTML gọi thẳng script: đơn giản, nhưng khó mở rộng và khó tách web.
- Một khối duy nhất (giao diện và máy chủ chung): bị loại vì sẽ phải làm lại khi tách web.

## Consequences

Lõi dựng slide phải gọi được như một thư viện từ `server/`. Xem trước bằng Keynote nằm sau một giao diện riêng để sau này thay được.
