---
name: church-slides
description: Tạo slide trình chiếu PowerPoint (.pptx 16:9) cho chương trình thờ phượng hoặc truyền giảng Tin Lành của Hội Thánh, từ bản chương trình (text/PDF), lời bài hát (text hoặc .pptx) và Kinh Thánh người dùng cung cấp. Dùng khi người dùng nói "làm slide", "slide thờ phượng", "slide truyền giảng", "chương trình Chúa nhật", "trình chiếu", hoặc đưa file chương trình/bản tin Hội Thánh.
---

# church-slides

Biến một bản chương trình Hội Thánh thành file `.pptx` để chiếu. Claude lo phần **hiểu nội dung** (đọc chương trình, ghép lời bài hát, soạn prompt ảnh) và ghi ra `program.json`; script `build.js` lo phần **dàn trang** một cách tất định.

Thư mục gốc dự án (`AutoSlides/`) là nơi chứa `config/hoi-thanh.yaml`. Mọi đường dẫn dưới đây tính từ đó.

```
config/hoi-thanh.yaml      thông tin HT, font, cỡ chữ, màu, số dòng tối đa
library/muc-chuan.yaml     các mục lặp lại → loại slide
library/noi-dung/*.md      nội dung cố định (Tín điều, Chúc phước, KT đối đáp số N...)
assets/logo.png, fonts/
programs/<YYYY-MM-DD>_<tho-phuong|truyen-giang>/
    chuong-trinh.md|.pdf   người dùng đưa
    noi-dung.md            lời bài hát + Kinh Thánh (người dùng đưa, dạng text)
    bai-hat/*.pptx         file lời có sẵn
    background.png         ảnh chủ đề người dùng tự vẽ
    program.json           Claude viết ở Bước 1
    image-prompt.md        Claude viết ở Bước 1
    output/<tên-thư-mục>.pptx
```

## Quy tắc không được phá

- **Không bao giờ tự điền lời bài hát, câu Kinh Thánh, Tín điều, lời Chúc phước từ trí nhớ.** Thiếu → để trống, script tạo slide `[THIẾU ...]` và báo cáo. Lời Chúa và lời bài hát phải đúng từng chữ theo bản người dùng đưa.
- Chỉ nhận `.pptx` (không nhận `.ppt` cũ — nhắc người dùng lưu lại thành .pptx).
- Chương trình **truyền giảng**: bỏ các ghi chú nội bộ cho tín hữu (lời mời cầu nguyện, tên thân hữu được mời, giờ cầu nguyện trước chương trình...). Khách chưa tin Chúa đang xem.
- Tên người phụ trách **chỉ hiện** với tiết mục đặc biệt (đơn ca, tốp ca, hợp ca, ban hát...) và diễn giả. Không hiện với "Hội Thánh", "Hướng dẫn", "Hội chúng". Tên luôn có trong speaker notes.
- Giữ nguyên chính tả tên riêng, tên bài, tham chiếu Kinh Thánh như trong chương trình (chỉ sửa lỗi gõ hiển nhiên như "Giăng17:3" → "Giăng 17:3", và chuẩn hoá hoa/thường tên người).
- **Danh xưng của Đức Chúa Trời luôn viết HOA, đúng chính tả.** `scripts/divine-names.js` tự sửa (cả lúc nhập lẫn lúc dựng) các danh xưng không thể nhầm: Đức Chúa Trời, Jê-sus/Jêsus, Giê-xu, Christ, Đấng Christ, Thánh Linh, Giê-hô-va, Thượng Đế... (chỉ sửa hoa/thường và khoảng trắng quanh gạch nối, giữ nguyên "Jê-sus" của thánh ca và "Jêsus" của Kinh Thánh 1925). Từ phụ thuộc ngữ cảnh (ngài, chúa, cha, đấng, vua, thần linh, chiên con...) khi viết thường được liệt kê ở mục **CẦN XEM** — Claude đọc ngữ cảnh: nếu chỉ về Chúa → sửa HOA trong `noi-dung.md` rồi nhập lại, và báo người dùng những dòng đã sửa; nếu chỉ người ("Ngài quan án" = Phi-lát, "cha mẹ") → giữ nguyên. Gặp danh xưng mới chắc chắn → thêm vào `SAFE` trong `divine-names.js`.
- Bài hát có ≥ 2 câu: đầu mỗi câu tự có số "1.", "2."… và "ĐK:" đầu điệp khúc (màu nhấn). Tắt bằng `songs.numberVerses: false`. Lời lấy từ .pptx không có thông tin câu → không đánh số.

## Bước 1 — Lập dàn slide (rồi DỪNG chờ duyệt)

1. Tạo/xác định thư mục `programs/<ngày>_<loại>/`. Loại: `tho-phuong` hoặc `truyen-giang`.
2. Đọc chương trình (Read tool đọc được cả PDF). Đọc `library/muc-chuan.yaml` để nhận diện mục.
3. Nếu có `noi-dung.md` → đọc. Nếu có `bai-hat/*.pptx` → xem nội dung:
   `node .claude/skills/church-slides/scripts/extract-pptx.js programs/<dir>/bai-hat/<file>.pptx`
   Ghép file với bài hát theo tên gần đúng (bỏ dấu, không phân biệt hoa thường). Không chắc → hỏi ở bước duyệt.
4. Viết `program.json` theo [schema](#programjson) bên dưới.
4b. Dựng khung nội dung cho người dùng dán: `node .claude/skills/church-slides/scripts/make-noi-dung.js programs/<dir>` → tạo `noi-dung.md` có sẵn tiêu đề mọi bài hát / Kinh Thánh / mục thư viện còn thiếu theo đúng thứ tự chương trình (không ghi đè nếu file đã có — chỉ báo mục còn thiếu tiêu đề).
5. Viết `image-prompt.md` theo [mẫu prompt ảnh](#prompt-ảnh-nền) — **3 prompt cùng một cảnh, khác góc nhìn/khoảnh khắc** (cùng nhân vật, bảng màu, phong cách) cho `background.png`, `background-2.png`, `background-3.png`. Nếu người dùng đã có ảnh 1 → XEM ảnh rồi viết prompt 2, 3 khớp với nó.
6. Trình bày cho người dùng:
   - Bảng dàn slide: STT · mục · loại slide · nguồn nội dung (✅ có / ⚠️ thiếu) · ước tính số slide.
   - Ý tưởng hình ảnh (2–3 câu tiếng Việt) + đường dẫn `image-prompt.md`.
   - Danh sách cần bổ sung (lời bài hát, Kinh Thánh, nội dung thư viện).
   - Nhắc: vẽ ảnh bằng prompt, lưu thành `programs/<dir>/background.png`, rồi bảo "dựng slide".
7. **Dừng.** Không dựng cho đến khi người dùng duyệt (hoặc nói rõ "dựng luôn với nền tạm").

Khi người dùng đưa nội dung cố định mới (Tín điều, KT đối đáp số N, Chúc phước...) → lưu vào `library/noi-dung/<id>.md` (bỏ dòng `status:`), để lần sau tự dùng. Khi gặp mục lặp lại chưa có trong `muc-chuan.yaml` → thêm vào.

## Bước 2 — Dựng và tự kiểm tra

Nếu có `noi-dung.md` mới/đã sửa → nhập lời và Kinh Thánh vào `program.json` bằng script (không chép tay — dễ sai chữ):

```bash
node .claude/skills/church-slides/scripts/import-noi-dung.js programs/<dir>
```

Script ghép theo tên bài, hiểu cả `[C1]/[ĐK]` lẫn `Câu 1:/Điệp khúc:` (điệp khúc chép lặp lại vẫn đúng thứ tự), bỏ dòng tựa "Thánh Ca 516 - ...", chỉ sửa định dạng (Ð→Đ, "Giê - xu"→"Giê-xu", tách 2 câu chung 1 dòng). Đọc báo cáo: `⚠️` = không khớp tên bài hoặc thiếu tên bản dịch Kinh Thánh → báo người dùng. Sau đó nếu Kinh Thánh có câu gốc trùng chủ đề, chép `keyVerseText` vào mục `sermon`.

```bash
node .claude/skills/church-slides/scripts/build.js programs/<dir>
.claude/skills/church-slides/scripts/render.sh programs/<dir>/output/<dir>.pptx <scratchpad>/<dir>
```

- `build.js` in đường dẫn file và danh sách **CÒN THIẾU** (cũng ghi vào `output/thieu.txt`). Không có `background.png` → dùng nền tạm.
- Đầu ra `output/`: `<dir>.pptx`, `fonts/` (chỉ font slide thật sự dùng, đọc từ XML), `CAI-FONT.txt` (hướng dẫn cài Windows/Mac), và **`<dir>.zip`** gói cả ba — đây là file đưa cho người dùng mang sang máy chiếu.
- `render.sh` mở file bằng Keynote, xuất PNG từng slide và ghép `contact-N.jpg` (12 slide/ảnh); in thư mục kết quả. Lỗi `Connection is invalid (-609)` → `osascript -e 'tell application "Keynote" to quit'` rồi chạy lại.
- Xem **mọi** `contact-*.jpg`. Soát: chữ tràn/bị cắt, chữ mồ côi ở tựa, dấu tiếng Việt lỗi, chữ chồng lên nhau, độ tương phản trên ảnh nền thật. Sửa trong `program.json` (nội dung) hoặc `config/hoi-thanh.yaml` (cỡ chữ, màu, độ tối nền) rồi dựng lại. Chỉ sửa `build.js` khi lỗi là do bố cục chung.
- Báo cho người dùng: đường dẫn .pptx, số slide, danh sách còn thiếu, điều đáng lưu ý.

## program.json

```jsonc
{
  "type": "tho-phuong" | "truyen-giang",
  "date": "2026-11-28",
  "title": "LỄ THỜ PHƯỢNG CHÚA",          // bỏ trống → lấy defaultTitles trong config
  "theme": "Chọn thật hay giả",            // chủ đề = tựa bài giảng; slide mở đầu tự viết HOA
  "keyVerseRef": "Giăng 17:3",             // câu gốc; không có → dùng phần đọc Kinh Thánh
  "speakerLabel": "Diễn giả" | "Giảng lời Chúa",
  "speaker": "Mục sư Trần Văn Hoàng",
  "host": "Nguyễn Lê Hạnh Trang",
  "palette": { "accent": "F2C46D", "base": "1E1B3A" },   // tuỳ chọn, hợp với ảnh nền (xem dưới)
  "items": [ /* theo đúng thứ tự chương trình */ ]
}
```

Trường chung của mỗi item: `kind`, `title`, `n` (số thứ tự nếu chương trình có đánh số), `person` (người phụ trách → speaker notes), `showPerson` (ghi đè), `notes` (ghi chú thêm cho người bấm slide).

| kind | Trường riêng | Sinh ra |
|---|---|---|
| `item` | — | 1 slide tựa |
| `song` | `label` ("Thánh ca 26", "Đơn ca", "Hát kêu gọi"...), `performer`, `performerRole`, và **một trong**: `lyrics: {order: ["C1","ĐK","C2","ĐK"], sections: {"C1": [dòng...], "ĐK": [...]}}` hoặc `pptx: "bai-hat/x.pptx"` | slide tựa + slide lời (ĐK in nghiêng). Dòng `""` trong section = gợi ý ngắt slide. File pptx: giữ cách chia slide gốc, bỏ slide tựa nếu trùng tên bài |
| `scripture` | `ref`, `version`, `verses: [{n: 19, text}]`, `keyVerse: {ref, text}` | slide tham chiếu + slide nội dung (tự tách ở dấu câu) + slide câu gốc |
| `reading` | `subtitle`, `content` (id trong library) hoặc `lines: ["HD: ...", "HT: ...", ""]` | slide tựa + slide đối đáp (HT màu vàng đậm) |
| `sermon` | `kicker` ("Giảng lời Chúa"/"Giảng Tin Lành"), `ref`, `keyVerseText`, `keyVerseRef`, `points: [{marker: "I", text, ref}]` | slide tựa bài giảng (+ slide dàn ý nếu có `points`) |
| `announcements` | `announcements: [câu...]` (mỗi ý một câu gọn, viết lại từ bản tin) | slide tựa + các slide thông báo |
| `closing` | `content` (id library) hoặc `text` | slide kết có logo |

Mục con không đánh số (vd 2 thánh ca dưới "Giới thiệu và tôn vinh Chúa") → item riêng, không có `n`.

## Prompt ảnh nền

Ảnh **không có chữ** — mọi chữ do PowerPoint đặt (AI vẽ chữ tiếng Việt hay sai dấu). Viết `image-prompt.md` gồm: ý tưởng (tiếng Việt, 2–3 câu) → prompt tiếng Anh → bảng màu gợi ý. Prompt tiếng Anh theo khung:

```
Cinematic classical oil-painting style illustration, 16:9 landscape, high resolution.
Theme: <chủ đề> (<tham chiếu>). <Cảnh chính: nhân vật/biểu tượng lấy từ đoạn Kinh Thánh, đặt ở 40% bên PHẢI khung hình; người nhìn nghiêng/từ phía sau, không thấy rõ mặt>.
<Biểu tượng phụ ở hậu cảnh, mờ ảo>. <Ánh sáng: nguồn sáng ấm từ trên cao tượng trưng ân điển>.
Color palette: <3–4 màu>. Soft light, reverent, warm, solemn, uncluttered.
The LEFT 55% of the frame is calm, low-detail and naturally darker (sky, mist, soft shadow) so overlaid text stays readable.
Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image.
Avoid: depicting the face of Jesus, gore, kitsch, oversaturated colors, busy details.
```

Chọn `palette.accent` (màu chữ nhấn) hợp với ảnh: nền ấm/vàng → accent vàng kim nhạt `F2C46D`; nền xanh lạnh → vàng ấm `E9C46A`; nền đỏ/đất → kem `F6E7C1`. Chữ chính luôn trắng — biến thể nền đã được làm tối để đảm bảo tương phản.

## Điều chỉnh thường gặp

- Cỡ chữ, số dòng/slide, độ mờ/tối nền, viết hoa tựa: `config/hoi-thanh.yaml` (người dùng chốt: lời bài hát/Kinh Thánh **70pt**, tối đa 4 dòng/slide; **mọi tựa viết HOA** — `uppercaseTitles: true`). Trong `program.json` cứ ghi tựa bình thường, script tự viết hoa.
- Font: Playfair Display (tiêu đề) + Be Vietnam Pro (nội dung); slide đặc trưng có thể dùng Cormorant Garamond / Montserrat. File ở `assets/fonts/` — **phải cài trên máy chiếu**. **Chỉ dùng font TĨNH** (mỗi độ đậm 1 file, vd `Montserrat-Bold.ttf`), không dùng file `[wght]` (variable) — hệ điều hành đăng ký sai tên họ → PowerPoint/Keynote thay font khác. Thêm font mới: tải bản tĩnh (Google Fonts CSS API với UA cũ trả về .ttf tĩnh), kiểm tra đủ dấu tiếng Việt, thêm vào `measure.js` (FILES) và `config fonts.available`.
- Ngắt dòng/chia slide dùng **bề rộng thật của chữ** đo từ file font (`measure.js`, opentype.js) và chiều cao dòng theo metrics font — không đếm ký tự. Keynote đôi khi giữ cache font cũ sau khi thay font (hiện font thay thế dù file đúng): kiểm chứng bằng `qlmanage -t -s 1600 -o <dir> file.pptx` (Quick Look render slide 1); khởi động lại máy là hết.
- **Tựa bài hát**: trên = "THÁNH CA <số>" (số lấy từ dòng "Thánh Ca 179 - ..." trong noi-dung.md hoặc từ `label`; không có số → "THÁNH CA"; ghi đè bằng `kicker`), dưới = **hình thức trình bày** + tên: Đơn ca / Song ca / Tam ca / Tứ ca / Tốp ca / Hợp ca / Ban… (lấy từ `label` hoặc `performerRole` nếu đó là hình thức; không có thì suy theo số người trong `performer`: 1 → Đơn ca, 2 → Song ca…). **Chức năng** tiết mục ("Hát kêu gọi", "Tôn vinh", "Dâng hiến") KHÔNG ghi `performerRole` — chỉ để ở `label` (hiện trong speaker notes). Vd "Hát kêu gọi: Ngọc Khánh" → slide ghi "Đơn ca: Ngọc Khánh".
- **3 ảnh chủ đề thay phiên**: `background.png` (ảnh chính: mở đầu, mục thường, bài giảng) + `background-2/3`; bài hát thứ i dùng ảnh i mod số_ảnh và khung cắt i mod 5. Có 1 ảnh vẫn chạy (báo "mới có 1/3").
- **Slide tĩnh giờ cầu nguyện**: sau slide tựa mỗi mục cầu nguyện (nhóm `cau-nguyen` hoặc tựa bắt đầu "Cầu nguyện") tự thêm slide nền chủ đề rất tối (~85%), logo nhỏ mờ, tên mục chữ nhỏ màu dịu. Tắt: `"quiet": false`; thêm cho mục khác: `"quiet": true`.
- **Thư mục ảnh đặc trưng còn trống**: mỗi nhóm có `assets/backgrounds/<nhóm>/prompt.md` (3 prompt gợi ý) — nhắc người dùng khi slide đặc trưng đang dùng nền chủ đề.
- **Mục "Thư viện" trong noi-dung.md** (`## Thư viện: <id> (Tên)`): `import-noi-dung.js` lưu vào `library/noi-dung/<id>.md` để các tuần sau tự dùng.
- **Kinh Thánh ngắn** (vd 1 câu): cố gắng trọn 1 slide — giảm cỡ chữ tới `sizes.scriptureMin` (67pt), tối đa 5 dòng, giãn dòng 0,9 nếu cần; lề Kinh Thánh hẹp (0,35in). Dài hơn thì tự chia slide ở dấu câu.

## Ảnh nền slide đặc trưng (assets/backgrounds/)

Các mục như cầu nguyện, dâng hiến, chào mừng, đọc Kinh Thánh, thông báo, kêu gọi, chúc phước dùng ảnh riêng do người dùng bỏ vào `assets/backgrounds/<nhóm>/` (xem README trong đó). Nhóm của mỗi mục lấy từ `bg:` trong `library/muc-chuan.yaml` (khớp đầu tựa mục), hoặc theo loại slide; `item.bg` hoặc `item.background: "cau-nguyen/x.jpg"` trong program.json để ghi đè. Thư mục trống → `chung/` → nền chủ đề. Ảnh xoay vòng theo ngày chương trình.

**Khi build báo "ẢNH NỀN CHƯA CÓ TRONG catalog.yaml"** (hoặc người dùng nói đã thêm ảnh): Claude **xem từng ảnh** (Read) rồi ghi vào `assets/backgrounds/catalog.yaml`:
- `side`: vùng trống/dịu để đặt chữ — `left` | `right` | `center` (chủ thể ảnh nằm phía đối diện). Script làm tối phía có chữ, giữ ảnh rõ phía kia.
- `accent`: màu nhấn lấy từ vùng sáng/ấm của ảnh, đủ sáng trên nền tối (vd vàng kim `E9C46A`, xanh nhạt `9FD3E6`, hồng đào `F2B8A0`).
- `text`: màu tựa — `F6EFDF` (trắng ngà, ảnh ấm) hoặc `FFFFFF` (ảnh lạnh).
- `headingFont`: chọn trong `config fonts.available` theo tinh thần ảnh: Cormorant Garamond (tĩnh lặng, cầu nguyện, chúc phước), Montserrat (hiện đại, chào mừng, thông báo), Playfair Display (trang trọng).
- `mood`: vài chữ mô tả.
Đa dạng là mục tiêu: các ảnh trong cùng chương trình nên khác font/màu nhấn khi hợp lý. Sau khi ghi catalog thì build lại và xem slide đặc trưng.
- Script tự ngắt dòng cân bằng (tránh chữ mồ côi) và tách slide thay vì thu nhỏ chữ.
- **Đa dạng hình ảnh** (`background.perSongCrop`): từ 1 ảnh chủ đề, `backgrounds.js` cắt 5 khung (nhân vật, bầu trời, mặt đất, hậu cảnh, toàn cảnh); mỗi bài hát dùng một khung theo vòng, slide tựa bài hát chia đôi (chữ trái, ảnh rõ phải). Vì vậy prompt ảnh nên có nhiều vùng đẹp: nhân vật bên phải, bầu trời có ánh sáng, mặt đất/con đường, hậu cảnh có chi tiết.
