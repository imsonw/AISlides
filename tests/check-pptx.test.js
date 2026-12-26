// Bộ kiểm tra bố cục .pptx phải BẮT được lỗi đã từng lọt tới người dùng:
// khối tên diễn giả dài xuống 3 dòng và tràn đáy slide (khung chữ vẫn nằm trong slide, nhưng CHỮ thì không).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const pptxgen = require("pptxgenjs");
const { SCRIPTS } = require("./helpers");
const { checkPptx } = require(path.join(SCRIPTS, "check-pptx"));

async function deck(build) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 × 7.5 in
  build(pres);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "chk-")), "t.pptx");
  await pres.writeFile({ fileName: f });
  return f;
}
const long = "Giảng lời Chúa: Mục sư Phan Thanh Quốc - QNHT";
const opts = { fontFace: "Be Vietnam Pro", fontSize: 20, color: "000000", margin: 0.1, valign: "top" };

test("bắt chữ tràn đáy slide dù khung chữ nằm trong slide (ca slide mở đầu bị cắt)", async () => {
  const f = await deck((p) => {
    const s = p.addSlide();
    // khung y 6.55 + cao 0.9 = 7.45 < 7.5 (khung vừa slide) nhưng chữ xuống 3 dòng → tràn
    s.addText([{ text: long, options: { breakLine: true } }, { text: "Hướng dẫn: Chấp sự Nguyễn Trung Đạt" }], { x: 0.75, y: 6.55, w: 4.4, h: 0.9, ...opts });
  });
  const r = await checkPptx(f);
  assert.ok(r.errors.length >= 1, "phải có LỖI");
  assert.match(r.errors[0].msg, /tràn ra ngoài mép slide/);
});

test("chữ ngắn vừa 1 hàng trong khung: sạch", async () => {
  const f = await deck((p) => { p.addSlide().addText("Hội Thánh", { x: 1, y: 3, w: 6, h: 1, ...opts }); });
  const r = await checkPptx(f);
  assert.deepStrictEqual([r.errors.length, r.warnings.length], [0, 0]);
});

test("khối nằm ngoài slide → lỗi", async () => {
  const f = await deck((p) => { p.addSlide().addShape(p.shapes.RECTANGLE, { x: 12, y: 1, w: 3, h: 1, fill: { color: "FF0000" } }); });
  const r = await checkPptx(f);
  assert.ok(r.errors.some((e) => /nằm ngoài slide/.test(e.msg)));
});

test("chữ dài hơn khung nhưng còn trong slide → chỉ cảnh báo", async () => {
  const f = await deck((p) => { p.addSlide().addText(long + " " + long + " " + long, { x: 1, y: 1, w: 3, h: 0.5, ...opts }); });
  const r = await checkPptx(f);
  assert.strictEqual(r.errors.length, 0);
  assert.ok(r.warnings.length >= 1);
});

test("chữ canh giữa dọc (ctr) tràn lên trên mép slide → lỗi", async () => {
  const f = await deck((p) => { p.addSlide().addText(Array(30).fill("Chúa vẫn yêu thương ta cho đến cùng.").join(" "), { x: 1, y: 0.2, w: 4, h: 0.8, ...opts, valign: "middle" }); });
  const r = await checkPptx(f);
  assert.ok(r.errors.length >= 1);
});

test("bắt bóng đổ văng xa khi nhiều khối chữ dùng chung một đối tượng shadow", async () => {
  const fresh = () => ({ type: "outer", angle: 90, blur: 8, offset: 1, color: "000000", opacity: 0.45 });
  const shared = fresh();
  const make = (shadow) => deck((p) => {
    const s = p.addSlide();
    for (let i = 0; i < 4; i++) s.addText("Chúa nhật", { x: 1, y: 1 + i, w: 4, h: 0.6, ...opts, shadow: shadow() });
  });
  const bad = await checkPptx(await make(() => shared));
  assert.ok(bad.errors.some((e) => /bóng đổ/.test(e.msg)));
  assert.deepStrictEqual((await checkPptx(await make(fresh))).errors, []);
});
