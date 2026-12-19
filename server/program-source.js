// Căn khung Chương trình AI trả về theo văn bản gốc của tờ chương trình (chữ dán / chữ trích PDF / OCR).
// Không viết nội dung mới, chỉ sửa cấu trúc theo đúng những gì in trên tờ:
//
// 1. "Kinh Thánh đối đáp số N" + dòng KHÔNG đánh số ngay dưới (vd "Tình Yêu Thương Của Đức Chúa Trời") là MỘT mục:
//    dòng dưới là tựa bài đối đáp → subtitle. AI hay tách thành 2 mục.
// 2. Số Mục giữ đúng số in trên tờ. AI hay đánh lại 1, 2, 3… liên tục, kể cả cho các dòng không có số
//    (bài hát dưới "Giới thiệu và tôn vinh Chúa", "LỄ CHUNG"), làm lệch "Mục N" trên slide.
// 3. Dòng nguồn ghi "Thánh ca N" mà mục bài hát chưa có nhãn → label "Thánh ca N".
const path = require("path");
const { norm } = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/db-clean"));

const NUMBERED = /^\s*(\d{1,2})\s*\.\s*(\S.*)$/;

function sourceLines(text) {
  return String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((raw) => {
      const m = NUMBERED.exec(raw);
      return { raw, n: m ? +m[1] : null, body: m ? m[2] : raw, key: norm(m ? m[2] : raw) };
    });
}

// Số bài đối đáp của một mục: từ content, hoặc từ tựa ("Kinh Thánh đối đáp 21", "Đọc đáp số 21"…).
const DD_TITLE = /(?:doi|doc)\s*-?\s*dap\s*(?:so)?\s*(\d{1,3})/;
const foldVi = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
const doiDapNo = (it) => {
  const m = /kinh-thanh-doi-dap-(\d+)$/.exec(it.content || "");
  if (m) return +m[1];
  if (it.kind !== "reading" && it.kind !== "item") return null;
  const t = DD_TITLE.exec(foldVi(it.title));
  return t ? +t[1] : null;
};

/** Dòng nguồn có khớp mục này không. */
function lineMatches(line, it) {
  const dd = it.kind === "reading" ? doiDapNo(it) : null;
  if (dd !== null) return new RegExp(`(?:doi|doc)dap(?:so)?0*${dd}(?!\\d)`).test(line.key);
  if (it.kind === "song" && it.number && new RegExp(`thanhca0*${+it.number}(?!\\d)`).test(line.key)) return true;
  if (it.kind === "announcements" && line.key.includes("thongbao")) return true;
  const t = norm(it.title);
  return t.length >= 4 && line.key.includes(t);
}

// Hai tựa coi là một: bằng nhau sau khi bỏ dấu/khoảng trắng (chữ PDF vỡ "Phục Sự C húa" vẫn khớp),
// hoặc tựa này chứa trọn tựa kia (AI thêm/bớt "Bài", "Chủ đề:"…).
const sameTitle = (a, b) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 8 && (a.includes(b) || b.includes(a))));

/** Mục có thể là "dòng tựa bị tách": không mang dữ liệu riêng của một mục thật. */
const looseLine = (it) =>
  it &&
  !(it.announcements?.length) &&
  ((it.kind === "item" && !it.content) ||
    (it.kind === "song" && !it.number && !it.label) ||
    (it.kind === "reading" && !it.content) ||
    (it.kind === "scripture" && !it.ref));

/**
 * 1. Mỗi bài Kinh Thánh đối đáp là MỘT mục { title: "Kinh Thánh đối đáp số N", subtitle: tựa bài }.
 * Sửa các kiểu AI hay trả sai:
 *  - tách tựa thành mục riêng ngay sau (hoặc ngay trước) mục đối đáp, loại item/song/reading/scripture;
 *  - gộp tựa vào title: "Kinh Thánh đối đáp số 21: Tình Yêu Thương…" / "… – …";
 *  - đảo: title là tựa bài, content mới là đối đáp;
 *  - vừa điền subtitle vừa tạo thêm mục trùng tựa.
 * Một mục chỉ bị gộp khi chắc là dòng tựa: trùng tựa bài trong thư viện/CSDL, trùng subtitle đã có,
 * hoặc là dòng không số ngay dưới dòng đối đáp trên tờ. Dòng có số riêng trên tờ thì không bao giờ gộp.
 */
function mergeDoiDapTitles(items, lines, doiDapTitle) {
  const numberedKeys = new Set(lines.filter((l) => l.n !== null).map((l) => l.key));
  const ownNumber = (k) => [...numberedKeys].some((nk) => nk === k || (k.length >= 8 && nk.startsWith(k)));
  const out = [];
  for (let i = 0; i < items.length; i++) {
    let it = items[i];
    const dd = doiDapNo(it);
    if (dd === null) {
      out.push(it);
      continue;
    }
    it = { ...it, kind: "reading", content: `kinh-thanh-doi-dap-${dd}` };
    const canon = `Kinh Thánh đối đáp số ${dd}`;
    // tựa gộp trong title, hoặc title chỉ là tựa bài
    const folded = foldVi(it.title);
    const m = DD_TITLE.exec(folded);
    if (m) {
      const rest = String(it.title).slice(m.index + m[0].length).replace(/^[\s:–—\-.,)]+/, "").trim();
      if (rest && !it.subtitle) it.subtitle = rest;
    } else if (it.title && !it.subtitle) {
      it.subtitle = it.title;
    }
    it.title = canon;

    const knownRaw = String(doiDapTitle?.(dd) || "").trim();
    const known = norm(knownRaw);
    const at = lines.findIndex((l) => new RegExp(`(?:doi|doc)dap(?:so)?0*${dd}(?!\\d)`).test(l.key));
    const below = [];
    for (let k = at + 1; at >= 0 && k < lines.length && k <= at + 2 && lines[k].n === null; k++) below.push(lines[k].key);
    const isTitleOf = (cand, allowSource) => {
      if (!looseLine(cand)) return false;
      const ck = norm(cand.title);
      if (!ck || ownNumber(ck)) return false;
      return (
        sameTitle(ck, known) ||
        sameTitle(ck, norm(it.subtitle)) ||
        (allowSource && below.some((b) => sameTitle(ck, b)))
      );
    };
    const absorb = (cand) => {
      if (!it.subtitle) it.subtitle = cand.title;
      if (knownRaw && sameTitle(norm(it.subtitle), known)) it.subtitle = knownRaw; // tựa chuẩn thư viện/CSDL
      if (!it.person && cand.person) it.person = cand.person;
      if (it.n == null && cand.n != null) it.n = cand.n;
    };
    // mục tựa đứng trước (AI đảo thứ tự)
    const prev = out[out.length - 1];
    if (prev && isTitleOf(prev, false)) {
      out.pop();
      absorb(prev);
    }
    // một hoặc nhiều mục tựa đứng sau (vd AI tách cả tựa lẫn dòng trùng)
    while (i + 1 < items.length && isTitleOf(items[i + 1], true)) absorb(items[++i]);
    if (knownRaw && it.subtitle && sameTitle(norm(it.subtitle), known)) it.subtitle = knownRaw;
    out.push(it);
  }
  return out;
}

/** 2 + 3. Số Mục và nhãn Thánh ca theo đúng tờ chương trình. */
function alignNumbers(items, lines) {
  const numbered = lines.filter((l) => l.n !== null);
  if (numbered.length < 3) return items; // không đọc được danh sách đánh số → giữ nguyên
  const used = new Set();
  let pos = 0;
  let lastN = 0;
  // Mục khớp phải nằm gần chỗ đang đọc: tránh nhảy tới tiêu đề trùng chữ ở cuối trang (vd "Thông báo - Cảm tạ…").
  const WINDOW = 8;
  return items.map((it) => {
    let j = -1;
    for (let k = pos; k < Math.min(lines.length, pos + WINDOW); k++) {
      if (lineMatches(lines[k], it)) {
        j = k;
        break;
      }
    }
    if (j < 0) {
      // không thấy gần đó: nhận số in kế tiếp nếu số đó có trên tờ và chưa ai dùng
      const k = lines.findIndex((l, idx) => idx >= pos && l.n === lastN + 1 && !used.has(idx));
      if (k < 0) return it;
      used.add(k);
      pos = k + 1;
      lastN = lines[k].n;
      return { ...it, n: lastN };
    }
    pos = j + 1;
    const out = { ...it };
    const tc = /thanhca0*(\d+)(?!\d)/.exec(lines[j].key);
    if (out.kind === "song" && !out.label && tc) out.label = `Thánh ca ${+tc[1]}`;
    if (lines[j].n !== null) {
      out.n = lastN = lines[j].n;
      used.add(j);
      return out;
    }
    // dòng không số: thuộc về dòng có số gần nhất phía trên
    let k = j - 1;
    while (k >= 0 && lines[k].n === null) k--;
    if (k >= 0 && !used.has(k)) {
      out.n = lastN = lines[k].n; // vd chủ đề bài giảng nằm dưới "12. Giảng lời Chúa"
      used.add(k);
    } else {
      delete out.n; // vd bài hát dưới "5. Giới thiệu và tôn vinh Chúa", "LỄ CHUNG"
    }
    return out;
  });
}

/**
 * @param program  kết quả AI đã chuẩn hóa theo muc-chuan.yaml
 * @param text     văn bản gốc của tờ chương trình
 * @param opts.doiDapTitle (n) => tựa bài Kinh Thánh đối đáp số n (thư viện / CSDL), có thể trả null
 */
function alignWithSource(program, text, { doiDapTitle, logger } = {}) {
  if (!program?.items?.length || !String(text || "").trim()) return program;
  const lines = sourceLines(text);
  const before = program.items.length;
  const merged = mergeDoiDapTitles(program.items, lines, doiDapTitle);
  if (merged.length < before) logger?.info?.(`Gộp ${before - merged.length} dòng tựa bài đối đáp vào mục Kinh Thánh đối đáp.`);
  program.items = alignNumbers(merged, lines);
  return program;
}

module.exports = { alignWithSource, sourceLines, mergeDoiDapTitles, alignNumbers };
