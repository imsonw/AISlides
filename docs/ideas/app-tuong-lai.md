# Ý tưởng tương lai: bản App làm slide

**Trạng thái: ý tưởng, chưa chốt, chưa làm.** Ghi lại ngày 28/11/2026 để khỏi quên. Chưa qua buổi hỏi đáp như bản web nên chưa phải kế hoạch; khi muốn làm thì chạy `/grilling` từ đầu, bắt đầu từ các câu hỏi ở cuối file. Bản web hiện tại: [../web-ui/PLAN.md](../web-ui/PLAN.md). Từ vựng: [GLOSSARY.md](../../GLOSSARY.md).

## Mục tiêu
Một ứng dụng (điện thoại, máy tính hoặc web cài như ứng dụng) để làm và trình chiếu slide **cực nhanh** và **chuẩn** cho nhiều Hội Thánh, dùng lại các nguyên tắc của bản web.

## Tính năng đã nghĩ tới

### Nhanh: bớt gõ, bớt làm lại
- **Nhân bản và chỉ hiện chỗ khác**: mở chương trình tuần trước, đánh dấu những gì hay thay đổi (ngày, bài hát, diễn giả, Kinh Thánh), giữ nguyên phần còn lại.
- **Gõ số ra lời**: "TC 52", "Giăng 17:3" tự điền từ cơ sở dữ liệu, không cần AI.
- **Đưa chương trình vào bằng chụp ảnh, dán PDF hoặc đọc bằng giọng nói**, app tự tách thành các Mục.
- **Gợi ý bài hát** theo đoạn Kinh Thánh của bài giảng, theo chủ đề, và theo "tuần trước đã hát".
- **Bấm theo nhịp trên video** (như bản web), làm được ngay trên điện thoại.

### Chuẩn: không để sai lời Chúa
- Nguồn nội dung có thứ bậc: dán tay > cơ sở dữ liệu > để trống; AI chỉ phân loại, không viết lời.
- **Kiểm tra tự động trước khi chiếu**: mục còn thiếu, Danh xưng viết thường, chữ tràn khỏi khung, hai bài hát trùng, số Thánh ca không khớp tên bài, lệch so với tuần trước.
- **Nhãn nguồn trên từng slide**: lời lấy từ đâu, ai sửa lần cuối.
- Xem thử toàn bộ như khi chiếu, kể cả trên màn hình phụ.

### Ra slide mà không cần xuất file
- **Trình chiếu ngay trong app**, không cần xuất .pptx rồi mở phần mềm khác.
- **Điện thoại làm điều khiển từ xa**: nhảy tới bài, xem ghi chú của người điều khiển, xem slide kế tiếp.
- Xuất .pptx và PDF làm phương án dự phòng.

### Cộng tác nhiều người
- Mỗi người phụ trách nhận một đường dẫn riêng để tự điền phần của mình; người điều phối chỉ duyệt.
- Hoạt động không cần mạng (nhà thờ có thể sóng yếu).
- Lịch sử và thống kê bài hát: bài nào hát nhiều, bài nào lâu chưa hát.

## Nếu chỉ chọn 5 thứ cho bản đầu
Nhân bản và chỉ hiện chỗ khác → gõ số ra lời → kiểm tra tự động → trình chiếu ngay trong app → đưa chương trình vào bằng dán hoặc chụp.

## Khác với bản web hiện tại (cần nhớ khi làm)
- **Bản quyền dữ liệu**: cơ sở dữ liệu bài hát và Kinh Thánh chỉ được dùng trong Hội Thánh; đưa lên cửa hàng ứng dụng cần xin phép nhà cung cấp. Giữ cách của [ADR 0001](../adr/0001-khong-dong-goi-csdl-vao-ban-cong-khai.md): mỗi người tự nhập dữ liệu của họ.
- **Xem trước bằng Keynote không dùng được trên điện thoại**: cần cách dựng slide riêng. Nếu chiếu thẳng trong app thì dựng bằng chính giao diện app, đơn giản hơn nhiều.
- **Bài hát từ video** vẫn cần ffmpeg ở máy chủ hoặc máy tính; trên điện thoại chỉ nên chọn khung hình, xử lý nặng làm ở nơi khác.

## Câu hỏi mở (hỏi khi bắt đầu)
1. App kiểu nào: điện thoại, máy tính, hay web cài như ứng dụng (PWA)?
2. Một Hội Thánh dùng riêng, hay nhiều Hội Thánh cùng dùng? Nếu nhiều thì dữ liệu của từng nơi lưu ở đâu?
3. Có cần dùng khi không có mạng ngay từ bản đầu không?
4. Dùng lại lõi dựng slide hiện có (cần máy chủ) hay làm lại cho chiếu thẳng trong app?
5. Dữ liệu bài hát và Kinh Thánh lấy từ đâu khi không có CSDL của Trình Chiếu Cơ Đốc?
