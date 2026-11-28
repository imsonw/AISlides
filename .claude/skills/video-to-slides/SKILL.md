---
name: video-to-slides
description: Làm slide .pptx 16:9 cho MỘT bài hát từ video karaoke/MV có phụ đề — dò thời điểm từng câu, cắt khung hình đúng cảnh của câu đó làm hình nền, phủ dải mờ che phụ đề in sẵn của video, đặt lời đã chốt lên trên. Dùng khi người dùng đưa file video (.mp4/.mov/.webm) và nói "cắt hình trong video làm nền", "lấy hình từ MV/karaoke làm slide bài hát", "mỗi câu một hình theo video", "slide bài hát theo video này", kể cả khi họ không nói "skill". Xuất file .pptx riêng cho bài hát, không đụng tới bộ slide chương trình; nếu cần dựng cả chương trình thờ phượng/truyền giảng thì dùng church-slides.
---

# Slide bài hát từ video

Mục tiêu: mỗi câu lời trên slide có **nền là đúng cảnh trong video lúc câu đó hiện**, chữ trên slide là **lời đã chốt** của người dùng (không phải chữ phụ đề trong video — phụ đề thường khác lời chính thức: "Giê-xu" thay vì "Jê-sus", ngắt câu khác...). Video chỉ dùng để chọn cảnh.

Làm riêng cho một bài hát, xuất một file .pptx độc lập. Không sửa skill khác, không sửa `program.json`, không ghi đè bộ slide chương trình.

## Công cụ

- `scripts/probe.sh` — dò thời điểm: sinh bảng ảnh dải phụ đề theo từng giây.
- `scripts/build.js` — đọc file cấu hình JSON, trích khung hình bằng ffmpeg, dựng nền và .pptx.
- `examples/nay-anh-thay-khong.json` — cấu hình mẫu hoàn chỉnh (30 câu); mở ra xem khi cần dạng chuẩn của các trường.
- Cần `ffmpeg`/`ffprobe`, và `sharp` + `pptxgenjs` trong `node_modules` của dự án. Chạy mọi lệnh từ thư mục gốc dự án.
- Dùng `.claude/skills/church-slides/scripts/render.sh <file.pptx> <thư-mục>` để render thử bằng Keynote và xem slide thật (chỉ chạy, không sửa).

## Quy trình

### 1. Có đủ hai thứ trước khi làm
- **Video.** Nếu có nhiều file hoặc tên lạ, hỏi người dùng là file nào.
- **Lời bài hát đã chốt.** Lấy từ `programs/<chương-trình>/noi-dung.md` hoặc `program.json` nếu bài nằm trong chương trình (tìm theo tên bài); nếu không có thì hỏi người dùng. Không bao giờ lấy lời từ phụ đề video làm lời hiển thị.

Chạy `ffprobe` để biết độ phân giải và độ dài. Video nhỏ (vd 640×360) vẫn dùng được, nhưng báo trước là chiếu màn lớn sẽ hơi mềm.

### 2. Hiểu cấu trúc video
```
zsh .claude/skills/video-to-slides/scripts/probe.sh "<video>" <thư-mục-tạm> 1
```
Mở `overview.jpg` (toàn khung mỗi 15 giây) để thấy video có đoạn nhạc dạo, khung tựa, đoạn đệm giữa các câu, đoạn kết. Rồi mở lần lượt `strip_NN.jpg`: mỗi ảnh là dải phụ đề của 60 giây, lưới 3 cột × 20 hàng, đọc trái→phải, trên→dưới; khung thứ k (k = hàng×3 + cột) ứng với giây `(NN-1)*60 + k`. Ghi lại giây bắt đầu và kết thúc của mỗi câu. Nếu phụ đề ở chỗ khác đáy khung, truyền tham số `crop` thứ tư (`w:h:x:y`).

Đoạn không có phụ đề (nhạc dạo, giữa hai khổ, lời ca của bài khác) bỏ qua; slide chỉ theo thứ tự lời đã chốt.

### 3. Chọn khung hình cho từng slide
Chia lời đã chốt thành các slide **theo từng câu phụ đề trong video** (1 câu hiện trong video = 1 slide, kể cả khi dài hơn 2 dòng thì để script tự ngắt). Với mỗi slide chọn thời điểm `t` ở **giữa khoảng câu đó hiện** (tránh ~1 giây đầu và cuối, vì lúc chuyển cảnh hai ảnh chồng lên nhau và chữ phụ đề đang mờ dần).

Khi video lặp một câu (cùng cảnh nhiều giây), chọn một lần là đủ.

### 4. Viết cấu hình và dựng
Lưu cấu hình ở `programs/<chương-trình>/video-<tên-bài>.json` (tạo cạnh chương trình để lần sau chỉnh lại được), rồi:
```
node .claude/skills/video-to-slides/scripts/build.js programs/<chương-trình>/video-<tên-bài>.json
```
Trường chính (xem file mẫu): `video`, `out` (mặc định đặt `programs/<chương-trình>/output/<tên-bài>.pptx`), `title`, `subtitle`, `titleTime`, và `slides[]` với `t`, `text`, `prefix` (số câu "1. ", "2. " ở slide đầu mỗi khổ). Tuỳ chọn: `fonts`, `colors`, `style`. Mặc định dùng font của Hội Thánh (Playfair Display cho tựa, Be Vietnam Pro cho lời), khớp `config/hoi-thanh.yaml`.

Script tự kiểm tra cấu hình trước khi dựng và dừng (mã thoát 1) nếu: file video không có, mốc `t` không tăng dần hoặc ngoài độ dài video (thường do chép thừa/thiếu một mốc), thiếu `text`, `mode` lạ. Sửa JSON theo thông báo rồi chạy lại.

Script còn ghi `frames-sheet.jpg` cạnh file kết quả: bảng các khung đã chọn theo thứ tự slide.

### 5. Kiểm tra bằng mắt — bước không được bỏ
1. Mở `frames-sheet.jpg`: mỗi khung phải đúng cảnh của câu tương ứng. Lỗi hay gặp: khung rơi vào lúc chuyển cảnh (hai ảnh chồng nhau), hoặc **lệch cả dãy một câu** do chép nhầm hay thừa một mốc thời gian (kiểm tra số mốc = số câu).
2. Render bằng Keynote (`render.sh`) và xem `contact-*.jpg` + vài slide lẻ: chữ không bị cắt, không rơi chữ lẻ một mình ở dòng cuối, dải mờ che hết phụ đề cũ.
3. Sửa `t`/`text` trong JSON rồi chạy lại — script chạy lại trong vài giây.

### 6. Báo kết quả
Đưa đường dẫn file .pptx, số slide, và nói rõ các giới hạn thực tế: độ phân giải video, logo/watermark của kênh còn ở góc ảnh (không xoá), các slide làm khác thường (xem dưới).

## Cách xử lý hình nền, và vì sao

- **Ảnh rõ phía trên, dải mờ tối phía dưới** (mặc định 40% dưới). Phụ đề của video in cứng ở đáy ảnh; làm mờ + tối dải đó vừa che phụ đề cũ vừa tạo nền đọc được cho chữ mới. Giữ phần trên rõ vì đó mới là hình người dùng muốn. Đừng làm tối/mờ cả ảnh, hình sẽ mất ý nghĩa.
- **Chữ trắng, đậm, tối đa 2 dòng, ngắt cân hai bên** (ưu tiên sau dấu câu). Chữ lẻ một mình ở dòng cuối và việc tách "Jê-sus" thành "Jê-" / "sus" đọc rất khó chịu khi chiếu.
- **Cảnh mà dải mờ sẽ che mất nhân vật chính** (vd người quỳ ở đáy khung, khung kết thúc): đặt `"mode": "clean"` và `cleanT` là giây của một khung **không có phụ đề** (thường ở cuối video, khi phụ đề đã tắt). Chữ khi đó đặt vào khoảng trắng bên cạnh bằng `box` {x,y,w,h} (inch trên khung 13.333×7.5), màu tối (`color`) nếu nền sáng. Dùng ít thôi, chỉ khi thực sự cần.
- **Slide tựa** dùng cảnh mở đầu của video, không dùng khung có sẵn chữ tựa in trong video (chữ in sẵn sẽ trùng với tựa mới).

## Khi lời đã chốt khác phụ đề video
Không cần khớp từng chữ. Chỉ cần ghép đúng câu với đúng cảnh theo nghĩa và thứ tự. Nếu lời của người dùng có thêm/bớt câu so với video (video lặp điệp khúc, hoặc lược một câu), hỏi người dùng muốn lặp cảnh hay chọn cảnh gần nhất, thay vì tự quyết.
