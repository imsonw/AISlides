// Làm sạch dữ liệu thô của CSDL — các ca lỗi thật đã gặp (Giăng 3:28 dính [note], Đối Đáp bị cắt hàng bằng "…").
const test = require("node:test");
const assert = require("node:assert");
const C = require("../.claude/skills/church-slides/scripts/db-clean");
const H = require("../.claude/skills/church-slides/scripts/headings");

test("stripMarkup bỏ chú thích [note] và thẻ HTML", () => {
  assert.strictEqual(C.stripMarkup("Ấy không phải ta là Đấng Christ.[note]Gi 1:20[/note]"), "Ấy không phải ta là Đấng Christ.");
  assert.strictEqual(C.stripMarkup("Ta là <i>Đấng tự hữu hằng hữu </i>; rồi"), "Ta là Đấng tự hữu hằng hữu ; rồi");
  assert.strictEqual(C.stripMarkup("a&nbsp;b &amp; c"), "a b & c");
});

test("anomalies báo ký hiệu lạ còn sót, không báo văn bản sạch", () => {
  assert.deepStrictEqual(C.anomalies("Hãy cảm tạ Đức Giê-hô-va, vì Ngài là thiện."), []);
  assert.ok(C.anomalies("còn [note]x[/note]").includes("ký hiệu [...]"));
  assert.ok(C.anomalies("còn <i>x</i>").includes("thẻ <...>"));
});

test("mergeSplitRows ghép câu bị cắt bằng … giữa 2 hàng cùng người đọc", () => {
  const r = C.mergeSplitRows([{ ht: false, t: "hãy làm công việc Chúa cách dư dật luôn,…" }, { ht: false, t: "… vì biết rằng công khó" }, { ht: true, t: "Cho nên chúng ta" }]);
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].t, "hãy làm công việc Chúa cách dư dật luôn, vì biết rằng công khó");
});

test("mergeSplitRows giữ dấu chấm sau “…” và không ghép hàng khác người đọc", () => {
  const r = C.mergeSplitRows([{ ht: true, t: "mà khuyên bảo…." }, { ht: true, t: "… Chúng tôi nhơn danh" }]);
  assert.strictEqual(r[0].t, "mà khuyên bảo. Chúng tôi nhơn danh");
  const khac = C.mergeSplitRows([{ ht: false, t: "đoạn dở…" }, { ht: true, t: "… đoạn khác" }]);
  assert.strictEqual(khac.length, 2);
});

test("songLines bỏ khoảng trắng cuối dòng và dòng trống đầu/cuối", () => {
  assert.deepStrictEqual(C.songLines("\r\n\r\nCâu 1:\r\nDòng một, \r\nDòng hai. \r\n\r\n"), ["Câu 1:", "Dòng một,", "Dòng hai."]);
});

test("headings: định dạng tiêu đề dùng chung", () => {
  assert.strictEqual(H.prefixFor({ kind: "song", label: "Thánh ca 52", title: "Quanh Đêm Luôn Ngày" }), "## Thánh ca 52 - Quanh Đêm Luôn Ngày");
  assert.strictEqual(H.prefixFor({ kind: "song", title: "Sống Với Chúa" }), "## Sống Với Chúa");
  assert.strictEqual(H.headingFor({ kind: "scripture", ref: "Giăng 3:30", version: "Bản Truyền Thống 1925" }), "## Kinh Thánh - Giăng 3:30 (Bản Truyền Thống 1925)");
  assert.strictEqual(H.prefixFor({ kind: "reading", content: "kinh-thanh-doi-dap-26" }), "## Thư viện: kinh-thanh-doi-dap-26");
  assert.strictEqual(H.LIB_HEADING.exec("Thư viện: kinh-thanh-doi-dap-26 (Phục Sự Chúa)")[1], "kinh-thanh-doi-dap-26");
});

test("stripMarkup: dấu \")\" của chú thích nằm ngoài [/note] (Giăng 1:1 bản 1925) bị bỏ theo chú thích", () => {
  assert.strictEqual(
    C.stripMarkup("Ban đầu có Ngôi Lời,[note]Nt: Logos … (xem Thi 33:6[/note]) Ngôi Lời ở cùng Đức Chúa Trời,"),
    "Ban đầu có Ngôi Lời, Ngôi Lời ở cùng Đức Chúa Trời,"
  );
  assert.strictEqual(
    C.stripMarkup("thần Giu-bi-tê,[note]Nt: thần Dớt (Zeus[/note]) còn Phao-lô là thần Mẹt-cu-rơ,[note]Nt: thần Héc-mê (Hermes[/note]) vì là"),
    "thần Giu-bi-tê, còn Phao-lô là thần Mẹt-cu-rơ, vì là"
  );
  // ngoặc thật của lời Kinh Thánh: giữ
  assert.strictEqual(C.stripMarkup("cũng được lành).[note]Các bản chính không có[/note]"), "cũng được lành).");
  assert.strictEqual(C.stripMarkup("(Ê-sai[note]chú thích (đủ ngoặc)[/note]) phán"), "(Ê-sai) phán");
});
