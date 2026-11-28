// Định dạng tiêu đề các mục trong noi-dung.md — NGUỒN DUY NHẤT.
// make-noi-dung.js (dựng khung), lookup-db.js (tự điền từ CSDL) và import-noi-dung.js (nhập vào program.json) đều dùng file này;
// đổi định dạng ở đây thì cả ba đổi theo, không còn chép riêng ở từng script.
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");

const BAN_DICH_GOI_Y = "ghi tên bản dịch, vd: Bản Truyền Thống 1925";
// "## Thư viện: <id> (Tên)" — import-noi-dung.js đọc tiêu đề theo mẫu này
const LIB_HEADING = /^Thư viện:\s*([\w-]+)/i;

// thư mục gốc dự án = nơi có config/hoi-thanh.yaml
function findRoot(start) {
  let root = path.resolve(start);
  while (root !== path.dirname(root) && !fs.existsSync(path.join(root, "config/hoi-thanh.yaml"))) root = path.dirname(root);
  return root;
}

const libFile = (root, id) => path.join(root, "library/noi-dung", id + ".md");
// thư viện chưa có, hoặc mới chỉ là khung chờ bổ sung
function libMissing(root, id) {
  const f = libFile(root, id);
  if (!fs.existsSync(f)) return true;
  const raw = fs.readFileSync(f, "utf8");
  return /^status:/m.test(raw) || /\[CẦN BỔ SUNG/.test(raw);
}
function libTitle(root, id) {
  try { return yaml.load(/^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(libFile(root, id), "utf8"))[1]).title; } catch { return null; }
}

// phần đầu tiêu đề (trước " (...)") — dùng để tìm đúng khối trong noi-dung.md
function prefixFor(it) {
  if (it.kind === "song") return `## ${it.label ? it.label + " - " : ""}${it.title}`;
  if (it.kind === "scripture") return `## Kinh Thánh - ${it.ref}`;
  if ((it.kind === "reading" || it.kind === "closing") && it.content) return `## Thư viện: ${it.content}`;
  if (it.kind === "sermon") return "## Giảng luận";
  return null;
}
// tiêu đề đầy đủ khi dựng khung noi-dung.md
function headingFor(it, root) {
  const p = prefixFor(it);
  if (!p) return null;
  if (it.kind === "scripture") return `${p} (${it.version || BAN_DICH_GOI_Y})`;
  if (it.kind === "reading" || it.kind === "closing") return `${p} (${libTitle(root, it.content) || it.subtitle || it.title})`;
  if (it.kind === "sermon") return `${p} (tuỳ chọn — dàn ý muốn chiếu)`;
  return p;
}

module.exports = { LIB_HEADING, BAN_DICH_GOI_Y, findRoot, libFile, libMissing, libTitle, prefixFor, headingFor };
