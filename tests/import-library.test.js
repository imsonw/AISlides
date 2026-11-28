// import-noi-dung.js không được âm thầm ghi đè file thư viện dùng chung (library/noi-dung/<id>.md) đã có nội dung.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { ROOT, SCRIPTS, run, tempProgram } = require("./helpers");

const id = `zz-test-thu-vien-${process.pid}`;
const libFile = path.join(ROOT, "library/noi-dung", id + ".md");
const imp = path.join(SCRIPTS, "import-noi-dung.js");

function setup(noiDung) {
  const t = tempProgram("lib", { type: "tho-phuong", date: "2026-01-01", title: "Thử", items: [{ kind: "reading", title: "Thử", content: id }] });
  fs.writeFileSync(path.join(t.dir, "noi-dung.md"), `# Nội dung\n\n## Thư viện: ${id} (Thử)\n${noiDung}\n`);
  return t;
}

test("thư viện chưa có → tạo; đã có và khác → GIỮ NGUYÊN + báo; --ghi-de-thu-vien → ghi đè", () => {
  fs.rmSync(libFile, { force: true });
  let t = setup("HD: Dòng một.\nHT: Dòng hai.");
  try {
    let r = run(imp, [t.dir]);
    assert.ok(fs.existsSync(libFile), "phải tạo file thư viện mới\n" + r.out);
    const v1 = fs.readFileSync(libFile, "utf8");
    assert.match(v1, /HD: Dòng một\./);
    t.cleanup();

    t = setup("HD: Nội dung KHÁC hoàn toàn.\nHT: Dòng hai.");
    r = run(imp, [t.dir]);
    assert.strictEqual(fs.readFileSync(libFile, "utf8"), v1, "thư viện đã có bị ghi đè!");
    assert.match(r.out, /GIỮ NGUYÊN file thư viện/);
    assert.match(r.out, /--ghi-de-thu-vien/);

    r = run(imp, [t.dir, "--ghi-de-thu-vien"]);
    assert.match(fs.readFileSync(libFile, "utf8"), /Nội dung KHÁC hoàn toàn/);
  } finally { t.cleanup(); fs.rmSync(libFile, { force: true }); }
});

test("thư viện chỉ là khung chờ bổ sung (status:) → được ghi như bình thường", () => {
  fs.writeFileSync(libFile, `---\ntitle: "Thử"\nstatus: cho-bo-sung\n---\n[CẦN BỔ SUNG]\n`);
  const t = setup("HD: Đã bổ sung.");
  try {
    run(imp, [t.dir]);
    assert.match(fs.readFileSync(libFile, "utf8"), /HD: Đã bổ sung\./);
  } finally { t.cleanup(); fs.rmSync(libFile, { force: true }); }
});
