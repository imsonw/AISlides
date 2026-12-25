// Prompt ảnh nền không lặp nhàm chán: mỗi chương trình / mỗi lần "Tạo lại" một cảnh, ánh sáng, góc máy, bố cục khác,
// tránh cảnh các chương trình gần đây đã dùng — nhưng các dòng bắt buộc (không chữ, không vẽ mặt Chúa, vùng trái để chữ) luôn còn.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const fs = require("fs");
const ROOT = path.join(__dirname, "..");
const { HAS_DB, DB, execFileSync } = require("./helpers");
const IP = require(path.join(ROOT, "server/image-prompt"));
const { resolveSeason } = require(path.join(ROOT, "server/seasons"));
const { buildFallbackBackgroundPrompt } = require(path.join(ROOT, "server/ollama"));

const prog = (over = {}) => ({ type: "tho-phuong", date: "2026-07-12", theme: "", title: "LỄ THỜ PHƯỢNG CHÚA", items: [], design: "co-dien", ...over });
const sceneOf = (p, variant, recentScenes = []) => buildFallbackBackgroundPrompt({ program: p, slotIndex: 0, variant, recentScenes }).sceneEn;

test("canh-anh.yaml: mỗi nhóm ≥ 4 cảnh, có nhóm chung, cảnh không đòi vẽ chữ / mặt", () => {
  const bank = IP.loadSceneBank();
  assert.ok(bank.find((g) => g.id === "chung"));
  for (const g of bank) {
    assert.ok(g.scenes.length >= 4, `${g.id}: ít cảnh`);
    for (const sc of g.scenes) assert.doesNotMatch(sc, /\b(text|letters|words|inscription|sign|face of)\b/i, `${g.id}: ${sc}`);
  }
});

test("canh-anh.yaml: tên sách đúng như CSDL", { skip: HAS_DB ? false : "chưa có data/tccd.db" }, () => {
  const names = new Set(execFileSync("sqlite3", ["-readonly", DB, "SELECT TenSach FROM KT_Sach WHERE ID_KT_BanDich=1"], { encoding: "utf8" }).trim().split("\n"));
  for (const g of IP.loadSceneBank()) for (const b of g.books || []) assert.ok(names.has(b), `${g.id}: sách "${b}" không có trong CSDL`);
});

test("chọn nhóm cảnh: từ khoá chủ đề trước, rồi sách của đoạn đọc, không bị tiêu đề mặc định kéo lệch", () => {
  assert.strictEqual(IP.sceneGroupFor(prog({ theme: "Bình an giữa sóng gió" })).id, "binh-an");
  assert.strictEqual(IP.sceneGroupFor(prog({ items: [{ kind: "scripture", ref: "Thi-thiên 23:1-6" }] })).id, "tho-ca");
  assert.strictEqual(IP.sceneGroupFor(prog({ items: [{ kind: "scripture", ref: "I Giăng 4:7-12" }] })).id, "cong-vu-thu-tin");
  assert.strictEqual(IP.sceneGroupFor(prog({ items: [{ kind: "scripture", ref: "Giăng 3:16" }] })).id, "phuc-am");
  assert.strictEqual(IP.sceneGroupFor(prog()).id, "chung");
});

test("\"Tạo lại\" đổi cảnh; ổn định với cùng chương trình + cùng lần", () => {
  for (const p of [prog({ theme: "Bình an" }), prog({ date: "2026-12-20", theme: "Em-ma-nu-ên" })]) {
    const scenes = [0, 1, 2, 3, 4].map((v) => sceneOf(p, v));
    assert.strictEqual(new Set(scenes).size, 5, scenes.join("\n"));
    assert.strictEqual(sceneOf(p, 2), scenes[2]);
  }
});

test("các Chúa nhật khác nhau (cùng chủ đề) không ra cùng một cảnh + ánh sáng + góc máy", () => {
  const dates = ["2026-07-05", "2026-07-12", "2026-07-19", "2026-07-26", "2026-08-02", "2026-08-09"];
  const combos = dates.map((date) => {
    const f = IP.fallbackFields({ program: prog({ date }) });
    return `${f.sceneBase}|${f.light}|${f.view}`;
  });
  assert.ok(new Set(combos).size >= 5, combos.join("\n"));
});

test("cảnh các chương trình gần đây được tránh khi còn cảnh khác", () => {
  const p = prog({ theme: "Bình an" });
  const first = sceneOf(p, 0);
  assert.notStrictEqual(sceneOf(p, 0, [first]), first);
});

test("mọi biến thể vẫn đủ dòng bắt buộc", () => {
  const season = resolveSeason(prog({ date: "2026-12-20" }));
  for (const s of [null, season]) {
    for (let v = 0; v < 8; v++) {
      for (const slotIndex of [0, 1]) {
        for (const design of ["co-dien", "hien-dai"]) {
          const p = prog({ date: s ? "2026-12-20" : "2026-07-12", design });
          const t = IP.assembleBackgroundPrompt({ program: p, slotIndex, season: s, fields: IP.fallbackFields({ program: p, slotIndex, season: s, variant: v }) });
          assert.ok(t.includes(IP.NO_TEXT));
          assert.match(t, /face of Jesus/);
          if (design === "hien-dai") {
            assert.match(t, /right 40%/);
            assert.match(t, /LEFT 55%/);
          } else {
            assert.match(t, /CENTRE of the frame/);
            assert.doesNotMatch(t, /right 40%|LEFT 55%/);
          }
        }
      }
    }
  }
});

test("cảnh có người thì luôn nhìn từ phía sau; cảnh không người ghi rõ không có người", () => {
  for (const design of ["co-dien", "hien-dai"])
    for (let n = 0; n < 3; n++) {
      assert.match(IP.compositionFor("A shepherd leading a flock", n, design), /seen from behind|back view/);
      assert.match(IP.compositionFor("A clay cup on a wooden table", n, design), /no people/);
    }
});
