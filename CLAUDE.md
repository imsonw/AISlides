# AutoSlides

Dựng slide cho Hội Thánh. Từ vựng: [GLOSSARY.md](GLOSSARY.md). Kế hoạch web: [docs/web-ui/PLAN.md](docs/web-ui/PLAN.md). Quyết định kiến trúc: [docs/adr/](docs/adr/). Quy tắc nội dung của slide (lời Chúa, danh xưng, chương trình truyền giảng): mục "Quy tắc không được phá" trong [church-slides](.claude/skills/church-slides/SKILL.md).

## Khi làm web (`web/`, `server/`)

- **Lõi dựng slide là dùng chung.** `web/` và `server/` gọi các script trong `.claude/skills/*/scripts/`; cần đổi hành vi của lõi thì hỏi người dùng trước và đổi ở lõi, không sao chép logic dựng sang `server/`.
- **CSDL bài hát chỉ đọc.** Mở file `data/tccd.db` ở chế độ chỉ đọc; mọi thay đổi nội dung của người dùng nằm trong thư mục chương trình.
- **Lời bài hát, câu Kinh Thánh, Tín điều chỉ đến từ Nội dung dán tay hoặc CSDL**, theo thứ tự đó. Thiếu cả hai thì để Chỗ thiếu ⚠️, kể cả khi AI "nhớ" nội dung; AI trong "Đọc bằng AI" chỉ phân loại văn bản được đưa vào.
- **`data/` và `programs/*/video/` luôn nằm trong `.gitignore`.** Không đưa dữ liệu có bản quyền vào bất cứ thứ gì sẽ công khai (xem ADR 0001).
- **Chữ hiển thị trên giao diện nằm trong một file duy nhất**, tiếng Việt.

## Cách làm việc

- Làm theo thứ tự mốc trong PLAN.md; một mốc xong, dùng được, rồi mới sang mốc kế. Việc nằm ngoài mốc hiện tại, hoặc trong "Ngoài phạm vi", thì hỏi trước khi làm.
- Chương trình 29/11 là bài nghiệm thu mốc 1–2: bộ slide dựng bằng web phải giống bản hiện có. Giữ bản hiện có làm mẫu so sánh, không ghi đè nó.
- Giao diện kiểm bằng cách chạy ứng dụng và nhìn kết quả (render slide, mở trang), không chỉ đọc code.
- Gặp từ mới hoặc từ đang mơ hồ trong nghiệp vụ, hỏi người dùng rồi cập nhật GLOSSARY.md.
