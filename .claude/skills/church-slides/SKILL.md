---
name: church-slides
description: Tạo slide trình chiếu PowerPoint (.pptx 16:9) cho chương trình thờ phượng hoặc truyền giảng Tin Lành của Hội Thánh, từ bản chương trình (text/PDF), lời bài hát (text hoặc .pptx) và Kinh Thánh người dùng cung cấp; lời Thánh ca, Kinh Thánh và Kinh Thánh Đối Đáp được tự tra từ CSDL bài hát (data/tccd.db) rồi chờ người dùng xác nhận hoặc đổi. Dùng khi người dùng nói "làm slide", "slide thờ phượng", "slide truyền giảng", "chương trình Chúa nhật", "trình chiếu", hoặc đưa file chương trình/bản tin Hội Thánh.
---

# church-slides

Biến một bản chương trình Hội Thánh thành file `.pptx` để chiếu. Claude lo phần **hiểu nội dung** (đọc chương trình, ghép lời bài hát, soạn prompt ảnh) và ghi ra `program.json`; script `build.js` lo phần **dàn trang** một cách tất định.

Thư mục gốc dự án (`AutoSlides/`) là nơi chứa `config/hoi-thanh.yaml`. Mọi đường dẫn dưới đây tính từ đó.

```
config/hoi-thanh.yaml      thông tin HT, font, cỡ chữ, màu, số dòng tối đa
library/muc-chuan.yaml     các mục lặp lại → loại slide
data/tccd.db               CSDL bài hát + Kinh Thánh (SQLite, CHỈ ĐỌC, không đưa lên git) — nguồn tự điền lời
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

- **Không bao giờ tự điền lời bài hát, câu Kinh Thánh, Tín điều, lời Chúc phước từ trí nhớ.** Nguồn hợp lệ chỉ có hai, theo thứ tự ưu tiên: (1) **nội dung người dùng đã dán/đưa** (`noi-dung.md`, `.pptx`), (2) **CSDL bài hát** qua `lookup-db.js`. Thiếu cả hai → để trống, script tạo slide `[THIẾU ...]` và báo cáo. Lời Chúa và lời bài hát phải đúng từng chữ theo nguồn đó.
- **Nội dung lấy từ CSDL luôn phải được người dùng xác nhận** trước khi nhập vào `program.json`. Nội dung người dùng đã dán/sửa tay không bao giờ bị CSDL ghi đè.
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
4b. Dựng khung nội dung cho người dùng dán: `node .claude/skills/church-slides/scripts/make-noi-dung.js programs/<dir>` → tạo `noi-dung.md` có sẵn tiêu đề mọi bài hát / Kinh Thánh / Kinh Thánh Đối Đáp còn thiếu theo đúng thứ tự chương trình (không ghi đè nếu file đã có — chỉ báo mục còn thiếu tiêu đề).
4c. **Tự tra CSDL** (mọi mục còn trống: bài hát, Kinh Thánh, Kinh Thánh Đối Đáp): xem [Tự tra CSDL](#tự-tra-csdl-datatccddb) bên dưới.
    `node .claude/skills/church-slides/scripts/lookup-db.js programs/<dir>`
    Script điền vào `noi-dung.md` và in báo cáo ✅/⚠️/•. Chưa có `data/tccd.db` (mã thoát 3) → chạy `bash .claude/skills/church-slides/scripts/extract-db.sh` (lấy từ ứng dụng Trình Chiếu Cơ Đốc đã cài; báo người dùng cài ứng dụng nếu thiếu) rồi tra lại; sau mỗi lần cập nhật CSDL chạy `node .claude/skills/church-slides/scripts/lint-db.js`.
5. Viết `image-prompt.md` theo [mẫu prompt ảnh](#prompt-ảnh-nền) — **3 prompt cùng một cảnh, khác góc nhìn/khoảnh khắc** (cùng nhân vật, bảng màu, phong cách) cho `background.png`, `background-2.png`, `background-3.png`. Nếu người dùng đã có ảnh 1 → XEM ảnh rồi viết prompt 2, 3 khớp với nó.
6. Trình bày cho người dùng:
   - Bảng dàn slide: STT · mục · loại slide · nguồn nội dung (✅ có / ⚠️ thiếu) · ước tính số slide.
   - Ý tưởng hình ảnh (2–3 câu tiếng Việt) + đường dẫn `image-prompt.md`.
   - **Kết quả tra CSDL để người dùng XÁC NHẬN** (đặt trước danh sách cần bổ sung): bảng mỗi bài hát / đoạn Kinh Thánh / Đối Đáp đã tìm được gồm *mục → bài tìm được (thể loại + số + tựa), bản dịch, số câu, dòng mở đầu*; ⚠️ nêu rõ lý do (số bài không khớp tựa, trùng tựa ở bộ khác, không tìm thấy, thiếu câu Kinh Thánh, ngoài Thánh Ca 903). Hỏi: "Đúng các bài này chưa? Bài nào muốn đổi (số khác, bản dịch khác) hoặc tự dán lời?". Cách xử lý câu trả lời nằm ở mục [Tự tra CSDL](#tự-tra-csdl-datatccddb).
   - Danh sách cần bổ sung (lời bài hát, Kinh Thánh, Kinh Thánh Đối Đáp) — chỉ những mục CSDL cũng không có.
   - Nhắc: vẽ ảnh bằng prompt, lưu thành `programs/<dir>/background.png`, rồi bảo "dựng slide".
   - **HỎI phong cách thiết kế** (AskUserQuestion, luôn hỏi trước khi dựng — trừ khi `program.json` đã có `design` do người dùng chọn): xem [Phong cách thiết kế](#phong-cách-thiết-kế-design). Ghi lựa chọn vào `"design"` trong `program.json`. Người dùng muốn so sánh → dựng thử cả 3 bằng `--design=<mode>`, render, cho xem slide mở đầu + vài slide tựa/lời của mỗi bản.
   - Hỏi luôn mục nào **chỉ cần slide tựa** (Hội Thánh hát theo sách / đọc thuộc lòng) → `titleOnly: true`.
7. **Dừng.** Không dựng cho đến khi người dùng duyệt dàn slide **và xác nhận nội dung lấy từ CSDL** (hoặc nói rõ "dựng luôn với nền tạm").

### Tự tra CSDL (data/tccd.db)

`lookup-db.js` đọc CSDL ở chế độ chỉ đọc và điền vào `noi-dung.md`, đúng dạng `import-noi-dung.js` đọc được. Không cần dán gì nếu CSDL có bài.

- **Bài hát**: số trong nhãn ("Thánh ca 52", "TVCHH 12") hoặc, nếu không có số, tựa bài (bỏ dấu/hoa thường, ưu tiên Thánh Ca 903 → Tôn Vinh Chúa Hằng Hữu → bộ khác). Số và tựa không khớp → ⚠️ và **không điền** (chống gõ nhầm số). Bài ngoài Thánh Ca 903 → ⚠️ (slide tựa sẽ không ghi số).
- **Kinh Thánh**: theo `ref` ("Giăng 17:3", "Thi Thiên 77:11-15", "1 Cô-rinh-tô 9:19-27"); nhiều đoạn ngăn bằng ";", và "4:6-5:3" là từ 4:6 đến hết đoạn 4 rồi 5:1-3 ("I Ti-mô-thê 3:8-13; 4:6-5:3"); bản dịch theo `version`, **mặc định Bản Truyền Thống 1925** và ghi tên bản vào tiêu đề. Tên sách khác nhau giữa các bản được xử lý (Thi-thiên / Thánh Thi). Câu gộp ("1-2") và câu thiếu trong CSDL được báo ⚠️.
- **Kinh Thánh Đối Đáp số N** (mục `reading` có `content: kinh-thanh-doi-dap-N`, tiêu đề `## Kinh Thánh Đối Đáp số N (Tựa)`): điền dạng `HD:` / `HT:`, **nguyên văn CSDL** — giữ từng hàng, kể cả hàng nối bằng "…" và ghi chú trong ngoặc; chỉ gộp khoảng trắng/xuống dòng giữa câu. Không ghép, không sửa chữ. `import-noi-dung.js` nhập vào `lines` của mục.
- **Tín điều, Chúc phước**: luôn chỉ slide tựa (Hội Thánh đọc thuộc lòng) — không tra, không dán, không báo thiếu.
- **Ưu tiên**: nội dung dán tay > CSDL > trống. Mục đã điền từ CSDL có dòng `<!-- csdl:<mã> ... -->` dưới tiêu đề. Người dùng sửa chữ trong mục đó (kể cả một chữ) thì chạy lại script vẫn **giữ nguyên**. Mục đã có `lyrics`/`verses` trong `program.json` bị bỏ qua.

Xử lý câu trả lời của người dùng (luôn chạy lại báo cáo và cho xem lại các mục đổi):

| Người dùng nói | Làm |
|---|---|
| Đúng hết | Sang Bước 2 (nhập vào `program.json`). Mục ⚠️ còn lại: hỏi từng mục hoặc để trống. |
| Đổi bài X thành số N | `lookup-db.js programs/<dir> --only "<một phần tiêu đề>" --so N` — đổi cả tựa trong `program.json` và tiêu đề trong `noi-dung.md` (nhãn chỉ đổi nếu là "Thánh ca [số]"; nhãn như "Đơn ca", "Hát kêu gọi" giữ nguyên). |
| Đổi bản dịch | `--only "<ref>" --ban "<tên bản dịch>"` (vd "Bản Dịch Mới", "Bản Phổ Thông"). |
| Tự dán lời | Dán vào `noi-dung.md` dưới đúng tiêu đề (xoá dòng `<!-- csdl:... -->` nếu muốn) — từ đó CSDL không đụng tới. Muốn CSDL ghi đè lại: `--ghide`. |
| Bài đó không có trong CSDL | Để người dùng dán lời; hoặc hỏi lại tựa/số đúng. |

`--dry` chỉ in báo cáo, không ghi file. Script không bao giờ ghi vào CSDL.

Khi gặp mục lặp lại chưa có trong `muc-chuan.yaml` → thêm vào.

## Bước 2 — Dựng và tự kiểm tra

Nếu có `noi-dung.md` mới/đã sửa (kể cả phần tự điền từ CSDL **đã được người dùng xác nhận**) → nhập lời và Kinh Thánh vào `program.json` bằng script (không chép tay — dễ sai chữ):

```bash
node .claude/skills/church-slides/scripts/import-noi-dung.js programs/<dir>
```

Script ghép theo tên bài, hiểu cả `[C1]/[ĐK]` lẫn `Câu 1:/Điệp khúc:` (điệp khúc chép lặp lại vẫn đúng thứ tự), bỏ dòng tựa "Thánh Ca 516 - ...", chỉ sửa định dạng (Ð→Đ, "Giê - xu"→"Giê-xu", tách 2 câu chung 1 dòng). Đọc báo cáo: `⚠️` = không khớp tên bài hoặc thiếu tên bản dịch Kinh Thánh → báo người dùng. Mục `## Thư viện: …` của `noi-dung.md` cũ được bỏ qua (không còn thư viện nội dung). Sau đó nếu Kinh Thánh có câu gốc trùng chủ đề, chép `keyVerseText` vào mục `sermon`.

```bash
node .claude/skills/church-slides/scripts/build.js programs/<dir>
.claude/skills/church-slides/scripts/render.sh programs/<dir>/output/<dir>.pptx <scratchpad>/<dir>
```

- `build.js` in đường dẫn file và danh sách **CÒN THIẾU** (cũng ghi vào `output/thieu.txt`). Không có `background.png` → dùng nền tạm.
- `build.js` tự chạy `check-pptx.js` (ước lượng chiều cao chữ bằng bề rộng chữ thật): **❌ LỖI BỐ CỤC** (chữ/hình ra ngoài mép slide, mã thoát 3) phải sửa trước khi đưa người dùng; **⚠️ CẢNH BÁO** (chữ dài hơn khung) thì xem đúng slide đó. Thử phong cách khác hoặc thử sửa bố cục mà không ghi đè `output/` của chương trình: `--out=<thư-mục-tạm>`.
- Đầu ra `output/`: `<dir>.pptx`, `fonts/` (chỉ font slide thật sự dùng, đọc từ XML), `CAI-FONT.txt` (hướng dẫn cài Windows/Mac), và **`<dir>.zip`** gói cả ba — đây là file đưa cho người dùng mang sang máy chiếu.
- `render.sh` thoát Keynote trước (tránh xuất nhầm tài liệu cũ còn mở), mở file, xuất PNG từng slide và ghép `contact-N.jpg` (12 slide/ảnh); in thư mục kết quả. Lỗi `Connection is invalid (-609)` → `osascript -e 'tell application "Keynote" to quit'` rồi chạy lại.
- Lần dựng đầu: xem **mọi** `contact-*.jpg`. Từ lần dựng thứ hai chỉ xem lại slide đã sửa (đọc thẳng `render-*.NNN.png` của slide đó) và slide 1. Soát: chữ tràn/bị cắt, chữ mồ côi ở tựa, dấu tiếng Việt lỗi, chữ chồng lên nhau, độ tương phản trên ảnh nền thật. Sửa trong `program.json` (nội dung) hoặc `config/hoi-thanh.yaml` (cỡ chữ, màu, độ tối nền) rồi dựng lại. Chỉ sửa `build.js` khi lỗi là do bố cục chung.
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

Trường chung của mỗi item: `kind`, `title`, `n` (số thứ tự nếu chương trình có đánh số), `person` (người phụ trách → speaker notes), `showPerson` (ghi đè), `notes` (ghi chú thêm cho người bấm slide), `titleOnly` (`song`/`reading`: chỉ 1 slide tựa, không chiếu lời, không báo thiếu — vd thánh ca mở đầu Hội Thánh hát theo sách, **Bài Tín Điều Các Sứ Đồ** (Hội Thánh đọc thuộc lòng — mặc định `titleOnly: true`)).

Trường cấp chương trình: `"design": "co-dien" | "hien-dai" | "sang-tao"` (kèm `"openingStyle"` khi là `sang-tao`) — phong cách thiết kế (xem dưới). `"pha-cach"` đã bỏ: chương trình cũ còn ghi giá trị này được dựng bằng `co-dien`.

| kind | Trường riêng | Sinh ra |
|---|---|---|
| `item` | — | 1 slide tựa |
| `song` | `label` ("Thánh ca 26", "Đơn ca", "Hát kêu gọi"...), `performer`, `performerRole`, và **một trong**: `lyrics: {order: ["C1","ĐK","C2","ĐK"], sections: {"C1": [dòng...], "ĐK": [...]}}` hoặc `pptx: "bai-hat/x.pptx"` | slide tựa + slide lời (ĐK in nghiêng; không để slide trơ trọi 1 dòng: dàn lại số dòng, cùng lắm thu chữ tới `sizes.lyricsMin`). Dòng `""` trong section = gợi ý ngắt slide. File pptx: giữ cách chia slide gốc, bỏ slide tựa nếu trùng tên bài |
| `scripture` | `ref`, `version`, `verses: [{n: 19, text}]`, `keyVerse: {ref, text}` | slide tham chiếu + **mỗi câu 1 slide** + slide câu gốc. Cỡ chữ tự chọn **lớn nhất trong 75→65pt** (`sizes.scriptureMax/Min`) mà vẫn hiện trọn câu; câu dài hơn cả ở 65pt → tách ở dấu câu, mỗi mảnh lại phóng to tối đa, nối bằng "…" cuối/đầu slide. Câu gốc: serif nghiêng (`fonts.keyVerse`), trọn 1 slide ở cỡ lớn nhất trong 70→56pt (`sizes.keyVerseMax/Min`). Tên bản dịch **không hiện trên slide** (chỉ ở speaker notes; bật lại: `scripture.showVersion: true` trong config) |
| `reading` | `subtitle`, `content` (`kinh-thanh-doi-dap-N`, hoặc `tin-dieu-cac-su-do` = chỉ tựa), `lines: ["HD: ...", "HT: ...", ""]` | slide tựa + slide đối đáp (HT màu vàng đậm — **không** có dòng chú thích "Hướng dẫn · Hội Thánh"). **Không bao giờ để chữ trắng (HD) và chữ vàng (HT) chung một slide** — mỗi lượt HD/HT liền nhau dồn riêng. **Nhiều chữ mỗi slide, ưu tiên 4–5 dòng** (`reading-pack.js`, người dùng chốt): cả lượt đọc (giữa 2 dòng trống) ≤ 5 dòng → 1 slide; không thì dồn các câu tới 4–5 dòng, câu làm slide vượt 5 dòng thì **tách ở dấu câu để slide đủ 4 dòng** (không được thì 5), phần còn lại sang slide sau — **có "…" ở cuối slide trước và đầu slide sau**; hai hàng CSDL nối bằng "…" mà nằm chung một slide thì nối lại thành một câu, bỏ "…" (chỉ lúc hiển thị, dữ liệu giữ nguyên); slide đã ≥ 4 dòng thì câu kế sang slide mới; không tách nếu chỉ còn mẩu 1 dòng ở cuối lượt. Cỡ chữ 75→60pt (`sizes.readingMax/Min`; 60pt = 5 dòng, 65pt chỉ 4). Web xem trước theo cùng quy tắc (`web/src/utils/readingPack.ts`, số dòng ước lượng). Dòng "— Thi-thiên 118:1-21" đi kèm slide cuối (chữ nhỏ màu nhấn) |
| `sermon` | `kicker` ("Giảng lời Chúa"/"Giảng Tin Lành"), `ref`, `keyVerseText`, `keyVerseRef`, `points: [{marker: "I", text, ref}]` | slide tựa bài giảng (+ slide dàn ý nếu có `points`) |
| `announcements` | `announcements: [câu...]` (mỗi ý một câu gọn, viết lại từ bản tin) | slide tựa + các slide thông báo **canh trái, chấm tròn màu nhấn làm đầu dòng**; nhãn trước dấu ":" (mốc thời gian, "Bài đọc Kinh Thánh"…) nằm riêng 1 dòng màu nhấn đậm (tự thu nhỏ riêng nhãn để vừa 1 dòng), nội dung ở dòng dưới. **Mỗi thông báo hiện trọn trên 1 slide**: cỡ chữ lớn nhất trong 66→55pt (`sizes.announcementMax/Min`; thông báo rất dài thu tiếp tới 40pt); tối đa 3 thông báo liền nhau vừa chung ở 60pt thì gộp; chỉ khi ở 55pt vẫn không vừa mới tách ở dấu câu (slide đầu chừa dòng nhãn), nối "…". Viết `announcements` dạng "<mốc>: <nội dung>" để có nhãn |
| `closing` | `content` (id library) hoặc `text` | slide kết có logo |

Mục con không đánh số (vd 2 thánh ca dưới "Giới thiệu và tôn vinh Chúa") → item riêng, không có `n`.

## Prompt ảnh nền

Ảnh **không có chữ** — mọi chữ do PowerPoint đặt (AI vẽ chữ tiếng Việt hay sai dấu), kể cả ảnh bìa "đã có chữ sẵn" (chỉ chừa chỗ trống). Viết `image-prompt.md` gồm: ý tưởng (tiếng Việt, 2–3 câu) → prompt tiếng Anh → bảng màu gợi ý. Web ghép prompt bằng `server/image-prompt.js` (AI chỉ điền cảnh/hậu cảnh/ánh sáng/cảm xúc); làm tay thì theo cùng khung:

```
<Chất liệu theo design>, 16:9 landscape, high resolution[, same style, palette and characters as the previous image].
<Hoàn thiện theo design>.
Theme: "<chủ đề tiếng Anh>" (<tham chiếu>). [<Góc máy>.] <Cảnh chính: nhân vật/biểu tượng lấy từ đoạn Kinh Thánh>. <Bố cục theo design — co-dien: chủ thể thấp trong khung hoặc sát hai mép, chừa vùng giữa; hien-dai: chủ thể trong 40% bên phải. Có người thì nhìn từ phía sau, không thấy mặt — hoặc "no people in the scene">.
<Hậu cảnh>. <Ánh sáng — đổi theo tuần: bình minh, hoàng hôn, trời mây, sau mưa, chạng vạng, đêm trăng, đèn dầu…>.
[Seasonal atmosphere: <dịp> — subtle touches such as <2–3 motifs trong library/mua-le.yaml>.]
[Additional request: <ý thêm của người dùng>.]
Color palette: <màu nền + màu nhấn của bảng màu slide, thêm ≤2 màu của dịp>. <Ánh sáng theo design>, <cảm xúc>, uncluttered.
<Vùng đặt chữ theo design — xem bảng dưới>
Include several distinct beautiful regions — the main figure, an expanse of luminous sky, textured ground or a path, and a softly detailed background — so the image can be cropped into multiple close-ups.
Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image.
Avoid: depicting the face of Jesus, gore, kitsch, oversaturated colors, busy details[, avoid của dịp và của design].
```

| design | Chất liệu | Hoàn thiện |
|---|---|---|
| `co-dien` | Luminous classical oil-painting style illustration | rich brushwork, radiant glazed light, airy bright tones, timeless sacred-art atmosphere — **tông sáng, ấm, tươi vui** (người dùng chốt: không tối/buồn) |
| `hien-dai` | Modern cinematic fine-art photograph, minimalist composition | shallow depth of field, soft natural light, gentle film grain, clean negative space |

| design | Vùng đặt chữ (dòng bắt buộc trong prompt) | Nền slide tương ứng |
|---|---|---|
| `co-dien` | The CENTRE of the frame (the middle 60% of the width, from the upper third to the lower third) is calm, open and low-detail (open luminous sky, gentle haze, soft even tones) so centred overlaid text stays readable; detail and the main subject gather toward the edges and the bottom. The whole image stays bright and well lit. | slide mở đầu + tựa bài hát **thấy trọn ảnh**: không làm mờ, chỉ phủ tối nhẹ hình elip sau khối chữ (`centerFade`, `background.center` trong config), chữ có bóng đổ đậm; khung cắt bài hát: dưới / trời / mép trái / mép phải / toàn cảnh |
| `hien-dai` | The LEFT 55% of the frame is calm, low-detail and naturally darker (sky, mist, soft shadow) so overlaid text stays readable. | nửa trái mờ + tối ~50%, rõ đều dần sang phải (`leftFade`); khung cắt: chủ thể bên phải / trời / đất / hậu cảnh trái / toàn cảnh |

**Không lặp nhàm chán.** Mỗi dịp lễ có nhiều cảnh (`scenes` trong `library/mua-le.yaml`); Chúa nhật thường lấy cảnh trong `library/canh-anh.yaml` theo từ khoá chủ đề, rồi theo sách của đoạn đọc (Thi-thiên → thơ ca, Phúc Âm → Ga-li-lê…). Góc máy, ánh sáng, hậu cảnh, bố cục luân phiên theo ngày + chủ đề của chương trình; "Tạo lại prompt" sang biến thể kế. Cảnh ảnh chính đã dùng ghi ở `programs/<dir>/anh-prompt.json`; chương trình sau tránh cảnh của 6 chương trình gần nhất (có AI: gửi danh sách đó để AI không vẽ na ná, nhiệt độ 0,8). Làm tay cũng vậy: đừng dùng lại cảnh và ánh sáng của tuần trước.

**Dịp lễ** (Giáng Sinh, Thương khó, Phục Sinh, Tết, Tạ ơn…): `library/mua-le.yaml` — từ khoá, khoảng ngày (theo tháng, theo Phục Sinh, theo Tết), motifs, màu, điều cần tránh, bảng màu slide. Tự nhận diện theo ngày + chủ đề/tên bài hát (`server/seasons.js`); `program.json` ghi `"season": "<id>"` hoặc `"none"` để chọn tay, `"imageNote"` cho ý thêm. Thêm dịp mới chỉ cần thêm mục vào file yaml.

Chọn `palette.accent` (màu chữ nhấn) hợp với ảnh: nền ấm/vàng → accent vàng kim nhạt `F2C46D`; nền xanh lạnh → vàng ấm `E9C46A`; nền đỏ/đất → kem `F6E7C1`. Chữ chính luôn trắng — biến thể nền đã được làm tối để đảm bảo tương phản.

## Điều chỉnh thường gặp

- Cỡ chữ, số dòng/slide, độ mờ/tối nền, viết hoa tựa: `config/hoi-thanh.yaml` (người dùng chốt: lời bài hát **70pt** tối đa 4 dòng/slide; Kinh Thánh **75→65pt**, đối đáp **75→60pt** (4–5 dòng/slide), thông báo **60→55pt** — tự chọn cỡ lớn nhất mà hiện trọn nội dung, xem `fitBlock()`; vùng chữ tính có chừa lề + khoảng sau đoạn, đã đo thực tế trên Keynote; **mọi tựa viết HOA** — `uppercaseTitles: true`). Trong `program.json` cứ ghi tựa bình thường, script tự viết hoa.
- Font (thêm Anton, Pacifico cho slide mở đầu sáng tạo): Playfair Display (tiêu đề) + Be Vietnam Pro (nội dung); slide đặc trưng có thể dùng Cormorant Garamond / Montserrat. File ở `assets/fonts/` — **phải cài trên máy chiếu**. **Chỉ dùng font TĨNH** (mỗi độ đậm 1 file, vd `Montserrat-Bold.ttf`), không dùng file `[wght]` (variable) — hệ điều hành đăng ký sai tên họ → PowerPoint/Keynote thay font khác. Thêm font mới: tải bản tĩnh (Google Fonts CSS API với UA cũ trả về .ttf tĩnh), kiểm tra đủ dấu tiếng Việt, thêm vào `measure.js` (FILES) và `config fonts.available`.
- **Ngắt dòng** (`balance()` trong build.js) là quy hoạch động trên toàn đoạn, số dòng ít nhất, chọn chỗ ngắt có chi phí nhỏ nhất: các dòng đều nhau; thưởng ngắt sau dấu câu / trước hư từ / trước danh xưng viết hoa; phạt hư từ cuối dòng ("của", "và"…), mẩu ngắn treo sau dấu câu ("lên, tay"), dòng 1 chữ. **Không bao giờ tách**: danh xưng/tên riêng viết hoa liền nhau ("Đức Giê-hô-va", "Đức Chúa Trời"), số câu với chữ sau nó, và từ ghép trong `COMPOUNDS` ("công tác", "bênh vực", "tay hữu"…). Thấy từ ghép bị tách trong slide → thêm vào `COMPOUNDS` rồi dựng lại. "(Sê-la)" và mẩu 1 chữ tự dính vào mệnh đề trước khi chia slide Kinh Thánh.
- Ngắt dòng/chia slide dùng **bề rộng thật của chữ** đo từ file font (`measure.js`, opentype.js) và chiều cao dòng theo metrics font — không đếm ký tự. Keynote đôi khi giữ cache font cũ sau khi thay font (hiện font thay thế dù file đúng): kiểm chứng bằng `qlmanage -t -s 1600 -o <dir> file.pptx` (Quick Look render slide 1); khởi động lại máy là hết.
- **Tựa bài hát**: trên = "THÁNH CA <số>" (số lấy từ dòng "Thánh Ca 179 - ..." trong noi-dung.md hoặc từ `label`; không có số → "THÁNH CA"; ghi đè bằng `kicker`), dưới = **hình thức trình bày** + tên: Đơn ca / Song ca / Tam ca / Tứ ca / Tốp ca / Hợp ca / Ban… (lấy từ `label` hoặc `performerRole` nếu đó là hình thức; không có thì suy theo số người trong `performer`: 1 → Đơn ca, 2 → Song ca…). **Chức năng** tiết mục ("Hát kêu gọi", "Tôn vinh", "Dâng hiến") KHÔNG ghi `performerRole` — chỉ để ở `label` (hiện trong speaker notes). Vd "Hát kêu gọi: Ngọc Khánh" → slide ghi "Đơn ca: Ngọc Khánh".
- **3 ảnh chủ đề thay phiên**: `background.png` (ảnh chính: mở đầu, mục thường, bài giảng) + `background-2/3`; bài hát thứ i dùng ảnh i mod số_ảnh và khung cắt i mod 5. Có 1 ảnh vẫn chạy (báo "mới có 1/3").
- **Mục cầu nguyện chỉ có 1 slide tựa** (người dùng đã bỏ slide tĩnh nền đen sau tựa — không thêm lại).
- **Tựa có dấu gạch** ("Thông báo – Cảm tạ – Cầu thay", "Cầu nguyện chung - Hát tôn vinh"): khi phải xuống dòng, script ngắt ở dấu gạch ĐẦU TIÊN và bỏ dấu đó → "THÔNG BÁO" / "CẢM TẠ – CẦU THAY". Tựa ưu tiên ít dòng (thu nhỏ tới 80% trước khi xuống thêm dòng).
- **Thư mục ảnh đặc trưng còn trống**: mỗi nhóm có `assets/backgrounds/<nhóm>/prompt.md` (3 prompt gợi ý) — nhắc người dùng khi slide đặc trưng đang dùng nền chủ đề.
- **Mục đọc** (`reading`): chỉ Kinh Thánh Đối Đáp có slide lời (từ `lines`; thiếu → slide `[THIẾU]`). Mục đọc khác (Tín điều) và slide kết (Chúc phước, Thông công) chỉ có tựa, trừ khi chương trình tự ghi `lines`/`text`.
- **Kinh Thánh**: thứ tự ưu tiên = (1) mỗi câu 1 slide → (2) chữ to nhất có thể (75pt) → (3) thu nhỏ dần tới 65pt (giãn dòng 1.0, rồi 0.92) để câu khỏi sang trang → (4) chỉ khi 65pt vẫn không vừa mới tách câu ở dấu câu, nối "…". Lề Kinh Thánh hẹp (0,35in).

## Phong cách thiết kế (design)

Chọn bằng `"design"` trong program.json (mặc định `config design.mode`); dựng thử: `build.js programs/<dir> --design=<mode>`. Lời bài hát / Kinh Thánh luôn căn giữa, cùng cỡ chữ ở mọi phong cách — chỉ phần tựa, nhãn, slide mở đầu thay đổi.

| mode | Tinh thần | Tựa mục / bài hát | Nhãn đầu slide nội dung | Mở đầu |
|---|---|---|---|---|
| `co-dien` | trang nghiêm, truyền thống | căn giữa, thập tự trang trí, Playfair Display (cả tựa bài hát) | chữ nhỏ căn giữa | **căn giữa slide** (logo · hệ phái · chi hội · thập tự · tựa · chủ đề · câu gốc · tên) |
| `hien-dai` | gọn, hiện đại | căn trái, thanh màu nhấn dọc, Montserrat | chữ HOA giãn rộng + vạch nhấn | căn trái, Montserrat |
| `sang-tao` | slide mở đầu như áp phích, mỗi tuần một kiểu | theo `base` của kiểu | theo `base` của kiểu | theo `"openingStyle"` (bảng dưới) |

**`sang-tao`** — slide **mở đầu** theo kiểu; mọi slide khác theo bố cục `base` và **cùng tông với slide mở đầu** (người dùng chốt 26/12/2026: không để mở đầu sáng mà slide tựa, slide lời lại tối): nền phủ màu giấy của kiểu thay vì phủ đen, chữ / màu nhấn / font tựa lấy từ kiểu (`followLook` trong opening-creative.js, `wash` trong backgrounds.js). Kiểu nền sáng → chữ đậm, không bóng đổ. Kiểu khai báo ở `scripts/opening-styles.js` (chất liệu, vùng chữ, màu, font — nguồn duy nhất, `server/image-prompt.js` đọc cùng file), dàn chữ ở `scripts/opening-creative.js`. Chủ đề tự chia 1–3 dòng lấp đầy bề ngang; lời câu gốc hiện khi mục Kinh Thánh có `keyVerse.text`; nền tự phủ thêm màu giấy sau chữ khi ảnh rối hoặc sai tông. Chưa có ảnh thì dùng nền vẽ sẵn của kiểu. Riêng khi ảnh chính có chữ in sẵn (`openingHasText`): không có kiểu để theo, slide sau giữ chữ trắng trên nền tối.

**Slide chủ đề** (người dùng yêu cầu 26/12/2026, **mọi phong cách**): slide 2, ngay sau slide mở đầu. Nền là chính nền slide mở đầu làm nhạt thành hình chìm vào màu giấy (`themeBackground`) tới khi đạt chuẩn `CALM` (người dùng sẽ đặt nội dung bài giảng lên đó: chữ tương phản ≥ 7:1 ở mọi điểm, sáng tối gần như đều); chủ đề + câu gốc nằm gọn trong dải **nhỏ** trên cùng (khoảng 1/6 slide, đừng phóng to), **phần dưới cố ý để trống** để chiếu nội dung khác, không thêm gì vào đó. `co-dien` / `hien-dai` dùng màu của bảng màu chương trình (`plainStyle`). Ảnh chính có chữ in sẵn thì lấy nền phụ. Không có cả chủ đề lẫn câu gốc thì không dựng slide này.

| openingStyle | Tranh | Chữ | base |
|---|---|---|---|
| `minh-hoa-sang` (mặc định) | minh họa phẳng, mảng cong, vân giấy | đậm trên nền kem, dải tên ở đáy | hien-dai |
| `hinh-bong-dem` | hình bóng trên trời đêm, một điểm sáng | sáng trên nền tối | hien-dai |
| `cat-giay` | cắt giấy nhiều lớp làm khung | đậm, căn giữa | co-dien |
| `mau-nuoc` | màu nước loang trên giấy trắng | đậm, căn trái | hien-dai |
| `vet-co` | ảnh sáng cắt trong vệt cọ, bên trái | phải; dòng đầu đen, dòng sau đỏ Anton | hien-dai |
| `dong-que` | tranh nét mực + màu nước, cảnh ở nửa dưới | ngang suốt phía trên | co-dien |
| `troi-song` | trời xanh, dải sóng ở đáy | trái, chủ đề hơi nghiêng; câu gốc trong dải sóng | hien-dai |
| `mang-cheo` | ảnh hoàng hôn bên phải, viền trắng | giữa mảng nâu mũi tên | hien-dai |
| `khung-bo` | tranh Kinh Thánh trong khung bo góc | trái, nền trắng, khối cam | hien-dai |
| `vong-cung` | ảnh trong cung tròn bên trái | phải; dòng đầu chữ viết tay Pacifico | hien-dai |
| `luc-giac` | ảnh trong lục giác, nền là chính ảnh đó phủ mờ | phải, căn phải, nhãn đỏ gạch | hien-dai |
| `khoi-dat` | ảnh nâu vàng trong khối hình ở giữa | trái; tên người ở cột phải | hien-dai |
| `chuyen-sac` | ảnh tĩnh vật, phủ đỏ chuyển sắc từ trái | trái, chữ trắng | hien-dai |

Chín kiểu từ `vet-co` trở xuống giữ màu riêng (không theo bảng màu); hình khối, màu, font, vị trí chữ ở `scripts/opening-frames.json` (web đọc cùng file). Ảnh trong khung được cắt quanh chủ thể nên prompt yêu cầu chủ thể ở giữa. Chủ đề dạng "Loạt bài: Tựa bài" → phần trước dấu hai chấm thành dòng nhỏ.

Thêm kiểu có khung: thêm vào `opening-frames.json` và phần mô tả ảnh `FRAME_IMAGES` trong `opening-styles.js`, `OpeningStyle` trong `types.ts`, tên trong `vi.ts`. Kiểu vẽ phủ kín: thêm vào `opening-styles.js` và `PAINTED_STYLES` trong `web/src/data/defaults.ts`. Mỗi tuần nên đổi kiểu. Mỗi kiểu có mục `MATCH` (hợp chủ đề nào) trong `opening-styles.js`: web dùng để tự chọn kiểu, khi làm tay thì đọc ở đó để đề xuất.

**Không dùng chữ/số in mờ cỡ lớn làm nền** (số thứ tự mục sau tựa, số câu / "ĐK" ở góc slide lời) — người dùng đã thử và bỏ, không thêm lại ở phong cách nào. **Nền slide tựa đồng nhất** (người dùng chốt): MỌI slide tựa — mục, Kinh Thánh, thánh ca, ảnh đặc trưng "giữa" — dùng chung một kiểu nền (`titleCard` trong backgrounds.js, master `HEAD`): co-dien = mờ nhẹ cả ảnh (`background.center.titleBlur`) + tối nhẹ sau chữ ở giữa (cả bài giảng, slide kết); hien-dai = nửa trái mờ (blur 12) + phủ tối ~50%, từ giữa sang phải rõ ĐỀU dần, rõ hẳn gần mép phải (`background.opening`: solid 0.5 → clearAt 0.95), chữ bên trái — mọi slide tựa và mọi ảnh đặc trưng (kể cả ảnh ghi side right/center) đều theo kiểu này, trừ slide kết luôn căn giữa. Slide câu gốc giữ nền mờ đều (`TITLE`). **Đã bỏ `pha-cach`** (người dùng chốt 25/12/2026) — không thêm lại. Thêm phong cách mới: thêm vào `DESIGN_MODES`, viết hàm tựa riêng (như `titleModern`), nhánh trong `header()` và hàm slide mở đầu (`openingCenter` / `openingLeft`), chọn bố cục nền (`makeVariants(..., "center" | "left")`) và vùng đặt chữ của prompt (`server/image-prompt.js`).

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
