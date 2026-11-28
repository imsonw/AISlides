// video-to-slides: cấu hình đúng dựng được; cấu hình lỗi (mốc thời gian lệch/thừa, ngoài video, thiếu chữ, thiếu video) bị chặn
// với thông báo rõ. Dùng video giả 5 giây tạo bằng ffmpeg — không phụ thuộc video thật của người dùng.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const { ROOT, VTS, run } = require("./helpers");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vts-"));
const video = path.join(tmp, "v.mp4");
const ff = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x335577:s=320x180:d=5:r=10", "-pix_fmt", "yuv420p", video], { encoding: "utf8" });
const opt = { skip: ff.status === 0 ? false : "không có ffmpeg" };

const base = () => ({
  video, out: path.join(tmp, "out", "x.pptx"), title: "Bài Thử", subtitle: "Thử", titleTime: 0.5,
  slides: [{ t: 1, text: "Dòng một" }, { t: 2, text: "Dòng hai, dài hơn một chút để ngắt dòng" }, { t: 3.5, text: "Dòng ba", mode: "clean", cleanT: 4.5 }],
});
const runCfg = (cfg, name) => { const f = path.join(tmp, name + ".json"); fs.writeFileSync(f, JSON.stringify(cfg)); return run(path.join(VTS, "build.js"), [f]); };

test("cấu hình đúng → dựng được .pptx", opt, () => {
  const r = runCfg(base(), "ok");
  assert.strictEqual(r.code, 0, r.out);
  assert.ok(fs.statSync(base().out).size > 1000);
  assert.match(r.out, /4 slide/); // 1 tựa + 3 lời
});

test("mốc thời gian không tăng dần (chép thừa một mốc) → bị chặn", opt, () => {
  const c = base(); c.slides.splice(1, 0, { t: 0.8, text: "Thừa một mốc" });
  const r = runCfg(c, "thua");
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /không lớn hơn mốc của slide trước/);
});

test("mốc ngoài video, thiếu chữ, mode lạ → bị chặn, liệt kê đủ", opt, () => {
  const c = base(); c.slides[0].t = 99; c.slides[1].text = ""; c.slides[2].mode = "xyz";
  const r = runCfg(c, "sai");
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /ngoài video/); assert.match(r.out, /thiếu "text"/); assert.match(r.out, /mode "xyz" không hợp lệ/);
});

test("video không tồn tại → thông báo rõ, không đổ lỗi ffprobe", opt, () => {
  const c = base(); c.video = path.join(tmp, "khong-co.mp4");
  const r = runCfg(c, "thieu");
  assert.strictEqual(r.code, 1);
  assert.match(r.out, /KHÔNG THẤY VIDEO/);
  assert.ok(!/Command failed/.test(r.out));
});

test("cấu hình mẫu của skill hợp lệ về cấu trúc (mọi mốc tăng dần, có chữ)", () => {
  const c = JSON.parse(fs.readFileSync(path.join(ROOT, ".claude/skills/video-to-slides/examples/nay-anh-thay-khong.json"), "utf8"));
  let prev = -1;
  for (const [i, s] of c.slides.entries()) { assert.ok(s.text && s.t > prev, `slide ${i + 1}: mốc/chữ không hợp lệ`); prev = s.t; }
});
