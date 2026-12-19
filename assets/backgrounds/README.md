# Ảnh nền cho slide đặc trưng

Bỏ ảnh (jpg/png/webp, nên ≥ 1920×1080, tỉ lệ 16:9) vào đúng thư mục. Mỗi lần dựng, skill tự chọn ảnh theo loại mục và **đổi ảnh xoay vòng theo tuần** để không lặp lại một kiểu.

| Thư mục | Dùng cho |
|---|---|
| `chao-mung/` | Giới thiệu chào mừng, Lời mời thờ phượng, Giới thiệu và tôn vinh Chúa |
| `cau-nguyen/` | Cầu nguyện khai lễ / kết thúc / đáp ứng / chung |
| `dang-hien/` | Dâng hiến |
| `kinh-thanh/` | Đọc Kinh Thánh, Kinh Thánh đối đáp, Xác quyết niềm tin |
| `thong-bao/` | Thông báo – Cảm tạ – Cầu thay |
| `keu-goi/` | Lời kêu gọi tiếp nhận Chúa |
| `ket-thuc/` | Chúc phước, Thông công, Lễ chung |
| `chung/` | Dự phòng cho mục khác khi thư mục riêng còn trống |

Thư mục nào trống thì mục đó dùng nền theo chủ đề của chương trình như cũ.

Sau khi thêm ảnh mới, bảo Claude "cập nhật danh mục ảnh nền". Claude sẽ xem từng ảnh, rồi ghi vào `catalog.yaml` vùng trống để đặt chữ, màu nhấn và font phù hợp.

Gợi ý chọn ảnh: ảnh có một vùng trống, tối hoặc dịu (trời, tường, vải, khoảng mờ) để đặt chữ, và không có sẵn chữ trong ảnh.

## Thư viện ảnh nền trên web

Trang "Thư viện ảnh nền" (Chặng 2 → Giao diện & ảnh nền → Thư viện) đọc ảnh từ:

| Nguồn | Ở đâu | Ghi chú |
|---|---|---|
| Ảnh chủ đề | `assets/backgrounds/chu-de/` | Nơi lưu mặc định khi bấm "Lưu" hoặc "+ Thêm ảnh" |
| Ảnh theo nhóm | `assets/backgrounds/<nhóm>/` (bảng trên) | "+ Thêm ảnh" khi đang lọc một nhóm thì lưu vào nhóm đó |
| Tuần trước | `programs/<chương-trình>/background*.png` | Tự có, không cần chép; ảnh chính đánh dấu "có chữ sẵn" bị bỏ qua |

Thông tin kèm từng ảnh (chủ đề, thẻ, màu gợi ý, dấu vân ảnh) nằm trong `library-index.json`, khoá là đường dẫn tính từ `assets/backgrounds/`. File này không bắt buộc: ảnh chép tay vào thư mục vẫn hiện trong thư viện.

**Mở rộng:** muốn có nhóm mới thì tạo thư mục mới trong `assets/backgrounds/` (tên không dấu, nối bằng gạch ngang, vd `thanh-hon/`) rồi bỏ ảnh vào. Nhóm mới tự hiện thành một bộ lọc; thêm tên tiếng Việt cho nó trong `web/src/i18n/vi.ts` (`library.groups`).

**Khi lưu, server từ chối:**
- ảnh có chữ in sẵn: kiểm bằng OCR của macOS; máy không có OCR thì bỏ qua bước này;
- ảnh đã có trong thư viện: so dấu vân ảnh, nên ảnh đổi cỡ hoặc nén lại vẫn bị nhận ra.

Muốn giấu một ảnh mà không xoá file thì ghi `"hasText": true` cho ảnh đó trong `library-index.json`.
