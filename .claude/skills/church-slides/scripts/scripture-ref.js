// Đọc tham chiếu Kinh Thánh — dùng chung cho lookup-db.js và server/key-verse.js.
// (web/src/utils/keyVerse.ts có bản TypeScript cùng quy tắc: đổi ở đây thì đổi cả bên đó.)
//
//   "17:3"   "77:11-15"   "1:14, 16"          một đoạn
//   "3:8-13; 4:6-10"                          nhiều đoạn, ngăn bằng ";" hoặc ","
//   "4:6-5:3"                                 nối đoạn: 4:6 đến HẾT đoạn 4, rồi 5:1-3
//
// Kết quả là danh sách khoảng theo thứ tự đọc: [{ chapter, from, to }]; to = Infinity nghĩa là đến hết đoạn.
const PART = /^(?:(\d{1,3})\s*:\s*)?(\d{1,3})(?:\s*[-–—]\s*(?:(\d{1,3})\s*:\s*)?(\d{1,3}))?$/;

/** "3:8-13; 4:6-5:3" → [{chapter:3,from:8,to:13}, {chapter:4,from:6,to:Infinity}, {chapter:5,from:1,to:3}]; sai dạng → null */
function parseSpec(spec) {
  const out = [];
  let chapter = null;
  for (const part of String(spec || "").split(/[;,]/)) {
    const m = PART.exec(part.trim());
    if (!m) return null;
    if (m[1]) chapter = +m[1];
    if (chapter === null) return null;
    const from = +m[2], last = m[3] ? +m[3] : chapter, to = m[4] ? +m[4] : from;
    if (last < chapter || last - chapter > 150 || (last === chapter && to < from)) return null;
    for (let c = chapter; c <= last; c++) out.push({ chapter: c, from: c === chapter ? from : 1, to: c === last ? to : Infinity });
    chapter = last;
  }
  // các khoảng liền nhau trong cùng một đoạn: xếp theo số câu (CSDL trả câu theo thứ tự này)
  for (let i = 0; i < out.length; ) {
    let j = i;
    while (j < out.length && out[j].chapter === out[i].chapter) j++;
    out.splice(i, j - i, ...out.slice(i, j).sort((a, b) => a.from - b.from));
    i = j;
  }
  return out;
}

/** Gom các khoảng liền nhau cùng đoạn: [{ chapter, ranges }] */
function byChapter(ranges) {
  const out = [];
  for (const r of ranges) {
    if (out.length && out[out.length - 1].chapter === r.chapter) out[out.length - 1].ranges.push(r);
    else out.push({ chapter: r.chapter, ranges: [r] });
  }
  return out;
}

/**
 * Câu trong program.json chỉ có số câu; suy ra số đoạn của từng câu theo thứ tự đọc.
 * Số câu không tăng nữa, hoặc ra ngoài khoảng hiện tại → sang khoảng kế.
 */
function chaptersOf(ranges, numbers) {
  if (byChapter(ranges).length === 1) return numbers.map(() => ranges[0].chapter);
  let i = 0, prev = 0;
  return numbers.map((n) => {
    const j = ranges.findIndex((r, k) => k >= i && n >= r.from && n <= r.to && (n > prev || r.chapter !== ranges[i].chapter));
    if (j >= 0) i = j;
    else if (n <= prev) { // câu gộp ("5-6") mang số nhỏ hơn đầu khoảng: vẫn là đoạn kế
      const k = ranges.findIndex((r, x) => x > i && r.chapter !== ranges[i].chapter);
      if (k >= 0) i = k;
    }
    prev = n;
    return ranges[i].chapter;
  });
}

module.exports = { parseSpec, byChapter, chaptersOf };
