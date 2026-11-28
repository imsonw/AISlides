# Hướng dẫn dùng AutoSlides

## Mỗi tuần
1. Tạo thư mục `programs/<năm-tháng-ngày>_tho-phuong` (hoặc `_truyen-giang`) và bỏ file chương trình vào (`chuong-trinh.md` hoặc `.pdf`).
2. Nói với Claude: **"làm slide cho programs/…"**. Claude sẽ:
   - đưa dàn slide để bạn duyệt;
   - tạo sẵn **`noi-dung.md`**, có đủ tiêu đề các bài hát và đoạn Kinh Thánh theo đúng thứ tự chương trình;
   - viết **`image-prompt.md`** gồm 3 prompt vẽ ảnh.
3. Mở `noi-dung.md`, **dán lời bài hát và Kinh Thánh** ngay dưới mỗi tiêu đề. Bài nào đã có file .pptx thì bỏ vào thư mục `bai-hat/`.
4. Vẽ ảnh bằng 3 prompt, lưu thành `background.png`, `background-2.png`, `background-3.png` **ngay trong thư mục chương trình**, cạnh `program.json` (không phải trong `output/`). Nên ≥ 1920×1080. Chỉ có 1 ảnh vẫn dựng được.
5. Nói **"dựng slide"**. Kết quả nằm trong `output/`:
   - **`<tên>.zip`**: file để mang sang máy chiếu, gồm .pptx + thư mục `fonts/` + `CAI-FONT.txt`;
   - `thieu.txt`: những gì còn thiếu hoặc cần xem lại.

## Trên máy chiếu (lần đầu, hoặc máy mới)
Giải nén file .zip, mở `CAI-FONT.txt` và làm theo hướng dẫn: cài các font trong `fonts/`, rồi **tắt hẳn PowerPoint và mở lại**.

## Một lần
- Ảnh nền cho slide cầu nguyện, dâng hiến, chào mừng…: bỏ vào `assets/backgrounds/<nhóm>/`. Mỗi nhóm có sẵn `prompt.md` gợi ý ảnh nên vẽ. Bỏ ảnh xong thì bảo Claude **"cập nhật danh mục ảnh nền"**.
- Nội dung cố định (Bài Tín Điều Các Sứ Đồ, Chúc phước, Kinh Thánh đối đáp…): khi xuất hiện mục "Thư viện" trong `noi-dung.md`, dán **một lần**, các tuần sau tự dùng lại.

## Chỉnh
- Cỡ chữ, số dòng/slide, độ tối nền, viết hoa tựa, đánh số câu: chỉnh trong `config/hoi-thanh.yaml`. Lời bài hát và Kinh Thánh đang ở 70pt; Kinh Thánh ngắn được giảm tới 67pt để vừa 1 slide.
- Sửa chữ trên slide: mở .pptx và sửa trực tiếp, mọi chữ đều là text box.
- Bỏ slide tĩnh ở một mục cầu nguyện: ghi `"quiet": false` cho mục đó trong `program.json`, hoặc bảo Claude.
