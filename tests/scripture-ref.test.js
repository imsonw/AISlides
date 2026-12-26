// Đọc tham chiếu Kinh Thánh (không cần CSDL).
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { SCRIPTS } = require("./helpers");
const { parseSpec, chaptersOf } = require(path.join(SCRIPTS, "scripture-ref"));

const show = (rs) => rs && rs.map((r) => `${r.chapter}:${r.from}-${r.to}`).join(" ");
const CASES = {
  "17:3": "17:3-3",
  "77:11-15": "77:11-15",
  "1:16, 14": "1:14-14 1:16-16",
  "3:8-13; 4:6-5:3": "3:8-13 4:6-Infinity 5:1-3",
  "3:8–13, 4 : 6 – 5 : 3": "3:8-13 4:6-Infinity 5:1-3",
  "3:16-5:2": "3:16-Infinity 4:1-Infinity 5:1-2",
  "4:6-4:9": "4:6-9",
  "4:9-6": null,
  "5:3-4:6": null,
  "3:8-13; x": null,
  "3": null,
};
for (const [spec, want] of Object.entries(CASES)) test(`tham chiếu "${spec}"`, () => assert.strictEqual(show(parseSpec(spec)), want));

test("suy số đoạn của từng câu theo thứ tự đọc", () => {
  assert.deepStrictEqual(chaptersOf(parseSpec("3:8-13; 4:6-5:3"), [12, 13, 6, 7, 16, 1, 2]), [3, 3, 4, 4, 4, 5, 5]);
  assert.deepStrictEqual(chaptersOf(parseSpec("3:8-10; 4:12-13"), [8, 9, 10, 12, 13]), [3, 3, 3, 4, 4]);
  assert.deepStrictEqual(chaptersOf(parseSpec("3:8-13; 4:6-8"), [12, 13, 5, 7, 8]), [3, 3, 4, 4, 4]); // 4:5-6 gộp
});
