// Tìm bài hát trong CSDL (chỉ đọc) cho nút "Tìm trong CSDL" / "Thêm mục" trên web.
// Thứ tự: Thánh ca Tin Lành (thể loại 1) → Tôn Vinh Chúa Hằng Hữu (2) → Tiếng Hát Chiên Thơ (4) → các nhóm khác.
// Bài khớp số/tựa đứng trước; bài chỉ khớp trong lời xếp thành phần riêng phía sau (để không đẩy bài khớp tựa ra ngoài).
// Trong mỗi phần: theo nhóm như trên, rồi khớp số → khớp đúng tựa → tựa bắt đầu bằng → tựa chứa.
// So khớp trên khóa đã bỏ dấu/chữ thường (db-clean.norm) vì LIKE của SQLite không gập hoa-thường chữ có dấu.
const path = require("path");
const { norm } = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/db-clean"));

const CAT_THANH_CA = 1;
const CAT_TVCHH = 2;
const CAT_DOI_DAP = 3;

const catRank = (c) => (c === CAT_THANH_CA ? 0 : c === CAT_TVCHH ? 1 : c === 4 ? 2 : 3);
const MATCH_RANK = { so: 0, ten: 1, dau: 2, chua: 3, loi: 4 };

/** "52" → mọi nhóm số 52; "thánh ca 52"/"tc 52" → nhóm 1; "tvchh 52"/"tôn vinh 52" → nhóm 2. */
function parseQuery(q) {
  const raw = String(q || "").trim();
  const k = norm(raw);
  let m = /^(?:thanhca|tc)(\d+)$/.exec(k);
  if (m) return { num: +m[1], cat: CAT_THANH_CA, key: "" };
  m = /^(?:tvchh|tonvinhchuahanghuu|tonvinh)(\d+)$/.exec(k);
  if (m) return { num: +m[1], cat: CAT_TVCHH, key: "" };
  if (/^\d+$/.test(raw)) return { num: +raw, cat: null, key: "" };
  return { num: null, cat: null, key: k };
}

/**
 * index: [{ ID, So, Ten, cat, catName, n (norm Ten), loi (norm lời, có thể rỗng) }]
 * Trả về các dòng index kèm `match`, đã xếp thứ tự.
 */
function rankSongs(index, q, limit = 30) {
  const { num, cat, key } = parseQuery(q);
  const hits = [];
  for (const s of index) {
    if (s.cat === CAT_DOI_DAP) continue;
    let match = null;
    if (num !== null) {
      if (s.So === num && (cat === null || s.cat === cat)) match = "so";
    } else if (!key) {
      match = "chua";
    } else if (s.n === key) match = "ten";
    else if (s.n.startsWith(key)) match = "dau";
    else if (s.n.includes(key)) match = "chua";
    else if (key.length >= 4 && s.loi && s.loi.includes(key)) match = "loi";
    if (match) hits.push({ ...s, match });
  }
  const inLyrics = (h) => (h.match === "loi" ? 1 : 0);
  hits.sort((a, b) => inLyrics(a) - inLyrics(b) || catRank(a.cat) - catRank(b.cat) || MATCH_RANK[a.match] - MATCH_RANK[b.match] || a.cat - b.cat || a.So - b.So);
  return hits.slice(0, limit);
}

module.exports = { parseQuery, rankSongs, catRank, CAT_THANH_CA, CAT_TVCHH, CAT_DOI_DAP };
