// Làm sạch văn bản THÔ lấy từ CSDL bài hát (data/tccd.db) — nguồn duy nhất cho lookup-db.js và lint-db.js.
// Những lỗi dữ liệu đã gặp ở bản thật:
//   • câu Kinh Thánh dính chú thích "[note]Gi 1:20[/note]" (hàng chục nghìn câu) và thẻ <i>, <em>, <font>;
//   • bài Kinh Thánh Đối Đáp bị cắt một câu dài thành 2 hàng liên tiếp cùng người đọc, nối bằng "…".

// bỏ chú thích tham chiếu chéo và thẻ HTML định dạng chữ, gộp khoảng trắng
const stripMarkup = (s) => String(s)
  .replace(/\[note\][\s\S]*?\[\/note\]/gi, "")
  .replace(/<\/?[a-z][^>]*>/gi, "")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
  .replace(/\s+/g, " ").trim();

const ELL_END = /(…|\.\.\.)\.?$/;
const ELL_START = /^(…|\.\.\.)/;

// rows: [{ ht: boolean, t: string }] theo thứ tự đọc → ghép các cặp hàng bị cắt giữa chừng thành một câu
// ("…luôn,…" + "… vì biết rằng…" → "…luôn, vì biết rằng…"); dấu câu sau "…" ("khuyên bảo….") được giữ lại.
function mergeSplitRows(rows) {
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.ht === r.ht && ELL_END.test(last.t) && ELL_START.test(r.t)) {
      const tail = /(…|\.\.\.)(\.?)$/.exec(last.t)[2];
      last.t = last.t.replace(/\s*(…|\.\.\.)\.?$/, tail) + " " + r.t.replace(ELL_START, "").trim();
    } else out.push({ ht: r.ht, t: r.t });
  }
  return out;
}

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

module.exports = { stripMarkup, mergeSplitRows, songLines, anomalies, ELL_END, ELL_START };
