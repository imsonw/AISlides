// Tiến độ hiện trên giao diện: thứ tự bước, bước đang chạy, và build.js in đúng dạng web đọc được.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { ROOT, SCRIPTS } = require("./helpers");
const { trackSteps, contentNote } = require(path.join(ROOT, "server/job-steps"));

test("bước mới bắt đầu thì bước trước xong; ghi chú và cờ AI cập nhật được giữa chừng", async () => {
  const sent = [];
  const t = trackSteps((p) => sent.push(p), [{ id: "analyze", ai: true }, { id: "lookup" }, { id: "image", ai: true }]);
  await t.start("analyze", { status: "analyzing" });
  assert.strictEqual(sent[0].status, "analyzing");
  assert.deepStrictEqual(sent[0].steps.map((s) => s.state), ["active", "pending", "pending"]);
  t.done("analyze", "13 mục");
  await t.start("lookup");
  await t.start("image", { note: "Đang vẽ" });
  assert.deepStrictEqual(sent.at(-1).steps.map((s) => s.state), ["done", "done", "active"]);
  await t.start("image", { ai: false, note: "thư viện" }); // AI vẽ hỏng
  const last = sent.at(-1).steps[2];
  assert.deepStrictEqual([last.state, last.ai, last.note], ["active", false, "thư viện"]);
  assert.strictEqual(sent[0].steps[0].state, "active", "bản đã gửi không bị sửa về sau");
  await t.start("khong-co"); // bước không khai báo: bỏ qua
});

test("đếm mục đã có lời", () => {
  assert.strictEqual(
    contentNote({ items: [{ kind: "song", title: "A", lyrics: { sections: { C1: ["x"] } } }, { kind: "song", title: "B" }, { kind: "song", title: "C", titleOnly: true }, { kind: "scripture", title: "K", verses: [{ n: 1, text: "x" }] }, { kind: "item", title: "Cầu nguyện" }] }),
    "2/3 mục đã có lời"
  );
});

test("các bước build.js in ra khớp danh sách trên giao diện", () => {
  const list = (file, re) => re.exec(fs.readFileSync(file, "utf8"))[1];
  assert.strictEqual(list(path.join(SCRIPTS, "build.js"), /const STEPS = (\[.*?\]);/), list(path.join(ROOT, "web/src/i18n/vi.ts"), /\n {4}build: (\[.*?\]),/));
});
