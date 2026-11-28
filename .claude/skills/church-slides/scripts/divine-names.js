// Chuẩn hoá danh xưng của Đức Chúa Trời trong lời bài hát / Kinh Thánh.
//  - fixNames(text): tự sửa các danh xưng KHÔNG THỂ NHẦM (viết hoa, bỏ khoảng trắng thừa quanh gạch nối).
//    Giữ nguyên dạng gốc: "Jê-sus" (thánh ca) và "Jêsus" (Kinh Thánh 1925) đều đúng — chỉ sửa hoa/thường, khoảng trắng.
//  - findAmbiguous(text): trả về các từ PHỤ THUỘC NGỮ CẢNH đang viết thường (ngài, chúa, cha, đấng, vua...)
//    để Claude/người dùng xem lại. KHÔNG tự sửa: "Ngài quan án" (Phi-lát), "cha mẹ"... là người.
// Thêm danh xưng mới vào SAFE khi gặp.

const L = "\\p{L}";
const word = (src) => new RegExp(`(?<!${L})${src}(?!${L})`, "giu");

// [mẫu regex (không phân biệt hoa thường), dạng chuẩn]
const SAFE = [
  ["đức\\s+chúa\\s+trời", "Đức Chúa Trời"],
  ["đức\\s+chúa\\s+cha", "Đức Chúa Cha"],
  ["đức\\s+thánh\\s+linh", "Đức Thánh Linh"],
  ["đức\\s+giê\\s*-\\s*hô\\s*-\\s*va", "Đức Giê-hô-va"],
  ["giê\\s*-\\s*hô\\s*-\\s*va", "Giê-hô-va"],
  ["chúa\\s+trời", "Chúa Trời"],
  ["chúa\\s+cha", "Chúa Cha"],
  ["chúa\\s+con", "Chúa Con"],
  ["thánh\\s+linh", "Thánh Linh"],
  ["thánh\\s+thần", "Thánh Thần"],
  ["thượng\\s+đế", "Thượng Đế"],
  ["đấng\\s+christ", "Đấng Christ"],
  ["đấng\\s+cứu\\s+thế", "Đấng Cứu Thế"],
  ["đấng\\s+tạo\\s+hóa", "Đấng Tạo Hóa"],
  ["đấng\\s+tạo\\s+hoá", "Đấng Tạo Hoá"],
  ["em\\s*-\\s*ma\\s*-\\s*nu\\s*-\\s*ên", "Em-ma-nu-ên"],
  ["j[êe]\\s*-\\s*sus", "Jê-sus"],
  ["j[êe]sus", "Jêsus"],
  ["gi[êe]\\s*-\\s*xu", "Giê-xu"],
  ["gi[êe]xu", "Giê-xu"],
  ["christ", "Christ"],
];
const SAFE_RE = SAFE.map(([src, to]) => [word(src), to]);

// Viết thường các từ này thường là lỗi khi chỉ về Chúa — nhưng cũng có thể chỉ người → chỉ cảnh báo.
const AMBIGUOUS = ["ngài", "chúa", "cha", "đấng", "vua", "thầy", "thần linh", "chiên con", "con trời", "con người"];
const AMB_RE = AMBIGUOUS.map((w) => [w, new RegExp(`(?<!${L})${w.replace(/ /g, "\\s+")}(?!${L})`, "gu")]); // phân biệt hoa thường

function fixNames(text) {
  if (typeof text !== "string") return text;
  let t = text;
  for (const [re, to] of SAFE_RE) {
    // giữ nguyên nếu cả cụm đang VIẾT HOA TOÀN BỘ (tựa bài)
    t = t.replace(re, (m) => (m === m.toUpperCase() && m !== m.toLowerCase() ? to.toUpperCase() : to));
  }
  return t;
}

function findAmbiguous(text) {
  if (typeof text !== "string") return [];
  const hits = [];
  for (const [w, re] of AMB_RE) { re.lastIndex = 0; if (re.test(text)) hits.push(w); }
  return hits;
}

module.exports = { fixNames, findAmbiguous };
