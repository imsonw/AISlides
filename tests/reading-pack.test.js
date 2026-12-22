// Chia slide Kinh Thánh Đối Đáp (reading-pack.js): không trộn HD/HT, nhiều chữ mỗi slide, ưu tiên 4–5 dòng, tách ở dấu câu, không để mẩu cụt.
const test = require("node:test");
const assert = require("node:assert");
const { SCRIPTS } = require("./helpers");
const { packRows } = require(require("path").join(SCRIPTS, "reading-pack.js"));

// đo giả: 10 ký tự = 1 dòng
const lines = (t) => Math.max(1, Math.ceil(t.length / 10));
const opts = { lines, fits: (texts) => texts.reduce((a, t) => a + lines(t), 0) <= 5, splitWords: (t) => [t] };
const row = (role, n, punct = "") => ({ role, text: ("x".repeat(9) + " ").repeat(n).trim() + punct });
const sum = (g) => g.reduce((a, r) => a + lines(r.text), 0);

test("câu cùng người đọc ≤ 5 dòng → 1 slide", () => {
  const g = packRows([row("HD", 2), row("HD", 3)], opts);
  assert.strictEqual(g.length, 1);
});

test("không bao giờ gộp HD (chữ trắng) và HT (chữ vàng) chung slide, kể cả khi vừa", () => {
  const g = packRows([row("HD", 1), row("HT", 1), row("HD", 1), row("HT", 2)], opts);
  assert.strictEqual(g.length, 4);
  for (const s of g) assert.strictEqual(new Set(s.map((r) => r.role)).size, 1, JSON.stringify(s));
});

test("6 dòng → tách ở dấu câu để slide đầu đủ 4 dòng, nối “…”", () => {
  const hd = row("HT", 3);
  const ht = { role: "HT", text: "aaaaaaa bb, cccccc dddd eeeeeee ff, gggggg hhhhhhh iiii" }; // 6 dòng nếu ghép, có dấu phẩy
  const g = packRows([hd, ht], opts);
  assert.ok(g.length >= 2);
  assert.ok(sum(g[0]) === 4 || sum(g[0]) === 5, `slide đầu ${sum(g[0])} dòng`);
  assert.match(g[0][g[0].length - 1].text, /…$/);
  assert.match(g[1][0].text, /^… /);
  assert.strictEqual(g[1][0].role, "HT");
});

test("slide đã ≥ 4 dòng → câu kế sang slide mới, không tách", () => {
  const g = packRows([row("HT", 4), { role: "HT", text: "aaaa, bbbbbbbbbb cccccccccc dddddddddd" }], opts);
  assert.strictEqual(g.length, 2);
  assert.ok(!g[0].some((r) => /…$/.test(r.text)));
});

test("không để mẩu cụt 1 dòng ở cuối lượt", () => {
  const g = packRows([row("HT", 3), { role: "HT", text: "aaaaaaaaaa bbbbbbbbb, ccccccc" }], opts);
  for (const s of g) assert.ok(sum(s) >= 2 || s.length > 1, JSON.stringify(g));
  assert.ok(!g.some((s) => s.length === 1 && /^… /.test(s[0].text) && sum(s) < 2));
});

test("không có dấu câu → không tách giữa câu khi slide đã có chữ", () => {
  const g = packRows([row("HT", 3), row("HT", 3)], opts);
  assert.strictEqual(g.length, 2);
  assert.ok(g.every((s) => s.every((r) => !r.text.includes("…"))));
});

test("câu bị cắt bằng '…' nằm chung slide thì nối lại, khác slide thì giữ '…'", () => {
  const opts = { lines: (t) => Math.max(1, Math.ceil(t.length / 40)), fits: () => true, splitWords: (t) => [t] };
  const rows = [
    { role: "HD", text: "Họ mới trồng, mới gieo, cây mới châm rễ trong đất, hơi Đức Giê-hô-va thổi qua,…" },
    { role: "HD", text: "… thì khô héo; nầy, gió lốc lùa hết đi như rơm rác." },
  ];
  const g = packRows(rows, opts);
  assert.strictEqual(g.length, 1);
  assert.strictEqual(g[0].length, 1);
  assert.strictEqual(g[0][0].text, "Họ mới trồng, mới gieo, cây mới châm rễ trong đất, hơi Đức Giê-hô-va thổi qua, thì khô héo; nầy, gió lốc lùa hết đi như rơm rác.");
  // khác người đọc → không nối
  const g2 = packRows([{ role: "HD", text: "a b c,…" }, { role: "HT", text: "… d e f." }], opts);
  assert.deepStrictEqual(g2.map((x) => x.map((r) => r.text)), [["a b c,…"], ["… d e f."]]);
});
