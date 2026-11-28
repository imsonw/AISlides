CÁCH NHANH (đã có script): `npm run extract-db` — tự tìm ứng dụng, lấy dữ liệu ra data/tccd.db, kiểm tra toàn vẹn; rồi `npm run lint-db` để quét lỗi dữ liệu.
Phần dưới là hướng dẫn làm tay, giữ lại để tham khảo.

Bạn không cần đến file .exe. Bản macOS trên trang chứa đúng bộ dữ liệu đó. Mình đã tải bản macOS về kiểm tra: bên trong có cùng file SQLite tccd_mtl.json, cũng gồm 5.467 bài hát, 527.416 câu Kinh Thánh và 3.662 câu đố. Bản macOS còn mới hơn bản Windows, cập nhật ngày 05/10/2025.

Cách lấy dữ liệu trên MacBook:

Tải bản macOS tại mediatinlanh.com/phan-mem. Chọn bản chip Apple M hay Intel đều được, vì dữ liệu giống nhau. Mở file .dmg và kéo ứng dụng vào thư mục Applications như cài app bình thường. Bạn không cần mở app lên, nên cũng không gặp cảnh báo bảo mật của macOS.
Mở Terminal và chạy lệnh sau để lấy file dữ liệu ra Desktop:
unzip -p /Applications/Trình*.app/Contents/app/*-all.jar tccd_mtl.json > ~/Desktop/tccd.db

Lệnh dùng ký tự *, nên vẫn chạy đúng khi tên phiên bản thay đổi ở các lần cập nhật sau.

Mở file tccd.db. Có hai cách:
Có giao diện: cài DB Browser for SQLite (sqlitebrowser.org), mở file, xem các bảng và xuất ra CSV.
Không cần cài gì: macOS có sẵn lệnh sqlite3. Ví dụ, lệnh sau xuất lời 903 bài Thánh Ca ra file CSV, mở được bằng Numbers hoặc Excel:
sqlite3 -header -csv ~/Desktop/tccd.db "SELECT tc.So, tc.Ten, l.CauSo, l.DiepKhuc, l.NoiDung FROM TC_ThanhCa tc JOIN TC_Loi l ON l.ID_TC_ThanhCa = tc.ID WHERE tc.ID_TC_NgonNgu = 1 AND tc.ID_TC_TheLoai = 1 ORDER BY tc.So, l.ID;" > ~/Desktop/thanhca.csv

Muốn lấy bộ Tôn Vinh Chúa Hằng Hữu thì đổi ID_TC_TheLoai = 1 thành 2, còn Tiếng Hát Chiên Thơ là 4.

Nếu bạn vẫn muốn lấy dữ liệu từ file .exe trên Mac thì cũng làm được, bằng cách chạy brew install innoextract để giải nén bộ cài. Tuy nhiên dùng bản macOS đơn giản hơn nhiều.

Lưu ý về bản quyền ở câu trả lời trước vẫn áp dụng: dữ liệu này dùng thoải mái trong Hội Thánh, nhưng nếu muốn đưa lên web hay sản phẩm khác thì nên xin phép trước.