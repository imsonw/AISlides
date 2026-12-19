// Thông báo lấy NGUYÊN VĂN từ văn bản gốc, không để AI rút gọn (đoạn bản tin 20/12/2026 người dùng gửi).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { ROOT } = require("./helpers");
const { extractAnnouncements, applyVerbatimAnnouncements } = require(path.join(ROOT, "server/announcements"));

const SRC = fs.readFileSync(path.join(__dirname, "fixtures/thong-bao-20-12.txt"), "utf8");

test("lấy đủ 11 ý, bỏ dòng ngăn '- - -' và lịch sinh hoạt hằng tuần", () => {
  const a = extractAnnouncements(SRC);
  assert.strictEqual(a.length, 11);
  assert.strictEqual(a[0], "Cảm tạ Chúa gìn giữ con cái Chúa được bình an.");
  assert.strictEqual(a[10], "Bài đọc Kinh Thánh: Bài 132: Mác 1-8.");
  assert.ok(!a.some((t) => /Hàng ngày|5g30/.test(t)));
});

test("nối dòng PDF ngắt, giữ nguyên chữ; chỉ đổi dấu phẩy sau mốc thời gian thành dấu hai chấm", () => {
  const a = extractAnnouncements(SRC);
  assert.strictEqual(
    a[4],
    "15h00 Chúa nhật 20/12/2026: chương trình Mừng Chúa Giáng Sinh 2026 tại điểm nhóm Hòa Xuân, Cs. Nguyễn Trung Đạt hướng dẫn, Mục sư Nguyễn Xuân Sanh giảng lời Chúa."
  );
  assert.ok(a[5].startsWith("19h30 thứ 5 ngày 24/12/2026: chương trình Lễ Kỷ Niệm"));
  assert.strictEqual(a[1], "Cầu thay cho những người cao niên, đau bệnh: ...");
});

test("ý thông báo đứng trước tiêu đề, sau tiêu đề là lịch tuần (bố cục chữ trích PDF thật)", () => {
  const pdfLike = [
    "9. Thông báo, cảm tạ và cầu thay",
    "LỄ CHUNG",
    "- Cảm tạ Chúa gìn giữ con cái Chúa được bình an.",
    "- 19h30 thứ 5 ngày 05/11/2026 , Hội Thánh nhóm bồi",
    "linh cầu nguyện.",
    "- Thứ 7 ngày 07/11/2026 , ban Thăm viếng thăm chi",
    "phái Anh -rê .",
    "Thông báo - Cảm tạ - Cầu thay",
    "- Hàng ngày",
    "- Chúa Nhật",
    "10g00 - 12g00 (28/11/2026)",
  ].join("\n");
  assert.deepStrictEqual(extractAnnouncements(pdfLike), [
    "Cảm tạ Chúa gìn giữ con cái Chúa được bình an.",
    "19h30 thứ 5 ngày 05/11/2026: Hội Thánh nhóm bồi linh cầu nguyện.",
    "Thứ 7 ngày 07/11/2026: ban Thăm viếng thăm chi phái Anh-rê.",
  ]);
});

test("thay bản AI viết lại; không thấy khối thông báo thì giữ nguyên", () => {
  const prog = { items: [{ kind: "announcements", title: "Thông báo", announcements: ["bản rút gọn"] }] };
  applyVerbatimAnnouncements(prog, SRC);
  assert.strictEqual(prog.items[0].announcements.length, 11);
  const keep = { items: [{ kind: "announcements", title: "Thông báo", announcements: ["giữ"] }] };
  applyVerbatimAnnouncements(keep, "1. Lời mời thờ phượng\n2. Thánh ca 26");
  assert.deepStrictEqual(keep.items[0].announcements, ["giữ"]);
});
