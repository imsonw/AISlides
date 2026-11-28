// Đọc chữ trong file .pptx theo đúng thứ tự slide. Mỗi slide → mảng các dòng.
// Dùng như module (build.js) hoặc CLI:  node extract-pptx.js bai-hat.pptx
const fs = require("fs");
const JSZip = require("jszip");

function decode(s) {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

function paragraphs(xml) {
  const lines = [];
  for (const p of xml.split(/<\/a:p>/)) {
    // <a:br/> = xuống dòng trong cùng đoạn
    const parts = p.split(/<a:br\b[^>]*\/>/).map((seg) =>
      [...seg.matchAll(/<a:t>([\s\S]*?)<\/a:t>|<a:t [^>]*>([\s\S]*?)<\/a:t>/g)]
        .map((m) => decode(m[1] ?? m[2] ?? "")).join("")
    );
    for (const t of parts) lines.push(t.replace(/\s+/g, " ").trim());
  }
  return lines.filter((l) => l.length > 0);
}

async function extractSlides(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const pres = await zip.file("ppt/presentation.xml").async("string");
  const rels = await zip.file("ppt/_rels/presentation.xml.rels").async("string");
  const relMap = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(m[0])?.[1];
    const target = /Target="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) relMap[id] = target;
  }
  const order = [...pres.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map((m) => relMap[m[1]]);
  const slides = [];
  for (const target of order) {
    const p = "ppt/" + target.replace(/^\/?ppt\//, "").replace(/^\.\.\//, "");
    const f = zip.file(p);
    if (!f) continue;
    slides.push(paragraphs(await f.async("string")));
  }
  return slides.filter((s) => s.length > 0);
}

module.exports = { extractSlides };

if (require.main === module) {
  extractSlides(process.argv[2]).then((slides) => {
    slides.forEach((s, i) => console.log(`--- slide ${i + 1} ---\n${s.join("\n")}`));
  });
}
