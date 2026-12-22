// Làm sạch văn bản THÔ lấy từ CSDL bài hát (data/tccd.db) — nguồn duy nhất cho lookup-db.js và lint-db.js.
// Những lỗi dữ liệu đã gặp ở bản thật:
//   • câu Kinh Thánh dính chú thích "[note]Gi 1:20[/note]" (hàng chục nghìn câu) và thẻ <i>, <em>, <font>;
// (Đối Đáp: hàng nối bằng "…" và ghi chú trong ngoặc là chuẩn của CSDL — giữ nguyên, không xử lý ở đây.)

// bỏ chú thích tham chiếu chéo và thẻ HTML định dạng chữ, gộp khoảng trắng
// Chú thích [note]…[/note]: bỏ cả khối. CSDL có chỗ đặt dấu ")" của chú thích RA NGOÀI [/note]
// ("…(xem Thi 33:6[/note]) Ngôi Lời…", Giăng 1:1 bản 1925) → dấu ")" đó thuộc chú thích (chú thích thiếu ngoặc đóng)
// nên bỏ theo; chú thích đủ ngoặc thì ")" là của lời Kinh Thánh, giữ nguyên.
const count = (s, ch) => s.split(ch).length - 1;
const stripMarkup = (s) => String(s)
  .replace(/\[note\]([\s\S]*?)\[\/note\](\))?/gi, (_, body, close) => (close && count(body, "(") <= count(body, ")") ? ")" : ""))
  .replace(/<\/?[a-z][^>]*>/gi, "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/\s+/g, " ").trim();

// cột Loi của TC_ThanhCa → mảng dòng, bỏ khoảng trắng cuối dòng và dòng trống đầu/cuối
function songLines(loi) {
  const lines = String(loi || "").replace(/\r/g, "").split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines;
}

// những gì KHÔNG nên còn sót sau khi làm sạch (dùng cho lint-db.js và cảnh báo trong lookup-db.js)
function anomalies(text) {
  const found = [];
  if (/\[[^\]\n]*\]/.test(text)) found.push("ký hiệu [...]");
  if (/<[^>\n]+>/.test(text)) found.push("thẻ <...>");
  if (/&[a-z]+;/i.test(text)) found.push("thực thể &...;");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) found.push("ký tự điều khiển");
  return found;
}

// Khóa so khớp tựa bài: bỏ dấu, đ→d, chữ thường, chỉ giữ a-z0-9 (dùng chung cho lookup-db.js và tìm bài trên web).
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐÐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");

module.exports = { norm, stripMarkup, songLines, anomalies };
