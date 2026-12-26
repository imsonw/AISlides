# AutoSlides

Công cụ dựng bộ slide trình chiếu 16:9 cho Hội Thánh: một chương trình thờ phượng hoặc truyền giảng, hoặc một bài hát lấy hình từ video. Từ vựng dưới đây dùng chung cho người dùng, tài liệu và AI.

## Chương trình và dàn slide

**Chương trình**:
Toàn bộ trình tự của một buổi thờ phượng hoặc truyền giảng vào một ngày, là đầu vào để dựng một Bộ slide.
_Avoid_: bản tin, lịch, kịch bản

**Loại chương trình**:
Thờ phượng hoặc truyền giảng. Truyền giảng bỏ các ghi chú nội bộ dành cho tín hữu vì người xem có thể chưa tin Chúa.
_Avoid_: kiểu buổi, thể loại

**Mục**:
Một dòng trong Chương trình, ví dụ "Cầu nguyện", "Thánh ca 52", "Đọc Kinh Thánh". Mỗi Mục cho ra một hoặc nhiều slide.
_Avoid_: phần, tiết mục (trừ Tiết mục đặc biệt), slide

**Tiết mục đặc biệt**:
Mục do một người hoặc nhóm trình bày (đơn ca, tốp ca, ban hát); chỉ loại Mục này hiện tên người phụ trách trên slide.
_Avoid_: tiết mục thường

**Loại slide**:
Cách một Mục được dàn trang: slide tựa, bài hát, đọc đối đáp, Kinh Thánh, thông báo, bài giảng, slide kết.
_Avoid_: template, kiểu slide

**Dàn slide**:
Bảng liệt kê mọi Mục cùng Loại slide và tình trạng nội dung, để người dùng duyệt và sửa trước khi dựng.
_Avoid_: outline, danh sách slide

**Bộ slide**:
Tệp trình chiếu hoàn chỉnh được dựng ra, cho một Chương trình hoặc cho một Bài hát từ video.
_Avoid_: file slide, deck

**Nhân bản**:
Tạo Chương trình mới từ một Chương trình cũ để chỉ sửa ngày, bài hát và diễn giả.
_Avoid_: copy, sao chép

## Nội dung và nguồn

**Nội dung**:
Chữ hiện trên slide: lời bài hát, câu Kinh Thánh, Kinh Thánh Đối Đáp, thông báo. Tín điều và Chúc phước không có Nội dung: Hội Thánh đọc thuộc lòng, chỉ chiếu slide tựa.
_Avoid_: dữ liệu, text

**Nguồn nội dung**:
Nơi Nội dung đến từ đó. Có ba bậc theo thứ tự ưu tiên: Nội dung dán tay, CSDL, rồi Chỗ thiếu.
_Avoid_: nguồn dữ liệu

**Nội dung dán tay**:
Nội dung người dùng tự dán vào; luôn thắng CSDL khi cả hai cùng có.
_Avoid_: nhập tay (dành cho cách đưa Chương trình vào)

**CSDL bài hát**:
Cơ sở dữ liệu có sẵn của ứng dụng Trình Chiếu Cơ Đốc, chứa Thánh ca, Kinh Thánh nhiều bản dịch và Kinh Thánh Đối Đáp. Chỉ được đọc, không bao giờ ghi.
_Avoid_: database, kho bài hát

**Kinh Thánh Đối Đáp**:
Bài đọc đối đáp đánh số (HD: người hướng dẫn, HT: Hội Thánh), luôn lấy nguyên văn từ CSDL bài hát hoặc Nội dung dán tay. Lời CSDL là chuẩn: giữ nguyên từng hàng, kể cả hàng nối bằng "…" và ghi chú trong ngoặc; chỉ gộp khoảng trắng và xuống dòng giữa câu.
_Avoid_: thư viện nội dung (đã bỏ, không còn lưu `library/noi-dung/`)

**Chỗ thiếu**:
Mục chưa có Nội dung; hiện ⚠️ trong Dàn slide và thành slide đánh dấu "THIẾU" nếu vẫn dựng. Không bao giờ được điền bằng trí nhớ của AI.
_Avoid_: lỗi, trống

**Danh xưng**:
Tên gọi của Đức Chúa Trời (Jê-sus, Giê-hô-va, Thánh Linh...), luôn viết HOA đúng chính tả trên slide.
_Avoid_: tên Chúa

**Đọc bằng AI**:
Cách đưa Chương trình vào bằng một nút: AI chỉ phân loại văn bản người dùng đưa, không tự viết Nội dung.
_Avoid_: tự động hóa, auto

**Nhập tay**:
Cách đưa Chương trình vào bằng cách dán chữ hoặc điền từng Mục, giao diện nhận diện theo các Mục chuẩn.
_Avoid_: thủ công

## Bài hát và lời

**Câu**:
Một khổ của bài hát (Câu 1, Câu 2), hoặc một câu Kinh Thánh. Ngữ cảnh luôn rõ là hát hay Kinh Thánh.
_Avoid_: khổ, đoạn

**Điệp khúc**:
Phần lặp lại giữa các Câu, ký hiệu ĐK.
_Avoid_: chorus, refrain

**Dòng lời**:
Một dòng lời hiện lên cùng lúc trong video; trong Bài hát từ video, một Dòng lời tương ứng một slide.
_Avoid_: câu phụ đề, line

## Hình ảnh

**Ảnh chủ đề**:
Một trong ba ảnh người dùng chuẩn bị cho cả Chương trình (ảnh chính và hai ảnh cùng cảnh, khác góc) để làm nền thay phiên.
_Avoid_: hình nền chung

**Ảnh nền đặc trưng**:
Ảnh riêng cho một nhóm Mục (cầu nguyện, dâng hiến, chào mừng...), xoay vòng theo ngày.
_Avoid_: nền riêng

**Phong cách**:
Một trong ba cách thiết kế slide: cổ điển (mọi khối chữ căn giữa, kể cả slide mở đầu), hiện đại (căn trái) và sáng tạo (slide mở đầu theo một Kiểu mở đầu, các slide khác giữ bố cục cổ điển hoặc hiện đại, cùng màu và font với slide mở đầu). "Phá cách" đã bỏ.
_Avoid_: theme, giao diện

**Kiểu mở đầu**:
(Web tự chọn theo chủ đề khi tạo chương trình; người dùng đổi được.) Cách vẽ tranh và dàn chữ của riêng slide mở đầu trong Phong cách sáng tạo: Minh họa sáng, Hình bóng đêm, Cắt giấy, Màu nước; và các kiểu có ảnh cắt trong khung hoặc mảng màu: Vệt cọ, Đồng quê, Trời và sóng, Mảng chéo, Khung bo góc, Vòng cung, Lục giác, Khối nâu đất, Chuyển sắc đỏ.
_Avoid_: mẫu bìa, template

**Slide chủ đề**:
Slide thứ hai của Bộ slide, ngay sau slide mở đầu: chủ đề và câu gốc ở dải nhỏ trên cùng, phần còn lại là nền mở đầu làm nhạt, để trống cho nội dung khác.
_Avoid_: slide phụ, slide nền

**Xem trước**:
Ảnh từng slide của Bộ slide đã dựng, để duyệt bằng mắt trước khi tải.
_Avoid_: preview, bản nháp

## Bài hát từ video

**Bài hát từ video**:
Luồng làm riêng một bài hát: mỗi Dòng lời lấy một Khung hình của video làm nền, chữ lấy từ lời đã chốt chứ không từ phụ đề của video.
_Avoid_: slide MV, slide karaoke

**Khung hình**:
Một ảnh tĩnh lấy từ video tại một Mốc thời gian.
_Avoid_: screenshot, ảnh chụp

**Mốc thời gian**:
Giây trong video mà một Dòng lời đang hiện; Khung hình được lấy ở giữa khoảng hiện của dòng đó.
_Avoid_: timestamp, cue

**Bấm theo nhịp**:
Cách ghi Mốc thời gian: cho video chạy và bấm phím mỗi khi một Dòng lời hiện lên.
_Avoid_: gắn thời gian thủ công

**Phụ đề in sẵn**:
Chữ phụ đề đã nằm cứng trong hình của video, không xóa được; phải được che đi.
_Avoid_: sub, caption

**Nền mờ**:
Cách dựng nền mặc định: ảnh rõ ở trên, dải mờ tối ở dưới che Phụ đề in sẵn và làm nền cho chữ.
_Avoid_: nền che

**Ảnh sạch**:
Cách dựng nền khi Nền mờ sẽ che mất nhân vật chính: dùng một Khung hình không có Phụ đề in sẵn, không phủ gì, đặt chữ vào khoảng trống.
_Avoid_: nền trong

## Vận hành

**Kiểm tra hệ thống**:
Màn hình đầu tiên cho biết các công cụ cần thiết đã sẵn sàng chưa; thiếu gì thì chỉ khóa chức năng cần nó.
_Avoid_: chẩn đoán, health check
