// Đo bề rộng chữ THẬT từ file font (opentype.js) — để tự ngắt dòng / chia slide khớp với PowerPoint.
// width(text, family, pt, {bold, italic}) → inch.
const fs = require("fs");
const path = require("path");
const opentype = require("opentype.js");

let FONTDIR = null;
const cache = {};

// tên font → file trong assets/fonts. Chỉ dùng font TĨNH (mỗi độ đậm 1 file): font biến thiên (variable)
// bị macOS/Windows đăng ký sai tên họ ("Montserrat Thin"...) → PowerPoint/Keynote thay bằng font khác.
const FILES = {
  "Be Vietnam Pro": { regular: "BeVietnamPro-Regular.ttf", bold: "BeVietnamPro-Bold.ttf", italic: "BeVietnamPro-Italic.ttf" },
  "Playfair Display": { regular: "PlayfairDisplay-Regular.ttf", bold: "PlayfairDisplay-Bold.ttf", italic: "PlayfairDisplay-Italic.ttf" },
  "Cormorant Garamond": { regular: "CormorantGaramond-Regular.ttf", bold: "CormorantGaramond-Bold.ttf", italic: "CormorantGaramond-Italic.ttf" },
  "Montserrat": { regular: "Montserrat-Regular.ttf", bold: "Montserrat-Bold.ttf" },
  // chỉ có một độ đậm: đừng đặt bold (PowerPoint sẽ tự làm đậm giả)
  "Anton": { regular: "Anton-Regular.ttf" },
  "Pacifico": { regular: "Pacifico-Regular.ttf" },
};
const SAFETY = 1.03; // dự phòng cho khác biệt render giữa PowerPoint / Keynote / Google Slides

function init(fontDir) { FONTDIR = fontDir; }

function load(file) {
  if (!cache[file]) {
    const b = fs.readFileSync(path.join(FONTDIR, file));
    cache[file] = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  }
  return cache[file];
}

function width(text, family, pt, { bold = false, italic = false } = {}) {
  const f = FILES[family] || FILES["Be Vietnam Pro"];
  let file = f.regular, synthBold = false;
  if (bold && f.bold) file = f.bold;
  else if (italic && f.italic) file = f.italic;
  if (bold && !f.bold) synthBold = true;
  const em = load(file).getAdvanceWidth(text, 1);
  return (em * pt / 72) * SAFETY * (synthBold ? 1.08 : 1);
}

// chiều cao 1 dòng (inch) theo metrics của font (winAscent + winDescent) × giãn dòng
function lineHeight(family, pt, spacing = 1) {
  const f = FILES[family] || FILES["Be Vietnam Pro"];
  const font = load(f.regular);
  const os2 = font.tables.os2;
  const em = (os2.usWinAscent + os2.usWinDescent) / font.unitsPerEm;
  return em * (pt / 72) * spacing;
}

module.exports = { init, width, lineHeight, FILES };
