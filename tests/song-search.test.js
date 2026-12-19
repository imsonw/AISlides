// Thứ tự tìm bài trên web: Thánh ca Tin Lành → Tôn Vinh Chúa Hằng Hữu → nhóm khác; bài khớp tựa đứng trước bài chỉ khớp lời.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { rankSongs, parseQuery } = require(path.join(__dirname, "../server/song-search"));
const { norm } = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/db-clean"));

const song = (ID, cat, So, Ten, loi = "") => ({ ID, cat, So, Ten, catName: String(cat), n: norm(Ten), loi: norm(loi) });
const INDEX = [
  song(1, 908, 54, "MÁNG CỎ"),
  song(2, 2, 54, "DANH CAO QUÝ"),
  song(3, 1, 54, "PHƯỚC CHO NHÂN LOẠI"),
  song(4, 4, 54, "EM BÉ SỐT SẮNG"),
  song(5, 3, 54, "BÀI ĐỐI ĐÁP 54"),
  song(6, 1, 300, "CHÚA ĐÃ TỚI", "yêu là khi lòng tan vỡ"),
  song(7, 908, 96, "YÊU LÀ KHI"),
  song(8, 2, 12, "YÊU LÀ KHI CHÚA ĐẾN"),
];
const ids = (r) => r.map((x) => x.ID);

test("tìm theo số: Thánh ca → Tôn Vinh → Tiếng Hát Chiên Thơ → nhóm khác, bỏ Đối Đáp", () => {
  assert.deepStrictEqual(ids(rankSongs(INDEX, "54")), [3, 2, 4, 1]);
});

test("'thánh ca 54' / 'tvchh 54' chỉ lấy đúng nhóm", () => {
  assert.deepStrictEqual(ids(rankSongs(INDEX, "Thánh ca 54")), [3]);
  assert.deepStrictEqual(ids(rankSongs(INDEX, "TVCHH 54")), [2]);
  assert.deepStrictEqual(parseQuery("tôn vinh 12"), { num: 12, cat: 2, key: "" });
});

test("tìm theo tựa không phân biệt hoa thường, có dấu", () => {
  assert.deepStrictEqual(ids(rankSongs(INDEX, "Phước cho nhân loại")), [3]);
});

test("bài khớp tựa (mọi nhóm) đứng trước bài Thánh ca chỉ khớp trong lời", () => {
  assert.deepStrictEqual(ids(rankSongs(INDEX, "Yêu là khi")), [8, 7, 6]);
});
