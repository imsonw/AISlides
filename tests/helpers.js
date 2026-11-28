// Tiện ích dùng chung cho các bài kiểm thử.
const fs = require("fs");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SCRIPTS = path.join(ROOT, ".claude/skills/church-slides/scripts");
const VTS = path.join(ROOT, ".claude/skills/video-to-slides/scripts");
const DB = path.join(ROOT, "data/tccd.db");
const HAS_DB = fs.existsSync(DB);

// chạy một script node, trả về { code, out } (không ném lỗi khi mã thoát ≠ 0)
function run(script, args = [], opts = {}) {
  const r = spawnSync("node", [script, ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
}
// thư mục chương trình tạm NẰM TRONG dự án (để tìm được config/hoi-thanh.yaml); tên riêng theo tiến trình, tự dọn
function tempProgram(name, program) {
  const dir = path.join(ROOT, "programs", `_test-${name}-${process.pid}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "program.json"), JSON.stringify(program, null, 2));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

module.exports = { ROOT, SCRIPTS, VTS, DB, HAS_DB, run, tempProgram, norm, execFileSync };
