// Ghép các ảnh slide thành lưới có đánh số (12 slide/ảnh) để soát nhanh.
//   node contact-sheet.js <thư-mục-ảnh>
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

(async () => {
  const dir = path.resolve(process.argv[2]);
  const files = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f) && !f.startsWith("contact")).sort();
  const COLS = 3, PER = 12, TW = 640, TH = 360, PAD = 8, LABEL = 28;
  for (let page = 0; page * PER < files.length; page++) {
    const batch = files.slice(page * PER, page * PER + PER);
    const rows = Math.ceil(batch.length / COLS);
    const W = COLS * (TW + PAD) + PAD, H = rows * (TH + LABEL + PAD) + PAD;
    const comps = [];
    for (let i = 0; i < batch.length; i++) {
      const x = PAD + (i % COLS) * (TW + PAD), y = PAD + Math.floor(i / COLS) * (TH + LABEL + PAD);
      const n = page * PER + i + 1;
      comps.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${LABEL}"><text x="4" y="21" font-family="Arial" font-size="20" fill="#333">${n}</text></svg>`), left: x, top: y });
      comps.push({ input: await sharp(path.join(dir, batch[i])).resize(TW, TH).toBuffer(), left: x, top: y + LABEL });
    }
    const out = path.join(dir, `contact-${page + 1}.jpg`);
    await sharp({ create: { width: W, height: H, channels: 3, background: "#e5e5e5" } }).composite(comps).jpeg({ quality: 85 }).toFile(out);
    console.log(out);
  }
})();
