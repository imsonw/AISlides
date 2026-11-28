// Mọi script của các skill phải biên dịch được (bắt lỗi cú pháp trước khi dùng).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { ROOT } = require("./helpers");

const dirs = ["church-slides", "video-to-slides"].map((s) => path.join(ROOT, ".claude/skills", s, "scripts"));
for (const d of dirs) for (const f of fs.readdirSync(d).filter((x) => x.endsWith(".js"))) {
  test(`cú pháp ${path.basename(path.dirname(d))}/${f}`, () => {
    const r = spawnSync("node", ["--check", path.join(d, f)], { encoding: "utf8" });
    assert.strictEqual(r.status, 0, r.stderr);
  });
}
for (const f of fs.readdirSync(dirs[0]).filter((x) => x.endsWith(".sh"))) {
  test(`cú pháp church-slides/${f}`, () => {
    const r = spawnSync("bash", ["-n", path.join(dirs[0], f)], { encoding: "utf8" });
    assert.strictEqual(r.status, 0, r.stderr);
  });
}
