// Lấp đầy slide: lời bài hát không trơ 1 dòng, thông báo dài đủ to, câu gốc trọn 1 slide.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const { SCRIPTS, run, tempProgram } = require("./helpers");
const { checkPptx } = require(path.join(SCRIPTS, "check-pptx"));

const LINES = ["Tạ ơn Cha luôn nghe", "lời cầu xin sớm tối", "Ngài sẵn đáp tiếng chúng tôi.", "Cứu qua gian truân",
  "và tha thứ bao nhiêu ô tội,", "ơn xót thương không vơi", "dù năm tháng trôi."];
// không dàn đều được ở cỡ thường (dòng dài 4 hàng + 1 dòng ngắn)
const LONG = ["Chúa đến đem lại suối phước chân thật tràn ngập mọi vùng họa ương trên đất nầy cho muôn dân", "Ha-lê-lu-gia!"];
const NOTE = "15h00 Chúa nhật 27/12/2026: điểm nhóm Hòa Xuân thờ phượng Chúa tại nhà nguyện, cô Lê Thị Yến Ni hướng dẫn, thầy Tôn Thất Tuấn Anh chia sẻ lời Chúa.";
const VERSE = "Vì ai khéo làm chức vụ mình thì được bực cao trọng và lòng rất dạn dĩ trong đức tin đến Đức Chúa Jêsus Christ.";

async function slidesOf(file) {
  const z = await JSZip.loadAsync(fs.readFileSync(file));
  const n = Object.keys(z.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).length;
  const out = [];
  for (let i = 1; i <= n; i++) {
    const xml = await z.file(`ppt/slides/slide${i}.xml`).async("string");
    // khung chữ lớn nhất của slide
    const boxes = [...xml.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)].map((m) => ({
      pt: Math.max(0, ...[...m[1].matchAll(/<a:rPr[^>]*\bsz="(\d+)"/g)].map((x) => +x[1] / 100)),
      font: (/<a:latin typeface="([^"]+)"/.exec(m[1]) || [])[1],
      rows: [...m[1].matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)].map((p) => [...p[1].matchAll(/<a:t>([^<]*)/g)].map((t) => t[1]).join("").trim()).filter(Boolean),
    }));
    out.push(boxes.sort((a, b) => b.pt - a.pt)[0]);
  }
  return out;
}

for (const design of ["co-dien", "hien-dai"]) {
  test(`lấp đầy slide (${design})`, async () => {
    const t = tempProgram(`fit-${design}`, {
      type: "tho-phuong", date: "2026-01-01", title: "Thử", design,
      items: [
        { n: 1, kind: "song", label: "Thánh ca 676", title: "Bài Ca Cảm Tạ", lyrics: { order: ["C1", "C2"], sections: { C1: LINES, C2: LONG } } },
        { n: 2, kind: "announcements", title: "Thông báo", announcements: [NOTE] },
        { n: 3, kind: "scripture", title: "Đọc Kinh Thánh", ref: "I Ti-mô-thê 3:13", verses: [{ n: 13, text: VERSE }], keyVerse: { ref: "I Ti-mô-thê 3:13", text: VERSE } },
      ],
    });
    try {
      const r = run(path.join(SCRIPTS, "build.js"), [t.dir]);
      assert.strictEqual(r.code, 0, r.out);
      const file = path.join(t.dir, "output", `${path.basename(t.dir)}.pptx`);
      const all = (await slidesOf(file)).filter(Boolean);
      const flat = (s) => s.rows.join(" ");

      const from = all.findIndex((s) => flat(s).includes("Tạ ơn Cha")), to = all.findIndex((s) => flat(s) === "THÔNG BÁO");
      const lyr = all.slice(from, to);
      assert.strictEqual(lyr.map(flat).join(" ").replace(/\d\. /g, ""), [...LINES, ...LONG].join(" "), "mất hoặc đổi lời");
      for (const s of lyr) assert.ok(s.rows.length >= 2 && s.pt >= 60, `slide lời trơ trọi: ${flat(s)} (${s.pt}pt)`);

      const note = all.find((s) => flat(s).includes("điểm nhóm"));
      assert.ok(flat(note).endsWith("lời Chúa.") && note.pt >= 53, `thông báo ${note.pt}pt`);

      const kv = all.filter((s) => s.font === "Playfair Display" && flat(s) === VERSE);
      assert.strictEqual(kv.length, 1, "câu gốc phải trọn 1 slide");
      assert.ok(kv[0].pt > 55, `câu gốc ${kv[0].pt}pt`);
      assert.deepStrictEqual((await checkPptx(file)).errors, []);
    } finally { t.cleanup(); }
  });
}
