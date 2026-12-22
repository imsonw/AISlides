// Định dạng tiêu đề các mục trong noi-dung.md — NGUỒN DUY NHẤT.
// make-noi-dung.js (dựng khung), lookup-db.js (tự điền từ CSDL) và import-noi-dung.js (nhập vào program.json) đều dùng file này;
// đổi định dạng ở đây thì cả ba đổi theo, không còn chép riêng ở từng script.
const fs = require("fs");
const path = require("path");

const BAN_DICH_GOI_Y = "ghi tên bản dịch, vd: Bản Truyền Thống 1925";
// "## Kinh Thánh Đối Đáp số <N> (Tựa)" — Đối Đáp lấy thẳng từ CSDL (không còn thư viện), import-noi-dung.js đọc theo mẫu này.
// Phải kiểm tra TRƯỚC mẫu "## Kinh Thánh - <ref>" vì cùng bắt đầu bằng "Kinh Thánh".
const DOI_DAP_HEADING = /^Kinh Thánh Đối Đáp số\s*(\d+)/i;
// số bài Đối Đáp của một mục reading (content "kinh-thanh-doi-dap-<N>", hoặc tựa "Kinh Thánh đối đáp số N"); không phải Đối Đáp → null
function doiDapNumber(it) {
  if (!it || it.kind !== "reading") return null;
  const m = /doi-?dap-(\d+)$/i.exec(it.content || "") || /(?:đối đáp|doi dap)\D*(\d+)/i.exec(it.title || "");
  return m ? +m[1] : null;
}

// thư mục gốc dự án = nơi có config/hoi-thanh.yaml
function findRoot(start) {
  let root = path.resolve(start);
  while (root !== path.dirname(root) && !fs.existsSync(path.join(root, "config/hoi-thanh.yaml"))) root = path.dirname(root);
  return root;
}

// phần đầu tiêu đề (trước " (...)") — dùng để tìm đúng khối trong noi-dung.md
function prefixFor(it) {
  if (it.kind === "song") return `## ${it.label ? it.label + " - " : ""}${it.title}`;
  if (it.kind === "scripture") return `## Kinh Thánh - ${it.ref}`;
  // Đối Đáp: lời lấy từ CSDL. Tín điều, Chúc phước… (reading/closing khác) chỉ có slide tựa → không có khối nội dung
  const dd = doiDapNumber(it);
  if (dd) return `## Kinh Thánh Đối Đáp số ${dd}`;
  if (it.kind === "sermon") return "## Giảng luận";
  return null;
}
// tiêu đề đầy đủ khi dựng khung noi-dung.md
function headingFor(it) {
  const p = prefixFor(it);
  if (!p) return null;
  if (it.kind === "scripture") return `${p} (${it.version || BAN_DICH_GOI_Y})`;
  if (it.kind === "reading") return it.subtitle ? `${p} (${it.subtitle})` : p;
  if (it.kind === "sermon") return `${p} (tuỳ chọn — dàn ý muốn chiếu)`;
  return p;
}

module.exports = { DOI_DAP_HEADING, BAN_DICH_GOI_Y, findRoot, doiDapNumber, prefixFor, headingFor };
