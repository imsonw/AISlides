const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const JSZip = require("jszip");
const { SCRIPTS, run, tempProgram } = require("./helpers");

async function makeSolidPng(filePath, color) {
  await sharp({
    create: { width: 1920, height: 1080, channels: 3, background: color },
  })
    .png()
    .toFile(filePath);
}

test("openingHasText: true giữ nguyên ảnh mở đầu sạch không chèn chữ đè lên", async () => {
  const { dir, cleanup } = tempProgram("opening-raw", {
    type: "tho-phuong",
    date: "2026-12-20",
    title: "LỄ THỜ PHƯỢNG CHÚA",
    theme: "Ánh Sáng Tin Lành",
    speaker: "Mục sư Thử Nghiệm",
    design: "hien-dai",
    openingHasText: true,
    items: [
      { n: 1, kind: "item", title: "Lời mời thờ phượng" },
    ],
  });

  try {
    await makeSolidPng(path.join(dir, "background.png"), { r: 220, g: 180, b: 120 });
    const r = run(path.join(SCRIPTS, "build.js"), [dir]);
    assert.strictEqual(r.code, 0, r.out);

    const rawPath = path.join(dir, "output/_bg/img-1/bg-opening-raw.jpg");
    assert.ok(fs.existsSync(rawPath), "phải tạo bg-opening-raw.jpg");
    // Ảnh gốc màu sáng (220, 180, 120) không bị phủ tối bên trái → độ sáng trung bình bên trái vẫn cao (> 150)
    const { channels } = await sharp(rawPath).extract({ left: 0, top: 0, width: 500, height: 1080 }).stats();
    assert.ok(channels[0].mean > 150, `kênh đỏ bên trái phải sáng (thực tế: ${channels[0].mean})`);

    const pptxPath = path.join(dir, "output", `${path.basename(dir)}.pptx`);
    const zip = await JSZip.loadAsync(fs.readFileSync(pptxPath));
    const slide1Xml = await zip.file("ppt/slides/slide1.xml").async("string");
    // slide 2 = slide chủ đề, slide 3 = mục đầu tiên
    const textOf = async (n) => [...(await zip.file(`ppt/slides/slide${n}.xml`).async("string")).matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).join(" ");
    const slide3Text = await textOf(3);
    assert.ok((await textOf(2)).length > 0, "slide chủ đề phải có chữ");
    assert.ok(!/<a:t>/.test(slide1Xml), "slide 1 không được chèn chữ đè lên");
    assert.ok(/LỜI MỜI THỜ PHƯỢNG/.test(slide3Text), `slide 3 vẫn phải có chữ như bình thường (thực tế: ${slide3Text})`);
  } finally {
    cleanup();
  }
});

test("build.js quét động background-4.png trở lên cho nhiều bài hát", async () => {
  const { dir, cleanup } = tempProgram("bg-4", {
    type: "tho-phuong",
    date: "2026-12-20",
    title: "LỄ THỜ PHƯỢNG CHÚA",
    theme: "Chủ đề 4 ảnh",
    design: "co-dien",
    items: [
      { n: 1, kind: "song", label: "Thánh ca 1", title: "Bài 1", titleOnly: true },
      { n: 2, kind: "song", label: "Thánh ca 2", title: "Bài 2", titleOnly: true },
      { n: 3, kind: "song", label: "Thánh ca 3", title: "Bài 3", titleOnly: true },
      { n: 4, kind: "song", label: "Thánh ca 4", title: "Bài 4", titleOnly: true },
    ],
  });

  try {
    await makeSolidPng(path.join(dir, "background.png"), { r: 40, g: 50, b: 80 });
    await makeSolidPng(path.join(dir, "background-2.png"), { r: 60, g: 40, b: 80 });
    await makeSolidPng(path.join(dir, "background-3.png"), { r: 40, g: 80, b: 60 });
    await makeSolidPng(path.join(dir, "background-4.png"), { r: 90, g: 60, b: 30 });

    const r = run(path.join(SCRIPTS, "build.js"), [dir]);
    assert.strictEqual(r.code, 0, r.out);

    assert.ok(fs.existsSync(path.join(dir, "output/_bg/img-4/bg-title.jpg")), "phải xử lý background-4.png thành img-4");
    const thieu = fs.readFileSync(path.join(dir, "output/thieu.txt"), "utf8");
    assert.ok(!/mới có \d+\/3 ảnh chủ đề/.test(thieu), "không được báo thiếu ảnh khi đã có 4 ảnh");
  } finally {
    cleanup();
  }
});
