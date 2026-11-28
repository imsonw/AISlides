#!/usr/bin/env node
// Dựng sẵn noi-dung.md theo đúng thứ tự chương trình (từ program.json) để người dùng dán lời bài hát / Kinh Thánh.
//   node make-noi-dung.js programs/<dir>
// KHÔNG ghi đè file đã có: nếu noi-dung.md tồn tại, chỉ in ra các mục còn thiếu tiêu đề trong file.
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");

const dir = path.resolve(process.argv[2] || ".");
const prog = JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8"));
let root = dir;
while (root !== path.dirname(root) && !fs.existsSync(path.join(root, "config/hoi-thanh.yaml"))) root = path.dirname(root);

const libMissing = (id) => {
  const f = path.join(root, "library/noi-dung", id + ".md");
  if (!fs.existsSync(f)) return true;
  const raw = fs.readFileSync(f, "utf8");
  return /^status:/m.test(raw) || /\[CẦN BỔ SUNG/.test(raw);
};
const libTitle = (id) => {
  const f = path.join(root, "library/noi-dung", id + ".md");
  try { return yaml.load(/^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(f, "utf8"))[1]).title; } catch { return null; }
};

const out = [];
const headings = [];
out.push(`# Nội dung — ${prog.title || ""} ${prog.date || ""}`.trim(), "");
out.push(
  "Cách điền (dán ngay dưới mỗi tiêu đề ##, KHÔNG sửa dòng tiêu đề):",
  "- Bài hát: dán nguyên lời. Hiểu được cả kiểu \"Câu 1: / Điệp khúc:\" lẫn [C1] / [ĐK].",
  "  Điệp khúc chép lặp lại sau mỗi câu vẫn đúng thứ tự. Dòng \"Thánh Ca 179 - ...\" sẽ lấy làm số bài.",
  "  Có \"Thứ tự: C1, ĐK, C2, ĐK\" thì theo thứ tự đó.",
  "- Bài đã có file .pptx: bỏ vào thư mục bai-hat/ (đặt tên theo tựa bài) và để trống mục ở đây.",
  "- Kinh Thánh: mỗi câu bắt đầu bằng số câu; ghi tên bản dịch trong ngoặc ở tiêu đề.",
  "- Mục \"Thư viện\": dán 1 lần, lần sau tự dùng lại (lưu vào library/noi-dung/).",
  "- Mục có dòng <!-- csdl:... --> được tự điền từ CSDL bài hát: xem lại cho đúng bài; muốn đổi thì dán lời của bạn đè lên (nội dung bạn dán luôn được ưu tiên).",
  ""
);

const seenLib = new Set();
for (const it of prog.items || []) {
  if (it.titleOnly) continue; // chỉ slide tựa → không cần dán lời/nội dung
  if (it.kind === "song") {
    const h = `## ${it.label ? it.label + " - " : ""}${it.title}`;
    headings.push(h);
    out.push(h);
    if (it.lyrics || it.pptx) out.push("✅ đã có lời — không cần dán (dán lại ở đây nếu muốn thay)");
    else out.push("", "");
    out.push("");
  } else if (it.kind === "scripture") {
    const h = `## Kinh Thánh - ${it.ref} (${it.version || "ghi tên bản dịch, vd: Bản Truyền Thống 1925"})`;
    headings.push(h);
    out.push(h);
    if (it.verses?.length) out.push("✅ đã có nội dung");
    else {
      const m = /:(\d+)/.exec(it.ref || "");
      out.push(m ? `${m[1]} ` : "", "");
    }
    out.push("");
  } else if ((it.kind === "reading" || it.kind === "closing") && it.content && !seenLib.has(it.content)) {
    seenLib.add(it.content);
    if (!libMissing(it.content)) continue; // thư viện đã có → không cần dán
    const h = `## Thư viện: ${it.content} (${libTitle(it.content) || it.subtitle || it.title})`;
    headings.push(h);
    out.push(h);
    out.push(it.kind === "reading"
      ? "(đọc đối đáp: mỗi dòng bắt đầu \"HD:\" người hướng dẫn hoặc \"HT:\" Hội Thánh; dòng trống = sang slide mới)"
      : "(dòng cuối có thể là tham chiếu, bắt đầu bằng \"— \")", "", "");
  } else if (it.kind === "sermon") {
    const h = `## Giảng luận (tuỳ chọn — dàn ý muốn chiếu)`;
    headings.push(h);
    out.push(h, "(vd: I. Ý thứ nhất — Giăng 3:16)", "", "");
  }
}

const file = path.join(dir, "noi-dung.md");
if (fs.existsSync(file)) {
  const cur = fs.readFileSync(file, "utf8");
  const missingH = headings.filter((h) => !cur.includes(h.split(" (")[0]));
  console.log(missingH.length ? "noi-dung.md đã có — các mục CHƯA có tiêu đề trong file:\n" + missingH.join("\n") : "noi-dung.md đã có đủ các mục.");
} else {
  fs.writeFileSync(file, out.join("\n").replace(/\n{3,}/g, "\n\n\n") + "\n");
  console.log(`ĐÃ TẠO: ${path.relative(process.cwd(), file)} (${headings.length} mục cần dán)`);
}
