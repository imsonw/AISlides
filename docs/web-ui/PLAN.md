# Web làm slide AutoSlides — bản ghi quyết định

Đây là bản ghi những gì đã chốt qua buổi hỏi đáp (28/11/2026), **không phải spec**. Spec và danh sách việc do `/to-spec` và `/to-tickets` tạo từ bản này. Từ vựng ở [GLOSSARY.md](../../GLOSSARY.md); quyết định kiến trúc ở [docs/adr/](../adr/).

## Là gì
Ứng dụng web chạy trên máy của người dùng (Mac), không đăng nhập, mở bằng một file `Mở AutoSlides.command` bấm đúp. Mã nguồn có thể công khai (ai muốn dùng thì tự chạy trên máy mình); dịch vụ web cho nhiều người dùng là mục tiêu sau, giữ cửa mở.

## Luồng dùng
- **Trang chủ**: thẻ chọn kiểu slide (Thờ phượng, Truyền giảng, Bài hát từ video — thẻ chưa làm hiện "sắp có") và danh sách Chương trình đã làm, có Nhân bản.
- **Một Chương trình làm qua 4 bước**, quay lại sửa được: ① đưa Chương trình vào (dán chữ hoặc PDF; Nhập tay hoặc Đọc bằng AI) → ② Dàn slide → ③ Nội dung, Ảnh chủ đề, Phong cách → ④ Xem trước và tải Bộ slide.
- Nhập tay và Đọc bằng AI cùng đổ vào **một** Dàn slide, nên bước duyệt giống nhau. Nội dung nhập ngay trong từng hàng; hàng Chỗ thiếu hiện ⚠️; chỉ dựng khi hết ⚠️ hoặc người dùng chọn "dựng với chỗ trống".
- **Đọc bằng AI** chạy bằng lệnh `claude` có sẵn trên máy (không dùng khóa API). AI chỉ phân loại văn bản được đưa vào, không tự viết Nội dung; thiếu thì để Chỗ thiếu. Thiếu `claude` thì chỉ tắt nút này.

## Nguồn nội dung
- Thứ tự ưu tiên: **Nội dung dán tay > CSDL bài hát > Chỗ thiếu**.
- CSDL bài hát tự điền: Thánh ca số N và Tôn Vinh Chúa Hằng Hữu; Kinh Thánh theo tham chiếu (mặc định Bản Truyền Thống 1925, đổi bản được); Kinh Thánh Đối Đáp số N.
- Dữ liệu thô cần chuẩn hóa (bỏ hàng tiêu đề, tách số Câu, xếp Điệp khúc). Hiện ra ô sửa được, gắn nhãn "từ CSDL". Danh xưng vẫn được tự sửa HOA.
- File CSDL (khoảng 118 MB) đặt ở `data/tccd.db`, trích từ ứng dụng Trình Chiếu Cơ Đốc đã cài (xem `duLieu_huongDan.md`), nằm trong `.gitignore`. CSDL chỉ đọc.

## Bài hát từ video
- Chọn hoặc kéo thả video, lưu ở `programs/<chương trình>/video/` (không đưa lên git). Dán lời đã chốt hoặc gõ "Thánh ca N".
- Bấm theo nhịp để ghi Mốc thời gian cho từng Dòng lời; chỉnh ±0,5 giây trên lưới Khung hình; mỗi slide có công tắc Nền mờ / Ảnh sạch.
- Lõi dựng đã có: [video-to-slides](../../.claude/skills/video-to-slides/SKILL.md), kèm cấu hình mẫu bài Nầy Anh Thấy Không.

## Xem trước, lỗi, khởi động, giao diện
- Xem trước bằng Keynote (10–30 giây), tách riêng để sau này thay bằng LibreOffice cho bản công khai.
- Màn hình **Kiểm tra hệ thống** (ffmpeg, Keynote, CSDL, `claude`): thiếu gì chỉ khóa phần cần nó; lỗi hiện bằng tiếng Việt dễ hiểu.
- Giao diện tiếng Việt, sáng sạch tông kem ấm và vàng đồng, có chế độ tối; mọi chữ hiển thị gom về một file.

## Các mốc (mỗi mốc dùng được ngay)
1. **Mốc 1**: khung dự án, Kiểm tra hệ thống, đọc CSDL (Thánh ca, Kinh Thánh, Đối Đáp), Dàn slide nhập tay.
2. **Mốc 2**: dựng Bộ slide, Xem trước, tải file, Nhân bản, tải Ảnh chủ đề, chọn Phong cách.
3. **Mốc 3**: Đọc bằng AI (dán hoặc PDF).
4. **Mốc 4**: Bài hát từ video.

Chương trình 29/11 vẫn làm bằng cách hiện tại (nhờ Claude), không chờ web.

## Nghiệm thu mốc 1 và 2
Dựng lại **chương trình 29/11 hoàn toàn bằng web**, không cần mở Claude Code (trừ việc vẽ ảnh nền). Bộ slide ra phải giống bản hiện có về thứ tự Mục, Nội dung và bố cục; so từng slide.

## AI provider (cấu hình bằng `.env`)
- Hai kiểu chạy: **Ollama trên máy** hoặc **dịch vụ tương thích OpenAI** (base URL + model + API key). Mẫu trong `.env.example`.
- Không đặt `AI_PROVIDER` thì tự chọn: có `AI_API_KEY` dùng cloud, không có thì local. `AI_PROVIDER=local|api` để ép.
- Khóa API chỉ nằm trong `.env` (đã gitignore), không nhập trên giao diện, không ghi log, không trả về qua `/api/health`.
- Đổi cấu hình cần khởi động lại server.

## Ngoài phạm vi bản đầu
- Trình sửa slide kéo thả trong trình duyệt.
- Tự sinh prompt vẽ Ảnh chủ đề.
- Dịch vụ web cho nhiều người dùng (đăng nhập, lưu trữ nhiều người); đóng gói CSDL vào bản công khai; đóng gói thành ứng dụng macOS riêng.
- Tự động dò cảnh trong video (để làm chức năng gợi ý sau).
- Bản App (điện thoại, máy tính, nhiều Hội Thánh): chỉ là ý tưởng, ghi ở [docs/ideas/app-tuong-lai.md](../ideas/app-tuong-lai.md).

## Chưa chốt, để spec xử lý
- Chi tiết chuẩn hóa dữ liệu CSDL (sẽ rõ khi nhìn dữ liệu thật).
- Phần "nguồn nội dung" cắm được: hình dạng giao diện giữa `server/` và CSDL.
