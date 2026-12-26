#!/usr/bin/env node
// Dựng file .pptx từ programs/<thư-mục>/program.json
//   node build.js programs/2026-11-28_truyen-giang [--design=<mode>] [--out=<thư-mục>]
// Đầu ra: <thư-mục>/output/<tên-thư-mục>.pptx + danh sách mục còn thiếu (stdout và output/thieu.txt)
//   --out=<thư-mục>  dựng ra chỗ khác (để thử mà KHÔNG ghi đè output/ của chương trình, vd thử cả 3 phong cách)
// Dựng xong tự chạy check-pptx.js: chữ/hình ra ngoài mép slide = LỖI (mã thoát 3), chữ quá khung = cảnh báo.
const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");
const pptxgen = require("pptxgenjs");
const { makeVariants, makeSpecial } = require("./backgrounds");
const { extractSlides } = require("./extract-pptx");

// ---------- tìm thư mục gốc AutoSlides (chứa config/hoi-thanh.yaml) ----------
function findRoot(start) {
  let d = path.resolve(start);
  while (d !== path.dirname(d)) {
    if (fs.existsSync(path.join(d, "config", "hoi-thanh.yaml"))) return d;
    d = path.dirname(d);
  }
  throw new Error("Không tìm thấy config/hoi-thanh.yaml ở thư mục cha nào của " + start);
}

const progDir = path.resolve(process.argv[2] || ".");
const ROOT = process.env.AUTOSLIDES_ROOT || findRoot(progDir);
const cfg = yaml.load(fs.readFileSync(path.join(ROOT, "config/hoi-thanh.yaml"), "utf8"));
const prog = JSON.parse(fs.readFileSync(path.join(progDir, "program.json"), "utf8"));
const P = { ...cfg.palette, ...(prog.palette || {}) };
const F = cfg.fonts;
const S = cfg.sizes;
const missing = [];
// danh xưng của Chúa: tự sửa loại chắc chắn; gom chữ viết thường phụ thuộc ngữ cảnh để báo "CẦN XEM"
const { fixNames, findAmbiguous } = require("./divine-names");
const review = new Set();
const names = (t, where) => {
  const f = fixNames(t);
  const a = findAmbiguous(f);
  if (a.length) review.add(`${where}: "${f}"  (viết thường: ${a.join(", ")})`);
  return f;
};
const UP = (t) => (cfg.uppercaseTitles ? String(t).toLocaleUpperCase("vi") : t);

// ---------- phong cách thiết kế (design mode) ----------
// co-dien : MỌI khối chữ căn giữa slide (kể cả mở đầu, tựa bài hát), thập tự trang trí, serif Playfair;
//           nền làm tối ở GIỮA ảnh (ảnh vẽ theo prompt chừa vùng giữa)
// hien-dai: căn trái, thanh màu nhấn dọc, Montserrat — gọn, hiện đại; nền làm tối bên TRÁI
// Chọn: "design" trong program.json → cfg.design.mode → "co-dien". Ghi đè khi dựng: --design=<mode>
// sang-tao: slide MỞ ĐẦU theo một trong các kiểu ở opening-styles.js ("openingStyle"); slide khác theo bố cục `base` của kiểu đó
const { DESIGNS: DESIGN_MODES, openingStyleOf, baseDesignOf } = require("./opening-styles");
const Creative = require("./opening-creative");
const RETIRED_MODES = { "pha-cach": "co-dien" }; // phong cách đã bỏ → dựng bằng phong cách thay thế
const argDesign = (process.argv.find((a) => String(a).startsWith("--design=")) || "").slice(9);
const argOut = (process.argv.find((a) => String(a).startsWith("--out=")) || "").slice(6);
let MODE = argDesign || prog.design || cfg.design?.mode || "co-dien";
if (RETIRED_MODES[MODE]) { console.log(`LƯU Ý: phong cách "${MODE}" đã bỏ — dựng bằng "${RETIRED_MODES[MODE]}".`); MODE = RETIRED_MODES[MODE]; }
if (!DESIGN_MODES.includes(MODE)) throw new Error(`design "${MODE}" không hợp lệ — chọn: ${DESIGN_MODES.join(", ")}`);
const OPENING = openingStyleOf(prog, MODE); // null nếu không phải phong cách sáng tạo
MODE = baseDesignOf(prog, MODE);
let LOOK = null; // sáng tạo: tông giấy / chữ / font lấy theo slide mở đầu cho MỌI slide (đặt trong main)
// ảnh tông sáng (minh họa, màu nước): slide tựa chữ trắng cần phủ tối nhiều hơn ảnh chụp
if (OPENING) cfg.background = { ...cfg.background, opening: { ...cfg.background.opening, maxDarkness: 0.78 } };
if (MODE === "hien-dai") F.heading = "Montserrat";
const CENTERED = MODE === "co-dien"; // bố cục căn giữa → nền tối ở giữa, tựa bài hát căn giữa

// ---------- hình học ----------
const W = 13.333, H = 7.5, MX = 0.6;
const CW = W - 2 * MX; // bề rộng vùng nội dung

// Ngắt dòng bằng bề rộng THẬT của chữ (đo từ file font, xem measure.js) — mỗi chữ cái rộng khác nhau
// (0,46–0,55 em ở tiếng Việt), nên đếm ký tự không đủ chính xác.
// "spec" = quy cách 1 dòng: { w: bề rộng khả dụng (inch), pt, family, bold }
const Mz = require("./measure");
const { doiDapNumber } = require("./headings");
const { packRows } = require("./reading-pack");
Mz.init(path.join(ROOT, "assets/fonts"));
const KINDS = { body: { bold: false }, bodyBold: { bold: true }, heading: { bold: true, heading: true }, headingCaps: { bold: true, heading: true } };
const cpl = (widthIn, pt, kind = "body", family) =>
  ({ w: widthIn - 0.2, pt, bold: KINDS[kind].bold, family: family || (KINDS[kind].heading ? F.heading : F.body) });

// bề rộng 1 từ; token số câu "#19" là chữ nhỏ nâng lên (~55% cỡ chữ)
const wordW = (w, s) => (/^#\d+$/.test(w)
  ? Mz.width(w.slice(1), s.family, s.pt * 0.55, { bold: true })
  : Mz.width(w, s.family, s.pt, { bold: s.bold }));
const spaceW = (s) => Mz.width(" ", s.family, s.pt);
const lineW = (words, s) => words.reduce((a, w) => a + wordW(w, s), 0) + spaceW(s) * Math.max(0, words.length - 1);

// ---------- ngắt dòng ----------
// "Cụm không tách" (glue): các từ phải nằm cùng dòng —
//   • số câu Kinh Thánh "#11" + từ ngay sau nó (không để số câu treo cuối dòng);
//   • chuỗi từ viết HOA liền nhau không có dấu câu xen giữa = danh xưng / tên riêng
//     ("Đức Giê-hô-va", "Đức Chúa Trời", "Đấng Christ", "Thánh Linh", "Y-sơ-ra-ên"...).
//     Bỏ qua khi cả câu viết HOA (tựa) — lúc đó từ nào cũng hoa.
// Cụm rộng quá 90% dòng thì tách lại từng từ (tránh không xếp được).
const isCap = (w) => /^[("“']?\p{Lu}/u.test(w);
// chữ viết tắt chức danh / địa danh ("Cs.", "Ms.", "TP.") — dấu chấm KHÔNG phải hết câu, luôn dính với từ sau
const ABBR = /^(Cs|Ms|MS|Ts|Bs|Ns|Th\.s|ThS|TS|BS|Mr|Mrs|Ô|B|TP|Tp|P|Q|St|Tr|Ps)\.$/;
const ELL = "…"; // dấu nối khi 1 câu bị tách sang slide sau: "... cuối slide" / "… đầu slide kế"
const endsPunct = (w) => !ABBR.test(w) && /[,;:.!?”")–-]$/.test(w);
const low = (w) => w.toLocaleLowerCase("vi").replace(/^[("“']+|[,;:.!?”")]+$/g, "");
// Từ ghép 2 âm tiết hay gặp trong thánh ca / Kinh Thánh / thông báo — không bao giờ tách đôi giữa 2 dòng.
// Gặp từ ghép bị tách trong slide → thêm vào đây.
const COMPOUNDS = new Set(`công tác|công việc|bênh vực|tay hữu|phước lành|ơn lành|thập tự|thánh khiết|nhân từ|nhân ái|cứu rỗi|cứu chuộc|
đời đời|bình an|giúp đỡ|ngợi khen|tôn vinh|thờ phượng|cầu nguyện|cầu khẩn|cầu thay|cảm tạ|tạ ơn|kính sợ|nương náu|tin cậy|công bình|
sự sống|sự chết|tội lỗi|ân điển|vinh hiển|vinh quang|quyền năng|phép lạ|nơi thánh|đất nước|thế gian|loài người|dân sự|hội thánh|
kinh thánh|thánh ca|thánh danh|ca ngợi|ca tụng|tán mỹ|hoan ca|vui mừng|vui vẻ|vui thỏa|hân hoan|yêu thương|thương xót|tha thứ|
gian nan|gian truân|khốn khó|hoạn nạn|chông gai|đắng cay|ngọt bùi|thành tín|y nguyên|đổi dời|chở che|dìu dắt|dẫn dắt|chăn dắt|
đồng hành|trọn đời|suốt đời|mỗi ngày|hằng ngày|ngày mai|ngày nay|tháng ngày|năm tháng|giây phút|bước đường|con đường|lối đi|
gánh nặng|mê mỏi|nhọc nhằn|cực nhọc|thảnh thơi|hồ nghi|tiêu tán|của cải|giàu sang|gia sản|kim ngôn|vô tận|đầy dư|tuôn tràn|
ngạc nhiên|sóng gió|chung quanh|chương trình|thân hữu|tham dự|con cái|cao niên|đau bệnh|xây dựng|nhà thờ|điểm nhóm|hướng dẫn|
chia sẻ|bồi linh|chi phái|thăm viếng|tiếp tân|quản nhiệm|chấp sự|mục sư|truyền giảng|chúa nhật|thứ hai|thứ ba|thứ tư|thứ năm|
thứ sáu|thứ bảy|nghiêm trang|rộng rãi|lớn lao|thánh thiện|sức lực|bài ca|giơ cao|cả thể|ngọn lửa|đàn ong|tiếng vui|tiếng ca|
hồng huyết|cây gỗ|dấu hiệu|rủa sả|đau đớn|chiến thắng|đắc thắng|âm ti|tội khiên|chết chóc|cải tử|hoàn sinh|mênh mông|yêu đương|
phép tắc|nhưng không|ý nghĩa|bàn tay|khiêm nhu|giá trị|mỉm cười|ghi nhớ|đoạn trường|quanh co|gập ghềnh|dịu dàng|thì thầm|
dịu ngọt|khó nguy|xá chi|vững bước|cung kính|an nghỉ|phước hạnh|chiêm ngưỡng|sướng vui|khẩn thiết|an thái|ba đào|đỡ nâng|
tình yêu|bình tịnh|láng lai|hẹp hòi|theo kịp|tâm hồn|nặng nề|ủy lạo|hoan hân|gậy gìn|chí nhân|ngẫm nghĩ|suy gẫm|nhắc lại|việc làm|chỉ có|chúc cho|
ngôi lời|trở nên|xác thịt|kỹ năng|đặc tính|chứng nhân|trung tín|hầu việc|phục sự|đức tin|hy vọng|môn đồ|giáng sinh|phục sinh`
  .split(/\|\s*/).map((x) => x.trim()).filter(Boolean));
function tokens(text, s) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const allCaps = text === text.toLocaleUpperCase("vi");
  const groups = [];
  for (let i = 0; i < words.length; i++) {
    const prev = groups[groups.length - 1];
    const pw = i > 0 ? words[i - 1] : null;
    const glue = prev && (/^#\d+$/.test(pw) || ABBR.test(pw) || pw === ELL || words[i] === ELL
      || (!endsPunct(pw) && !/^#/.test(words[i]) && (
        (!allCaps && isCap(pw) && isCap(words[i]))            // danh xưng / tên riêng
        || COMPOUNDS.has(`${low(pw)} ${low(words[i])}`))));    // từ ghép
    if (glue) prev.push(words[i]); else groups.push([words[i]]);
  }
  const out = [];
  for (const g of groups) {
    if (g.length > 1 && lineW(g, s) > s.w * 0.9) g.forEach((w) => out.push([w]));
    else out.push(g);
  }
  return out.map((g) => ({ words: g, w: lineW(g, s), last: g[g.length - 1], first: g[0] }));
}

// số dòng khi xếp tham lam (giống PowerPoint), tôn trọng cụm không tách
function wrapCount(text, s) {
  let lines = 1, cur = 0;
  const sp = spaceW(s);
  for (const t of tokens(text, s)) {
    if (cur === 0) cur = t.w;
    else if (cur + sp + t.w <= s.w) cur += sp + t.w;
    else { lines++; cur = t.w; }
    if (t.w > s.w) lines += Math.floor(t.w / s.w);
  }
  return lines;
}

// Hư từ dẫn vào phần sau (giới từ, liên từ, từ chỉ lượng) — đứng CUỐI dòng là ngắt xấu ("của / Đức Giê-hô-va"),
// còn ngắt NGAY TRƯỚC chúng là ngắt tự nhiên (đầu một cụm mới).
const LEAD = new Set(["và", "của", "mà", "là", "cho", "với", "trong", "để", "những", "các", "một", "mọi", "nhưng", "vì", "thì",
  "bởi", "nơi", "về", "như", "hỡi", "ở", "tại", "từ", "đến", "rằng", "nếu", "khi", "lúc", "hay", "hoặc", "tức", "chớ", "kẻ", "sự"]);
// trợ từ / phó từ đứng trước động từ — cuối dòng hơi xấu
const AUX = new Set(["sẽ", "đã", "đang", "có", "không", "chẳng", "được", "bị", "hãy", "xin", "đều", "vẫn", "luôn", "càng"]);

// Ngắt dòng TỐI ƯU toàn đoạn (quy hoạch động), số dòng = ít nhất có thể. Chi phí mỗi chỗ ngắt (đơn vị: bề rộng ~1 ký tự):
//   |độ dài dòng − trung bình|                       → các dòng đều nhau (không mồ côi)
//   − 8  ngắt ngay sau dấu câu (ngắt theo ý)
//   − 3  ngắt trước hư từ / trước danh xưng viết hoa (đầu cụm mới)
//   + 12 dòng kết thúc bằng hư từ ("của", "và"...);  + 4 kết thúc bằng trợ từ ("sẽ", "đã"...)
//   + 10 chữ "treo": dòng kết thúc bằng 1 từ đứng sau dấu câu ("lên, tay") hoặc bắt đầu bằng từ đuôi câu trước
//   + 20 dòng mới bắt đầu bằng gạch ngang;  + 8 một dòng chỉ có 1 từ
//   Từ ghép (COMPOUNDS) và danh xưng không bao giờ bị tách (xem tokens()).
// Trả về chuỗi có "\n" ở chỗ ngắt; mỗi dòng ≤ bề rộng khả dụng nên PowerPoint không tự ngắt thêm.
function balance(text, s) {
  const n0 = wrapCount(text, s);
  if (n0 <= 1) return text;
  const T = tokens(text, s);
  const m = T.length, sp = spaceW(s), ch = s.pt / 72 * 0.5;
  const width = (a, b) => T.slice(a, b).reduce((x, t) => x + t.w, 0) + sp * (b - a - 1);
  for (let n = n0; n <= n0 + 1; n++) {
    const mean = width(0, m) / n;
    const lineCost = (a, b) => {
      const w = width(a, b);
      if (w > s.w + 1e-6) return Infinity;
      let c = Math.abs(w - mean);
      const allCaps = text === text.toLocaleUpperCase("vi");
      if (b < m) {
        const last = low(T[b - 1].last), next = T[b].first;
        if (endsPunct(T[b - 1].last)) c -= 8 * ch;
        else {
          if (LEAD.has(last)) c += 12 * ch;
          else if (AUX.has(last)) c += 4 * ch;
          if (LEAD.has(low(next)) || (!allCaps && isCap(next))) c -= 3 * ch;
          // chữ treo cuối dòng: "... lên, tay" / "...; sự nhân từ" — mẩu ngắn (< 40% dòng) sau dấu câu bị cắt ngang
          for (let k = b - 2; k >= a; k--) if (endsPunct(T[k].last)) { if (width(k + 1, b) < 0.4 * s.w) c += 10 * ch; break; }
        }
      }
      // chữ treo đầu dòng: "vực tôi, ..." — mẩu ngắn đầu dòng là đuôi của câu ở dòng trên
      if (a > 0 && !endsPunct(T[a - 1].last))
        for (let k = a; k <= b - 2; k++) if (endsPunct(T[k].last)) { if (width(a, k + 1) < 0.4 * s.w) c += 10 * ch; break; }
      if (b - a === 1 && T[a].words.length === 1 && m > n + 1) c += 8 * ch;
      return c;
    };
    // dp[k][j] = chi phí nhỏ nhất xếp j cụm đầu vào k dòng
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
    const from = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(-1));
    dp[0][0] = 0;
    for (let k = 1; k <= n; k++)
      for (let j = k; j <= m; j++)
        for (let i = k - 1; i < j; i++) {
          if (dp[k - 1][i] === Infinity) continue;
          const c = dp[k - 1][i] + lineCost(i, j);
          if (c < dp[k][j]) { dp[k][j] = c; from[k][j] = i; }
        }
    if (dp[n][m] === Infinity) continue;
    const cuts = []; let j = m;
    for (let k = n; k > 0; k--) { cuts.unshift([from[k][j], j]); j = from[k][j]; }
    return cuts.map(([a, b]) => T.slice(a, b).flatMap((t) => t.words).join(" ")).join("\n");
  }
  return text;
}

// Tựa có dấu gạch ("Thông báo – Cảm tạ – Cầu thay"): nếu phải xuống dòng thì ngắt ngay ở dấu gạch ĐẦU TIÊN
// và bỏ dấu đó → "THÔNG BÁO" / "CẢM TẠ – CẦU THAY". Không có gạch → ngắt cân bằng như thường.
function titleBreak(t, s) {
  if (wrapCount(t, s) <= 1) return t;
  const m = /^(.+?)\s+[–—-]\s+(.+)$/.exec(t);
  if (m) return [m[1], m[2]].map((x) => balance(x, s)).join("\n");
  return balance(t, s);
}
const titleLines = (t, s) => titleBreak(t, s).split("\n").length;

// Chia các dòng thành nhóm (mỗi nhóm = 1 slide), cân bằng số dòng hiển thị, không vượt maxLines.
function chunkLines(linesIn, perLine, maxLines) {
  if (!linesIn.length) return [];
  // một dòng dài hơn cả slide (CSDL lưu cả câu trên 1 dòng) → tách ở dấu câu / theo từ thành k mảnh đều nhau
  const lines = linesIn.flatMap((l) => {
    const n = wrapCount(l, perLine);
    if (n <= maxLines) return [l];
    const k = Math.ceil(n / maxLines);
    let parts = null;
    for (let cap = Math.ceil(n / k); cap <= maxLines && !parts; cap++) {
      const p = splitProse([{ text: l }], perLine, cap);
      if (p.length <= k) parts = p;
    }
    // cắt thẳng từ câu gốc theo số ký tự không phải khoảng trắng của từng mảnh → giữ nguyên lời (không chèn dấu cách)
    let pos = 0;
    const out = (parts || splitProse([{ text: l }], perLine, maxLines)).map((sl) => {
      let need = sl.map((c) => c.text).join("").replace(/\s/g, "").length, start = pos;
      while (pos < l.length && need > 0) { if (!/\s/.test(l[pos])) need--; pos++; }
      return l.slice(start, pos).trim();
    }).filter(Boolean);
    if (pos < l.length && l.slice(pos).trim()) out[out.length - 1] += l.slice(pos).trimEnd();
    return out;
  });
  const v = lines.map((l) => wrapCount(l, perLine));
  const greedy = (cap) => {
    const groups = []; let g = [], load = 0;
    for (let i = 0; i < lines.length; i++) {
      if (v[i] > cap && cap < maxLines) return null;
      if (g.length && load + v[i] > cap) { groups.push(g); g = []; load = 0; }
      g.push(lines[i]); load += v[i];
    }
    if (g.length) groups.push(g);
    return groups;
  };
  const total = v.reduce((a, b) => a + b, 0);
  const best = greedy(maxLines);
  for (let cap = Math.ceil(total / best.length); cap <= maxLines; cap++) {
    const g = greedy(cap);
    if (g && g.length <= best.length) return g;
  }
  return best;
}

// Chia lời bài hát thành slide, KHÔNG để slide cuối (hoặc giữa) trơ trọi 1 dòng khi cả đoạn còn dòng khác:
//   1) chia như chunkLines ở cỡ chữ thường; không có slide 1 dòng → giữ nguyên;
//   2) cùng số slide, dàn lại cho đều (4-4-1 → 4-3-2), ưu tiên sang slide sau dấu câu;
//   3) không dàn được (vd 4 dòng + 1) → thu chữ dần tới lyricsMin, cho phép 5 dòng nếu vừa chiều cao.
// Trả về [{ lines, pt, ls }].
const LYRICS_H = 6.1; // chiều cao khung lời
function songChunks(lines) {
  const make = (gs, pt, ls) => gs.map((g) => ({ lines: g, pt, ls }));
  const shown = (g, per) => g.reduce((a, l) => a + wrapCount(l, per), 0);
  const lonely = (gs, per) => gs.length > 1 && gs.some((g) => shown(g, per) === 1);
  const base = cpl(CW, S.lyrics, "body");
  const first = chunkLines(lines, base, cfg.maxLines.lyrics);
  if (!lonely(first, base)) return make(first, S.lyrics, 1.05);
  const even = spreadLines(first.flat(), base, cfg.maxLines.lyrics, first.length);
  if (even && !lonely(even, base)) return make(even, S.lyrics, 1.05);
  for (let pt = S.lyrics - 1; pt >= (S.lyricsMin || 60); pt--) {
    const per = cpl(CW, pt, "body");
    const max = Math.max(cfg.maxLines.lyrics, Math.min(5, Math.floor(LYRICS_H / Mz.lineHeight(F.body, pt, 0.92))));
    const gs = chunkLines(lines, per, max);
    if (gs.length <= first.length && !lonely(gs, per)) return make(gs, pt, 0.92);
  }
  return make(even || first, S.lyrics, 1.05);
}
// Xếp các dòng vào đúng k slide sao cho số dòng mỗi slide đều nhất (quy hoạch động); không xếp được → null
function spreadLines(lines, per, maxLines, k) {
  const v = lines.map((l) => wrapCount(l, per)), n = lines.length;
  const dp = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(null));
  dp[0][0] = { c: 0, cuts: [] };
  for (let g = 1; g <= k; g++)
    for (let j = g; j <= n; j++)
      for (let i = j - 1, load = 0; i >= 0; i--) {
        load += v[i];
        if (load > maxLines) break;
        const prev = dp[g - 1][i];
        if (!prev) continue;
        const end = lines[j - 1].trim();
        const c = prev.c + load * load - (j === n ? 0 : /[.!?;][”"]?$/.test(end) ? 2 : /[,:]$/.test(end) ? 1 : 0);
        if (!dp[g][j] || c < dp[g][j].c) dp[g][j] = { c, cuts: [...prev.cuts, [i, j]] };
      }
  return dp[k][n] && dp[k][n].cuts.map(([a, b]) => lines.slice(a, b));
}

// Tách đoạn văn dài (Kinh Thánh) thành các mảnh vừa slide, ưu tiên ngắt ở dấu câu.
function splitProse(segments, perLine, maxLines) {
  // segments: [{n, text}] → slides: [[{n?, text}]]
  const clauses = [];
  for (const s of segments) {
    // che dấu chấm của chữ viết tắt ("Cs.") để không tách mệnh đề ở đó, rồi trả lại
    const ABBR_G = new RegExp("(^|\\s)(" + ABBR.source.slice(2, -4) + ")\\.(?=\\s)", "g");
    const masked = s.text.replace(ABBR_G, "$1$2\u2024");
    const parts = (masked.match(/[^,;:.!?]+[,;:.!?)]*\s*/g) || [masked]).map((t) => t.trim().replace(/\u2024/g, ".")).filter(Boolean);
    // "(Sê-la)", mảnh 1 từ → dính vào mệnh đề trước, không đứng riêng (tránh slide chỉ có 1 chữ)
    const merged = [];
    for (const p of parts) {
      if (merged.length && (/^\(/.test(p) || p.split(/\s+/).length === 1)) merged[merged.length - 1] += " " + p;
      else merged.push(p);
    }
    merged.forEach((t, i) => clauses.push({ n: i === 0 ? s.n : undefined, text: t }));
  }
  const fits = (arr) => wrapCount(arr.map((c) => (c.n ? `${c.n} ` : "") + c.text).join(" "), perLine) <= maxLines;
  const slides = []; let cur = [];
  for (const c of clauses) {
    if (fits([...cur, c])) { cur.push(c); continue; }
    if (cur.length) slides.push(cur);
    if (fits([c])) { cur = [c]; continue; }
    // mệnh đề quá dài → tách theo từ
    const words = c.text.split(/\s+/); let buf = [], first = true;
    cur = [];
    for (const w of words) {
      const trial = { n: first ? c.n : undefined, text: [...buf, w].join(" ") };
      if (fits([trial])) buf.push(w);
      else { slides.push([{ n: first ? c.n : undefined, text: buf.join(" ") }]); first = false; buf = [w]; }
    }
    cur = [{ n: first ? c.n : undefined, text: buf.join(" ") }];
  }
  if (cur.length) slides.push(cur);
  return slides;
}

// Giãn dòng CỐ ĐỊNH (inch) = cỡ chữ × em, ghi vào .pptx theo điểm (lineSpacing) thay vì theo %.
// Theo %, mỗi phần mềm lấy một chiều cao dòng khác nhau (Be Vietnam Pro: 1,53 em trên Windows, 1,27 em trên Mac), nên phải
// tính theo mức cao nhất và chữ bị nhỏ oan. Chữ Việt có dấu chỉ cao ~1,17 em (Be Vietnam Pro), ~1,27 em (Playfair Display).
const leading = (pt, em) => Math.round(pt * em) / 72;

// quy cách dòng hẹp hơn một chút để còn chỗ thêm "… " ở đầu và " …" ở cuối mảnh bị tách
const reserveEll = (s) => ({ ...s, w: s.w - 2 * (Mz.width(ELL, s.family, s.pt, { bold: s.bold }) + spaceW(s)) });
// Cỡ chữ LỚN NHẤT trong [maxPt → minPt] để cả nhóm đoạn văn (items) nằm trọn trong vùng cao areaH (inch).
// gapIn = khoảng cách giữa 2 đoạn, extraH = phần chiếm thêm (vd dòng tham chiếu). Ưu tiên giãn dòng 1.0 rồi 0.92.
// Trả về {pt, ls} hoặc null nếu cả ở minPt vẫn không vừa.
function fitBlock(items, widthIn, kind, maxPt, minPt, areaH, gapIn = 0, extraH = 0) {
  for (let pt = maxPt; pt >= minPt; pt--) {
    const n = items.reduce((a, t) => a + wrapCount(t, cpl(widthIn, pt, kind)), 0);
    for (const ls of [1.0, 0.92])
      if (n * Mz.lineHeight(F.body, pt, ls) + gapIn * (items.length - 1) + extraH <= areaH) return { pt, ls };
  }
  return null;
}
// Đoạn quá dài cho 1 slide ở minPt → tách ở dấu câu (đo ở minPt, chừa chỗ cho "…"), nối bằng "…"
function splitLong(textIn, widthIn, kind, minPt, areaH) {
  const per = reserveEll(cpl(widthIn, minPt, kind));
  const maxL = Math.max(1, Math.floor(areaH / Mz.lineHeight(F.body, minPt, 0.92)));
  return ellipsize(splitProse([{ text: textIn }], per, maxL).map((sl) => sl.map((c) => c.text).join(" ")));
}

// gắn dấu nối "…" giữa các mảnh của CÙNG một câu bị tách sang nhiều slide
function ellipsize(texts) {
  return texts.map((t, i) => (i > 0 ? ELL + " " : "") + t + (i < texts.length - 1 ? " " + ELL : ""));
}

// ---------- tiện ích vẽ ----------
// chữ đậm trên giấy sáng: không bóng đổ, không quầng sáng
const shadow = () => (LOOK?.light ? undefined : { type: "outer", angle: 90, blur: 8, offset: 2, color: "000000", opacity: 0.6 });
// bóng đậm hơn cho chữ đặt thẳng trên ảnh rõ (slide mở đầu / tựa căn giữa — nền chỉ phủ tối nhẹ)
const shadowStrong = () => (LOOK?.light ? undefined : { type: "outer", angle: 90, blur: 12, offset: 2, color: "000000", opacity: 0.85 });

function ornament(pres, slide, cx, y, half, color) {
  if (MODE === "hien-dai") { // thanh ngắn thay cho thập tự
    slide.addShape(pres.shapes.RECTANGLE, { x: cx - 0.6, y: y - 0.03, w: 1.2, h: 0.06, fill: { color }, line: { type: "none" } });
    return;
  }
  const gap = 0.3;
  slide.addShape(pres.shapes.LINE, { x: cx - half, y, w: half - gap, h: 0, line: { color, width: 0.75 } });
  slide.addShape(pres.shapes.LINE, { x: cx + gap, y, w: half - gap, h: 0, line: { color, width: 0.75 } });
  slide.addShape(pres.shapes.RECTANGLE, { x: cx - 0.022, y: y - 0.17, w: 0.044, h: 0.34, fill: { color }, line: { type: "none" } });
  slide.addShape(pres.shapes.RECTANGLE, { x: cx - 0.11, y: y - 0.085, w: 0.22, h: 0.044, fill: { color }, line: { type: "none" } });
}

const WARN = () => (LOOK?.light ? "C62828" : "FF8A80"); // chữ [THIẾU …]
function text(slide, t, opts) {
  const o = { isTextBox: true, margin: 0.1, fontFace: F.body, color: P.text, ...opts };
  if (LOOK) delete o.glow;
  if (o.fontFace === "Anton") o.bold = false; // font chỉ có một độ đậm
  slide.addText(t, o);
}

// Dòng nhãn nhỏ ở đầu slide nội dung (tên bài hát, tên bài đọc...) — theo phong cách
function header(pres, s, label, { color, bold, x = MX, w = CW } = {}) {
  if (MODE === "hien-dai") {
    s.addShape(pres.shapes.RECTANGLE, { x, y: 0.36, w: 0.06, h: 0.3, fill: { color: P.accent }, line: { type: "none" } });
    text(s, UP(label), { x: x + 0.15, y: 0.3, w: w - 0.15, h: 0.42, fontFace: "Montserrat", fontSize: 14, bold: true, color: color || P.muted, charSpacing: 3 });
  } else {
    text(s, label, { x, y: 0.3, w, h: 0.42, fontSize: 16, color: color || P.muted, bold, align: "center" });
  }
}

// Thu nhỏ cỡ chữ tiêu đề cho đến khi vừa số dòng cho phép
function fitSize(t, widthIn, startPt, maxLines, kind, minPt, family) {
  let pt = startPt;
  while (pt > minPt && titleLines(t, cpl(widthIn, pt, kind, family)) > maxLines) pt -= 2;
  return pt;
}

// Cỡ chữ tựa ưu tiên ÍT DÒNG: thử 1 dòng (cho thu nhỏ tới 80% cỡ gốc), rồi 2 dòng (tới 72%),
// ... chỉ khi không được mới xuống thêm dòng. Tránh tựa vụn kiểu "QUANH / ĐÊM LUÔN / NGÀY".
function fitTitle(t, widthIn, startPt, maxLines, kind, minPt, family) {
  for (let L = 1; L <= maxLines; L++) {
    const floor = L === maxLines ? minPt : Math.max(minPt, Math.round(startPt * (L === 1 ? 0.8 : 0.72)));
    for (let pt = startPt; pt >= floor; pt -= 2)
      if (titleLines(t, cpl(widthIn, pt, kind, family)) <= L) return pt;
  }
  return minPt;
}

// ---------- ảnh nền slide đặc trưng (assets/backgrounds/<nhóm>/) ----------
const BGDIR = path.join(ROOT, "assets/backgrounds");
// đọc YAML an toàn: file không tồn tại / chỉ có chú thích → giá trị mặc định
const loadYaml = (f, dflt) => { try { return fs.existsSync(f) ? yaml.load(fs.readFileSync(f, "utf8")) || dflt : dflt; } catch { return dflt; } };
const catalog = loadYaml(path.join(BGDIR, "catalog.yaml"), {});
const stdItems = loadYaml(path.join(ROOT, "library/muc-chuan.yaml"), []);
const normv = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
const KIND_BG = { scripture: "kinh-thanh", reading: "kinh-thanh", announcements: "thong-bao", closing: "ket-thuc" };
const uncatalogued = new Set();
let PRES = null, BG_OUT = null;
const spCache = {}, catCount = {};
const seed = [...String(prog.date || "")].reduce((a, c) => a + c.charCodeAt(0), 0); // đổi ảnh theo tuần

function bgCategory(it) {
  if (it.bg) return it.bg;
  const t = normv(it.title);
  // khớp tên dài nhất trước ("Cầu nguyện khai lễ" trước "Cầu nguyện")
  const cands = stdItems.flatMap((m) => [m.name, ...(m.aliases || [])].map((n) => ({ n: normv(n), bg: m.bg })))
    .filter((c) => c.bg && t.startsWith(c.n)).sort((a, b) => b.n.length - a.n.length);
  return cands[0]?.bg || KIND_BG[it.kind] || null;
}
const imagesIn = (cat) => {
  const d = path.join(BGDIR, cat);
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort().map((f) => `${cat}/${f}`) : [];
};

// → { master, side, st } hoặc null (dùng nền chủ đề)
async function special(it, { centeredText = false } = {}) {
  if (cfg.background.specialSlides === false) return null;
  let rel = it.background || null;
  if (!rel) {
    const cat = bgCategory(it);
    let imgs = cat ? imagesIn(cat) : [];
    if (!imgs.length && it.kind !== "song") imgs = imagesIn("chung");
    if (!imgs.length) return null;
    const k = cat || "chung";
    catCount[k] = (catCount[k] || 0) + 1;
    rel = imgs[(seed + catCount[k] - 1) % imgs.length];
  }
  const src = path.isAbsolute(rel) ? rel : path.join(BGDIR, rel);
  if (!fs.existsSync(src)) { missing.push(`Ảnh nền đặc trưng không tồn tại: ${rel}`); return null; }
  const meta = catalog[rel] || {};
  if (!catalog[rel]) uncatalogued.add(rel);
  // hien-dai đặt chữ bên trái → ảnh "giữa" cũng xử lý kiểu tối dần bên trái như mọi slide tựa khác
  let side = it.side || meta.side || "center";
  // hien-dai: MỌI slide tựa cùng một kiểu — chữ trái, nền mờ/tối nửa trái (kể cả ảnh ghi side right/center);
  // slide kết luôn căn giữa → giữ side của ảnh
  if (!CENTERED && !centeredText) side = "left";
  const key = `${rel}|${side}`;
  if (!spCache[key]) {
    const i = Object.keys(spCache).length;
    const file = await makeSpecial(src, path.join(BG_OUT, `sp-${i}-${side}-t3${LOOK ? `-${LOOK.wash}` : ""}.jpg`), side, cfg.background); // t2: kiểu nền slide tựa đồng nhất
    PRES.defineSlideMaster({ title: `SP_${i}`, background: { path: file } });
    spCache[key] = `SP_${i}`;
  }
  if (LOOK) return { master: spCache[key], side, st: {} }; // màu/font ghi theo ảnh là cho nền tối
  const font = meta.headingFont && cfg.fonts.available?.[meta.headingFont] ? meta.headingFont : undefined;
  return {
    master: spCache[key], side,
    st: { accent: meta.accent, ivory: meta.text, headingFont: font },
  };
}

// Bước đang làm, in ra để web hiện tiến độ (web/src/utils/buildSteps.ts đọc đúng dạng "⏳ Bước n/4")
const STEPS = ["Xử lý ảnh nền", "Dàn slide", "Ghi file PowerPoint, gói font", "Kiểm tra bố cục"];
const step = (n) => console.log(`⏳ Bước ${n}/${STEPS.length}: ${STEPS[n - 1]}`);

// ---------- dựng ----------
async function main() {
  step(1);
  const outDir = argOut ? path.resolve(argOut) : path.join(progDir, "output");
  // Ảnh chủ đề: background.png (ảnh chính) + background-2 / background-3 (cùng cảnh, khác góc) — thay phiên theo bài hát.
  // Ưu tiên thư mục chương trình; nếu người dùng lỡ đặt trong output/ hoặc output/_bg/ thì vẫn nhận (kèm nhắc).
  const EXT = ["png", "jpg", "jpeg", "webp"];
  const findBg = (dir, stem) => EXT.map((e) => path.join(dir, `${stem}.${e}`)).find((f) => fs.existsSync(f));
  const stemOrder = (stem) => (stem === "background" ? 1 : parseInt(stem.slice("background-".length), 10));
  const stems = new Set(["background", "background-2", "background-3"]);
  const stemRe = new RegExp(`^(background(?:-(\\d+))?)\\.(${EXT.join("|")})$`, "i");
  for (const dir of [progDir, outDir, path.join(outDir, "_bg")]) {
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      const m = stemRe.exec(file);
      if (m && (!m[2] || parseInt(m[2], 10) >= 2)) stems.add(m[1].toLowerCase());
    }
  }
  const bgSrcs = [];
  for (const stem of [...stems].sort((a, b) => stemOrder(a) - stemOrder(b))) {
    let f = findBg(progDir, stem);
    if (!f && (f = findBg(outDir, stem) || findBg(path.join(outDir, "_bg"), stem)))
      console.log(`LƯU Ý: dùng ảnh nền ở ${path.relative(progDir, f)} — nên đặt ở ${path.basename(progDir)}/${path.basename(f)}`);
    if (f) {
      const meta = await require("sharp")(f).metadata();
      if (meta.width < 1920) console.log(`LƯU Ý: ${path.basename(f)} ${meta.width}×${meta.height} nhỏ hơn 1920×1080 — vẫn dùng được, nhưng trên màn chiếu lớn có thể hơi mềm.`);
      bgSrcs.push(f);
    }
  }
  const openingColors = OPENING && Creative.colorsOf(OPENING, prog.palette);
  // Ảnh chính đã có chữ sẵn (openingHasText) → slide mở đầu chiếu nguyên ảnh, không có kiểu để theo
  const textInMain = !!prog.openingHasText && bgSrcs.length > 0;
  if (OPENING && !textInMain) {
    LOOK = Creative.followLook(OPENING, openingColors);
    Object.assign(P, LOOK.palette);
    F.heading = LOOK.heading;
    cfg.background = { ...cfg.background, wash: LOOK.wash };
  }
  const bgs = [];
  for (const [k, src] of (bgSrcs.length ? bgSrcs : [null]).entries())
    // sáng tạo mà ảnh chính có chữ sẵn: slide sau vẫn chữ trắng → ảnh phụ tông sáng được nhuộm đậm
    bgs.push(await makeVariants(OPENING && textInMain && k > 0 ? await Creative.deepVersion(src, path.join(outDir, "_bg", `dam-${k + 1}.jpg`), OPENING, openingColors) : src, path.join(outDir, "_bg", `img-${k + 1}`), cfg.background, P, CENTERED ? "center" : "left"));
  const bg = bgs[0]; // ảnh chính: mở đầu, mục thường, bài giảng
  if (bg.usingPlaceholder) missing.push("Ảnh nền: chưa có background.png → đang dùng nền tạm (xem image-prompt.md)");
  else if (bgs.length < 3) missing.push(`Ảnh nền: mới có ${bgs.length}/3 ảnh chủ đề (background-2.png, background-3.png giúp các bài hát đa dạng hơn — prompt trong image-prompt.md)`);

  // Ảnh chính đã có chữ sẵn (openingHasText) → chỉ làm nền slide mở đầu; mọi slide khác luân phiên các nền phụ
  // (background-2, -3…). Chưa có nền phụ thì dùng nền dự phòng (màu base), để chữ in sẵn không lộ sau slide khác.
  let pool = bgs.map((_, k) => k);
  if (textInMain) {
    if (bgs.length > 1) pool = pool.slice(1);
    else {
      bgs.push(await makeVariants(null, path.join(outDir, "_bg", "img-plain"), cfg.background, P, CENTERED ? "center" : "left"));
      pool = [bgs.length - 1];
    }
  }

  step(2);
  const pres = new pptxgen();
  PRES = pres; BG_OUT = path.join(outDir, "_bg");
  pres.layout = "LAYOUT_WIDE";
  pres.title = prog.theme || prog.title || "Chương trình";
  pres.author = cfg.church.branch;
  const openingBgPath = prog.openingHasText && !bg.usingPlaceholder && bg.openingRaw ? bg.openingRaw : bg.opening;
  const creativeOpening = OPENING && !textInMain
    ? await Creative.openingBackground(bgSrcs[0] || null, path.join(outDir, "_bg", "bg-opening-sang-tao.jpg"), OPENING, openingColors)
    : null;
  pres.defineSlideMaster({ title: "OPENING", background: { path: creativeOpening || openingBgPath } });
  pres.defineSlideMaster({ title: "HEAD", background: { path: bg.head } });   // mọi slide tựa — một kiểu nền
  pres.defineSlideMaster({ title: "TITLE", background: { path: bg.title } }); // mờ đều: câu gốc…
  pres.defineSlideMaster({ title: "CONTENT", background: { path: bg.content } });
  bgs.forEach((b, k) => b.crops.forEach((c, i) => {
    pres.defineSlideMaster({ title: `HEAD_${k}_${i}`, background: { path: c.head } });
    pres.defineSlideMaster({ title: `TITLE_${k}_${i}`, background: { path: c.title } });
    pres.defineSlideMaster({ title: `CONTENT_${k}_${i}`, background: { path: c.content } });
  }));
  // bài hát thứ i: ảnh i % số_ảnh, khung cắt i % số_khung → các bài liên tiếp khác ảnh và khác khung
  let songNo = 0;
  const nextCrop = () => { const i = songNo++, k = pool[i % pool.length]; return `${k}_${i % bgs[k].crops.length}`; };
  let itemNo = 0;
  const logo = path.join(ROOT, cfg.church.logo);

  const type = prog.type;
  const items = prog.items || [];
  const label = (it) => it.label ? `${it.label} — ${it.title}` : it.title;
  const notesFor = (idx, part) => {
    const it = items[idx], next = items[idx + 1];
    const who = it.person ? ` — ${it.person}` : "";
    const nx = next ? `TIẾP THEO: ${label(next)}${next.person ? " — " + next.person : ""}` : "TIẾP THEO: (hết chương trình)";
    return `${it.n ? "Mục " + it.n + ": " : ""}${label(it)}${who}${part ? `  [${part}]` : ""}\n${nx}${it.notes ? "\n" + it.notes : ""}`;
  };

  const creativeTools = { pres, text, Mz, cpl, balance, tokens, isLead: (w) => LEAD.has(low(w)), W, H, UP };
  // --- Slide mở đầu ---
  pres.addSection({ title: "Mở đầu" });
  {
    const s = pres.addSlide({ masterName: "OPENING", sectionTitle: "Mở đầu" });
    if (!(prog.openingHasText && !bg.usingPlaceholder)) {
      if (creativeOpening) Creative.drawOpening(s, OPENING, openingColors, openingData(logo), creativeTools);
      else if (CENTERED) openingCenter(pres, s, logo);
      else openingLeft(pres, s, logo);
    }
    s.addNotes(`SLIDE MỞ ĐẦU (chiếu trong lúc chờ)\nTIẾP THEO: ${items[0] ? label(items[0]) : ""}`);
  }

  // --- Slide chủ đề (mọi phong cách) --- chủ đề + câu gốc trên cùng, phần dưới là nền mở đầu làm nhạt, để trống
  const od = openingData(logo);
  if (od.theme || od.ref) {
    const plain = Creative.plainStyle(P, F.heading, MODE === "hien-dai" ? "Montserrat" : F.body);
    const [st, colors] = creativeOpening ? [OPENING, openingColors] : [plain.style, plain.colors];
    // ảnh chính có chữ in sẵn → lấy nền phụ (hoặc nền dự phòng) để chữ in sẵn không lộ sau chủ đề
    const from = creativeOpening || (textInMain ? bgs[pool[0]].opening : bg.opening);
    pres.defineSlideMaster({ title: "THEME", background: { path: await Creative.themeBackground(from, path.join(outDir, "_bg", "bg-chu-de.jpg"), st, colors) } });
    const s = pres.addSlide({ masterName: "THEME", sectionTitle: "Mở đầu" });
    Creative.drawOpening(s, st, colors, { ...od, theme: creativeOpening ? od.theme : UP(od.theme), strip: true }, creativeTools);
    s.addNotes(`SLIDE CHỦ ĐỀ (nền có chủ đề + câu gốc, phần dưới để trống)\nTIẾP THEO: ${items[0] ? label(items[0]) : ""}`);
  }

  // --- Các mục ---
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const sec = `${it.n ? it.n + ". " : ""}${it.label ? it.label + " " : ""}${it.title}`.slice(0, 60);
    pres.addSection({ title: sec });
    // ảnh chính có chữ sẵn: slide tựa / nội dung của mục này lấy nền phụ kế tiếp (luân phiên theo mục)
    const kItem = textInMain ? pool[itemNo++ % pool.length] : null;
    const add = (master) => pres.addSlide({
      masterName: kItem !== null && (master === "HEAD" || master === "TITLE" || master === "CONTENT") ? `${master}_${kItem}_0` : master,
      sectionTitle: sec,
    });

    switch (it.kind) {
      case "song": await songSlides(pres, add, it, idx, notesFor, cfg.background.perSongCrop === false ? null : nextCrop()); break;
      case "scripture": await scriptureSlides(pres, add, it, idx, notesFor); break;
      case "reading": await readingSlides(pres, add, it, idx, notesFor); break;
      case "sermon": sermonSlides(pres, add, it, idx, notesFor); break;
      case "announcements": await announcementSlides(pres, add, it, idx, notesFor); break;
      case "closing": await closingSlide(pres, add, it, idx, notesFor, logo); break;
      default:
        await titleSlide(pres, add, it, idx, notesFor);
    }
  }

  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, path.basename(progDir) + ".pptx");
  step(3);
  await pres.writeFile({ fileName: outFile });
  const pack = await packageFonts(outFile, outDir);
  console.log(`ĐÓNG GÓI: ${path.relative(progDir, pack.zip)} (pptx + ${pack.files.length} file font: ${pack.families.join(", ")})`);
  let report = missing.length ? missing.map((m) => "- " + m).join("\n") : "(không thiếu gì)";
  if (uncatalogued.size) report += `\n\nẢNH NỀN CHƯA CÓ TRONG catalog.yaml (đang dùng mặc định: chữ giữa, màu chung) — Claude xem ảnh và ghi side/accent/font:\n` + [...uncatalogued].map((r) => "- " + r).join("\n");
  if (review.size) report += `\n\nCẦN XEM — danh xưng viết thường (nếu chỉ về Chúa thì viết HOA; nếu chỉ người thì bỏ qua):\n` + [...review].map((r) => "- " + r).join("\n");
  // kiểm tra bố cục bằng máy (chữ/hình ra ngoài slide, chữ quá khung) — xem check-pptx.js
  step(4);
  const chk = await require("./check-pptx").checkPptx(outFile);
  const fmt = (a) => a.slice(0, 15).map((e) => `- slide ${e.slide}: ${e.msg}`).join("\n") + (a.length > 15 ? `\n- … và ${a.length - 15} mục nữa (chạy check-pptx.js để xem đủ)` : "");
  if (chk.errors.length) { report += `\n\n❌ LỖI BỐ CỤC — chữ/hình ra ngoài mép slide, bị cắt khi chiếu (phải sửa trước khi đưa người dùng):\n` + fmt(chk.errors); process.exitCode = 3; }
  if (chk.warnings.length) report += `\n\n⚠️ CẢNH BÁO BỐ CỤC — chữ dài hơn khung chứa nó (xem slide đó trên Keynote):\n` + fmt(chk.warnings);
  report += `\n\nKiểm tra bố cục: ${chk.slides} slide — ${chk.errors.length} lỗi, ${chk.warnings.length} cảnh báo.`;
  fs.writeFileSync(path.join(outDir, "thieu.txt"), report + "\n");
  console.log("ĐÃ TẠO: " + outFile);
  console.log("CÒN THIẾU:\n" + report);
}

// khối tên (diễn giả, hướng dẫn) của slide mở đầu: thu nhỏ chữ (tối thiểu 16pt) để mỗi tên vừa 1 hàng,
// chỉ khi vẫn không vừa mới xuống dòng; trả về chiều cao THỰC (đo bằng bề rộng chữ) để không tràn đáy slide
function openingPeople(bw) {
  const lines = [];
  if (prog.speaker) lines.push(`${prog.speakerLabel || "Diễn giả"}: ${prog.speaker}`);
  if (prog.host) lines.push(`Hướng dẫn: ${prog.host}`);
  let pt = S.opening.people;
  while (pt > 16 && lines.some((t) => Mz.width(t, F.body, pt) > bw - 0.25)) pt -= 1;
  const n = lines.reduce((k, t) => k + Math.max(1, Math.ceil(Mz.width(t, F.body, pt) / (bw - 0.25))), 0);
  const h = n ? n * 0.36 + (lines.length - 1) * 0.06 + 0.1 : 0;
  const runs = lines.map((t, i) => ({ text: t, options: { breakLine: i < lines.length - 1 } }));
  return { runs, pt, h };
}

// nội dung slide mở đầu của phong cách sáng tạo; lời câu gốc lấy từ mục Kinh Thánh / bài giảng, không có thì chỉ ghi tham chiếu
function openingData(logo) {
  const kvRef = prog.keyVerseRef || "";
  const items = prog.items || [];
  const same = (a) => normv(a) === normv(kvRef);
  const verse = kvRef && (items.find((i) => i.keyVerse?.text && same(i.keyVerse.ref))?.keyVerse.text
    || items.find((i) => i.kind === "sermon" && i.keyVerseText && (!i.keyVerseRef || same(i.keyVerseRef)))?.keyVerseText);
  return {
    denomination: cfg.church.denomination, branch: cfg.church.branch, logo: fs.existsSync(logo) ? logo : null,
    title: prog.title || cfg.defaultTitles[prog.type], date: Creative.dateVi(prog.date), theme: prog.theme || "",
    verse: verse ? names(verse, kvRef).replace(/^[“"]|[”"]$/g, "") : "", ref: kvRef,
    people: [prog.host && { label: "Hướng dẫn", name: prog.host }, prog.speaker && { label: prog.speakerLabel || "Diễn giả", name: prog.speaker }].filter(Boolean),
  };
}

// Slide mở đầu cổ điển — cả khối căn giữa slide (ảnh mở đầu đã được làm tối ở giữa, xem backgrounds.js centerFade):
// logo · hệ phái · chi hội · thập tự · TỰA · CHỦ ĐỀ (lớn, màu nhấn) · câu gốc · khối tên. Chủ đề tự thu nhỏ cho cả khối vừa slide.
function openingCenter(pres, s, logo) {
  const O = S.opening, bw = 10.2, bx = (W - bw) / 2, cx = W / 2;
  const hasLogo = fs.existsSync(logo);
  const title = prog.title || cfg.defaultTitles[prog.type];
  const tSize = fitSize(title, bw, O.title, 2, "headingCaps", 18);
  const tPer = cpl(bw, tSize, "headingCaps");
  const tH = titleLines(title, tPer) * Mz.lineHeight(F.heading, tSize, 1.0) + 0.12;
  const theme0 = (prog.theme || "").toLocaleUpperCase("vi");
  const ppl = openingPeople(bw);
  const fixedH = (hasLogo ? 0.86 : 0) + 0.34 + 0.42 + 0.62 + tH + 0.1 + (prog.keyVerseRef ? 0.55 : 0) + (ppl.h ? 0.2 + ppl.h : 0);
  let thSize = fitTitle(theme0, bw, O.theme, 2, "headingCaps", 36), thPer, thH;
  for (;;) {
    thPer = cpl(bw, thSize, "headingCaps");
    thH = theme0 ? titleLines(theme0, thPer) * Mz.lineHeight(F.heading, thSize, 0.95) + 0.12 : 0;
    if (fixedH + thH <= H - 0.6 || thSize <= 36) break;
    thSize -= 2;
  }
  let y = Math.max(0.3, (H - fixedH - thH) / 2);
  if (hasLogo) { s.addImage({ path: logo, x: cx - 0.38, y, w: 0.76, h: 0.76, altText: "Logo Hội Thánh" }); y += 0.86; }
  text(s, cfg.church.denomination, { x: bx, y, w: bw, h: 0.34, fontFace: F.heading, fontSize: O.denomination, color: P.accent, align: "center", charSpacing: 3, bold: true, shadow: shadowStrong() }); y += 0.34;
  text(s, cfg.church.branch, { x: bx, y, w: bw, h: 0.42, fontFace: F.heading, fontSize: O.branch, color: P.accent, align: "center", italic: true, shadow: shadowStrong() }); y += 0.42;
  ornament(pres, s, cx, y + 0.28, 2.1, P.accent); y += 0.62;
  text(s, titleBreak(title, tPer), { x: bx, y, w: bw, h: tH, fontFace: F.heading, fontSize: tSize, color: P.ivory, bold: true, align: "center", valign: "top", lineSpacingMultiple: 1.0, shadow: shadowStrong() }); y += tH + 0.1;
  if (theme0) { text(s, titleBreak(theme0, thPer), { x: bx, y, w: bw, h: thH, fontFace: F.heading, fontSize: thSize, color: P.accent, bold: true, align: "center", valign: "top", lineSpacingMultiple: 0.95, glow: { size: 12, opacity: 0.35, color: P.accent }, shadow: shadowStrong() }); y += thH; }
  if (prog.keyVerseRef) { text(s, prog.keyVerseRef, { x: bx, y: y + 0.05, w: bw, h: 0.45, fontFace: F.heading, fontSize: O.keyVerse, color: P.ivory, italic: true, align: "center", shadow: shadowStrong() }); y += 0.55; }
  if (ppl.h) text(s, ppl.runs, { x: bx, y: y + 0.2, w: bw, h: ppl.h, fontSize: ppl.pt, color: P.text, align: "center", valign: "top", paraSpaceAfter: 4, shadow: shadowStrong() });
}

// Slide mở đầu căn trái (hien-dai) — khối chữ ở 55% bên trái, nơi ảnh mở đầu đã được làm tối
function openingLeft(pres, s, logo) {
  const O = S.opening, bx = 0.85, bw = W * 0.55 - 1.0;
  if (fs.existsSync(logo)) s.addImage({ path: logo, x: bx, y: 0.55, w: 0.7, h: 0.7, altText: "Logo Hội Thánh" });
  text(s, cfg.church.denomination, { x: bx - 0.1, y: 1.42, w: bw, h: 0.34, fontFace: "Montserrat", fontSize: 14, bold: true, color: P.accent, charSpacing: 4 });
  text(s, cfg.church.branch, { x: bx - 0.1, y: 1.76, w: bw, h: 0.4, fontFace: "Montserrat", fontSize: 16, color: P.ivory, charSpacing: 2 });
  s.addShape(pres.shapes.RECTANGLE, { x: bx, y: 2.38, w: 1.3, h: 0.07, fill: { color: P.accent }, line: { type: "none" } });
  const title = UP(prog.title || cfg.defaultTitles[prog.type]);
  const tf = "Montserrat";
  const tSize = fitTitle(title, bw, O.title, 2, "headingCaps", 16, tf);
  const tPer = cpl(bw, tSize, "headingCaps", tf);
  let y = 2.55;
  const tH = titleLines(title, tPer) * Mz.lineHeight(tf, tSize, 1.0) + 0.15;
  text(s, titleBreak(title, tPer), { x: bx - 0.1, y, w: bw, h: tH, fontFace: tf, fontSize: tSize, bold: true, color: P.ivory, valign: "top", charSpacing: 1 });
  y += tH + 0.2;
  const theme0 = (prog.theme || "").toLocaleUpperCase("vi");
  const thf = "Montserrat";
  // phần dưới chủ đề: câu gốc + khối tên — chủ đề tự thu nhỏ để cả khối vừa khung, không đè nhau
  const ppl = openingPeople(bw);
  const below = 0.15 + (prog.keyVerseRef ? 0.5 : 0) + (ppl.h ? ppl.h + 0.05 : 0);
  let thSize = fitTitle(theme0, bw, 72, 2, "headingCaps", 40, thf), thPer, thH;
  for (;;) {
    thPer = cpl(bw, thSize, "headingCaps", thf);
    thH = titleLines(theme0, thPer) * Mz.lineHeight(thf, thSize, 0.92) + 0.15;
    if (y + thH + below <= H - 0.3 || thSize <= 40) break;
    thSize -= 2;
  }
  text(s, titleBreak(theme0, thPer), { x: bx - 0.1, y, w: bw, h: thH, fontFace: thf, fontSize: thSize, bold: true, color: P.accent, valign: "top", lineSpacingMultiple: 0.92, shadow: shadow() });
  y += thH + 0.15;
  if (prog.keyVerseRef) {
    text(s, prog.keyVerseRef, { x: bx - 0.1, y, w: bw, h: 0.45, fontFace: "Montserrat", fontSize: 20, color: P.ivory, charSpacing: 2 });
    y += 0.5;
  }
  // khối tên chạy nối tiếp (không đè lên câu gốc khi chủ đề 2 dòng cỡ lớn), nhưng không thấp hơn 6.2in và luôn nằm trọn trong slide
  if (ppl.h) text(s, ppl.runs, { x: bx - 0.1, y: Math.min(Math.max(6.2, y), H - 0.25 - ppl.h), w: bw, h: ppl.h, fontSize: ppl.pt, color: P.text, valign: "top", paraSpaceAfter: 4 });
}

// Khối tựa dùng chung: [thập tự] · TỰA NHỎ · TỰA LỚN · dòng phụ — căn giữa theo chiều dọc,
// đặt ở vùng trống của ảnh (side: left | right | center). st = phong cách riêng của ảnh nền (màu, font).
// hien-dai có bố cục riêng (titleModern).
function sideTitle(pres, s, opts, side = "center", st = {}) {
  if (MODE === "hien-dai") return titleModern(pres, s, opts, side, st);
  const { kicker, title, sub } = opts;
  const p = { ...P, ...Object.fromEntries(Object.entries(st).filter(([, v]) => v)) };
  const hf = st.headingFont || F.heading;
  const bw = side === "center" ? CW - 0.6 : W * 0.52 - 0.8;
  const bx = side === "left" ? 0.6 : side === "right" ? W - 0.6 - bw : MX + 0.3;
  const cx = bx + bw / 2;
  const t = UP(title), kind = cfg.uppercaseTitles ? "headingCaps" : "heading";
  const size = fitTitle(t, bw, side === "center" ? S.itemTitle : 60, side === "center" ? 2 : 3, kind, 36, hf);
  const per = cpl(bw, size, kind, hf);
  const th = titleLines(t, per) * Mz.lineHeight(hf, size, 1.0) + 0.1;   // chiều cao thật của tựa (theo metrics font)
  const kh = kicker ? 0.6 : 0, sh = sub ? 0.7 : 0;
  let y = Math.max(0.5, (H - (0.45 + kh + th + sh)) / 2);           // cả khối nằm giữa theo chiều dọc
  ornament(pres, s, cx, y + 0.17, side === "center" ? 1.6 : 1.5, p.accent); y += 0.45;
  if (kicker) { text(s, UP(kicker), { x: bx, y, w: bw, h: 0.5, fontFace: hf, fontSize: 24, color: p.accent, bold: true, align: "center", charSpacing: 4, shadow: CENTERED ? shadowStrong() : shadow() }); y += kh; }
  text(s, titleBreak(t, per), { x: bx, y, w: bw, h: th, fontFace: hf, fontSize: size, color: p.ivory, bold: true, align: "center", valign: "top", lineSpacingMultiple: 1.0, shadow: CENTERED ? shadowStrong() : shadow() });
  y += th;
  if (sub) text(s, sub, { x: bx, y: y + 0.1, w: bw, h: 0.6, fontSize: 28, color: p.accent, align: "center", italic: true, shadow: CENTERED ? shadowStrong() : shadow() });
}

// vùng đặt khối tựa theo phía trống của ảnh
function titleBox(side, centerW) {
  const bw = side === "center" ? centerW : W * 0.5 - 0.7;
  const bx = side === "right" ? W - 0.7 - bw : side === "left" ? 0.8 : (W - bw) / 2;
  return { bx, bw };
}

// hien-dai: căn trái, thanh màu nhấn dọc bên trái khối chữ, Montserrat
function titleModern(pres, s, { kicker, title, sub }, side, st) {
  const p = { ...P, ...Object.fromEntries(Object.entries(st).filter(([, v]) => v)) };
  const hf = st.headingFont || LOOK?.heading || "Montserrat";
  const { bx, bw } = titleBox(side, W * 0.68);
  const tx = bx + 0.4, tw = bw - 0.4;
  const t = UP(title);
  const size = fitTitle(t, tw, side === "center" ? 72 : 60, 3, "headingCaps", 36, hf);
  const per = cpl(tw, size, "headingCaps", hf);
  const th = titleLines(t, per) * Mz.lineHeight(hf, size, 0.95) + 0.1;
  const kh = kicker ? 0.55 : 0, sh = sub ? 0.65 : 0;
  let y = Math.max(0.5, (H - (kh + th + sh)) / 2);
  s.addShape(pres.shapes.RECTANGLE, { x: bx, y: y + 0.08, w: 0.1, h: kh + th + sh - 0.16, fill: { color: p.accent }, line: { type: "none" } });
  if (kicker) {
    // nhãn nhỏ giãn chữ: thu nhỏ (tối thiểu 14pt) để luôn vừa 1 dòng trong khối chữ bên trái
    const k = UP(kicker), kw = (pt) => Mz.width(k, "Montserrat", pt, { bold: true }) + (k.length * 6) / 72 + 0.25;
    let kpt = 20;
    while (kpt > 14 && kw(kpt) > tw) kpt--;
    text(s, k, { x: tx, y, w: tw, h: 0.5, fontFace: "Montserrat", fontSize: kpt, bold: true, color: p.accent, charSpacing: 6, shadow: shadow() });
    y += kh;
  }
  text(s, titleBreak(t, per), { x: tx, y, w: tw, h: th, fontFace: hf, fontSize: size, bold: true, color: p.ivory, valign: "top", lineSpacingMultiple: 0.95, shadow: shadow() });
  y += th;
  if (sub) text(s, sub, { x: tx, y: y + 0.05, w: tw, h: 0.55, fontFace: "Montserrat", fontSize: 24, color: p.ivory, shadow: shadow() });
}

// Slide tựa (mục thông thường) — dùng ảnh nền đặc trưng nếu có (assets/backgrounds), không thì nền chủ đề
async function titleSlide(pres, add, it, idx, notesFor, kicker) {
  const sp = await special(it);
  const s = add(sp ? sp.master : "HEAD");
  const showPerson = it.showPerson ?? false;
  const who = it.performer ? `${it.performerRole ? it.performerRole + ": " : ""}${it.performer}` : it.person;
  const sub = showPerson && who && who.toLowerCase() !== (kicker || "").toLowerCase() ? who : null;
  sideTitle(pres, s, { kicker, title: it.title, sub, num: it.n }, sp ? sp.side : CENTERED ? "center" : "left", sp ? sp.st : {});
  s.addNotes(notesFor(idx));
}

// Tựa bài hát: trên = "THÁNH CA [số]"; dưới = hình thức trình bày (Tốp ca nam, Đơn ca: Diệu Yến...)
function songKicker(it) {
  if (it.kicker) return it.kicker;
  const num = it.number || /thánh\s*ca\s*(\d+)/i.exec(it.label || "")?.[1];
  const word = cfg.songs?.kicker || "Thánh ca";
  return num ? `${word} ${num}` : word;
}
// Dòng dưới tựa bài hát = HÌNH THỨC trình bày (+ tên). Chức năng tiết mục ("Hát kêu gọi", "Tôn vinh"...)
// KHÔNG hiện trên slide (đã có trong speaker notes).
const FORM_RE = /^(đơn ca|song ca|tam ca|tứ ca|ngũ ca|tốp ca|hợp ca|đồng ca|ca đoàn|ban\s|nhóm\s|độc tấu|hòa tấu|hoà tấu)/i;
function songSub(it) {
  const perf = (it.performer || "").trim();
  // 1) hình thức: performerRole (nếu là hình thức) → label (nếu là hình thức) → suy từ số người
  let form = [it.label, it.performerRole].find((x) => x && FORM_RE.test(x)) || ""; // nhãn cụ thể hơn ("Hợp ca thiếu nhi")
  if (!form && perf && !FORM_RE.test(perf)) {
    const n = perf.split(/\s*(?:\+|,|&|\svà\s)\s*/).filter(Boolean).length;
    form = n === 1 ? "Đơn ca" : n === 2 ? "Song ca" : n === 3 ? "Tam ca" : n === 4 ? "Tứ ca" : "Tốp ca";
  }
  if (!perf) return form || null;
  if (FORM_RE.test(perf)) return perf;                      // "Ban Thanh tráng", "Tốp ca nam"
  // bỏ tên nếu trùng ý với hình thức ("Hợp ca thiếu nhi" / "Các em thiếu nhi")
  const lastWord = normv(perf.split(/\s+/).pop());
  if (form && lastWord && normv(form).includes(lastWord)) return form;
  return form ? `${form}: ${perf}` : perf;
}

async function songSlides(pres, add, it, idx, notesFor, crop) {
  const M = (base) => (crop === null || crop === undefined ? base : `${base}_${crop}`);
  // slide tựa bài hát: chia đôi (chữ trái, ảnh rõ phải) khi có khung riêng; không thì căn giữa
  const s = add(crop === null || crop === undefined ? "HEAD" : M("HEAD"));
  sideTitle(pres, s, { kicker: songKicker(it), title: it.title, sub: songSub(it), num: it.n }, CENTERED ? "center" : "left");
  s.addNotes(notesFor(idx, it.titleOnly ? "chỉ slide tựa — Hội Thánh hát theo sách" : ""));
  if (it.titleOnly) return; // bài hát thuộc lòng / hát theo sách: chỉ 1 slide tựa, không chiếu lời

  let groups = []; // [{lines, pt, ls, chorus}]
  if (it.pptx) {
    const f = path.join(progDir, it.pptx);
    if (!fs.existsSync(f)) missing.push(`Bài hát "${it.title}": không thấy file ${it.pptx}`);
    else {
      let slides = await extractSlides(f);
      const norm = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (slides.length && norm(slides[0].join(" ")).includes(norm(it.title))) slides = slides.slice(1); // bỏ slide tựa có sẵn
      for (const sl of slides) groups.push(...songChunks(sl.map((l) => names(l, it.title))));
    }
  } else if (it.lyrics) {
    const { order, sections } = it.lyrics;
    const keys = order || Object.keys(sections);
    // đánh số câu khi bài có từ 2 câu trở lên: "1." ở đầu dòng đầu tiên của mỗi câu; điệp khúc: "ĐK:"
    const verseCount = new Set(keys.filter((k) => /^C\d+/i.test(k))).size;
    const numbering = (cfg.songs?.numberVerses ?? true) && verseCount >= 2;
    for (const key of keys) {
      const sec = sections[key];
      if (!sec) { missing.push(`Bài hát "${it.title}": thứ tự có "${key}" nhưng không có lời`); continue; }
      const chorus = /^(ĐK|DK|điệp khúc)/i.test(key);
      const vn = /^C(\d+)/i.exec(key);
      const prefix = !numbering ? "" : vn ? `${vn[1]}. ` : chorus ? "ĐK: " : "";
      // dòng trống trong đoạn = gợi ý ngắt slide
      const blocks = []; let b = [];
      for (const l of sec) { if (!l.trim()) { if (b.length) blocks.push(b); b = []; } else b.push(names(l.trim(), it.title)); }
      if (b.length) blocks.push(b);
      blocks.forEach((bl, bi) => {
        // gắn tiền tố vào dòng đầu để tính độ rộng khi chia slide/ngắt dòng
        const src = bi === 0 && prefix ? [prefix + bl[0], ...bl.slice(1)] : bl;
        songChunks(src).forEach((g, gi) =>
          groups.push({ ...g, chorus, prefix: bi === 0 && gi === 0 ? prefix : "" }));
      });
    }
  }
  if (!groups.length) {
    missing.push(`Bài hát "${label2(it)}": THIẾU LỜI`);
    const s = add(M("CONTENT"));
    text(s, "[THIẾU LỜI]", { x: MX, y: 2.6, w: CW, h: 1.2, fontSize: 54, bold: true, color: WARN(), align: "center" });
    text(s, `${label2(it)} — bổ sung trong noi-dung.md hoặc bai-hat/*.pptx`, { x: MX, y: 3.9, w: CW, h: 0.6, fontSize: 20, color: P.muted, align: "center" });
    s.addNotes(notesFor(idx, "THIẾU LỜI"));
    return;
  }
  groups.forEach((g, i) => {
    const s = add(M("CONTENT"));
    header(pres, s, label2(it));
    const runs = [], per = cpl(CW, g.pt, "body");
    g.lines.forEach((l, j) => {
      const bal = balance(l, per);
      const brk = { breakLine: j < g.lines.length - 1 };
      if (j === 0 && g.prefix && bal.startsWith(g.prefix)) {
        // số câu / "ĐK:" màu nhấn, đậm, không nghiêng
        runs.push({ text: g.prefix, options: { color: P.accent, bold: true, italic: false } });
        runs.push({ text: bal.slice(g.prefix.length), options: brk });
      } else runs.push({ text: bal, options: brk });
    });
    text(s, runs, { x: MX, y: 0.85, w: CW, h: LYRICS_H, fontSize: g.pt, color: P.text, align: "center", valign: "middle", italic: !!g.chorus, lineSpacingMultiple: g.ls, shadow: shadow() });
    s.addNotes(notesFor(idx, `lời ${i + 1}/${groups.length}${g.chorus ? " — điệp khúc" : ""}`));
  });
}
const label2 = (it) => (it.kind === "song" ? songKicker(it) + " · " : it.label ? it.label + " · " : "") + it.title;

async function scriptureSlides(pres, add, it, idx, notesFor) {
  // tên bản dịch KHÔNG hiện trên slide (chỉ ghi trong speaker notes); bật lại bằng scripture.showVersion: true
  const head = `${it.ref}${it.version && cfg.scripture?.showVersion ? "  (" + it.version + ")" : ""}`;
  const verNote = it.version ? ` — ${it.version}` : "";
  // slide tham chiếu
  await titleSlide(pres, add, { ...it, title: it.ref, showPerson: false }, idx, notesFor, it.title || "Đọc Kinh Thánh");

  if (!it.verses || !it.verses.length) {
    missing.push(`Kinh Thánh ${it.ref}: THIẾU NỘI DUNG (dán vào noi-dung.md, ghi rõ bản dịch)`);
    const s = add("CONTENT");
    text(s, "[THIẾU NỘI DUNG KINH THÁNH]", { x: MX, y: 2.8, w: CW, h: 1.2, fontSize: 48, bold: true, color: WARN(), align: "center" });
    text(s, head, { x: MX, y: 4.0, w: CW, h: 0.6, fontSize: 22, color: P.muted, align: "center" });
    s.addNotes(notesFor(idx, "THIẾU NỘI DUNG"));
  } else {
    const verses = it.verses.map((v) => ({ ...v, text: names(v.text, `${it.ref} c.${v.n}`) }));
    // Kinh Thánh: lề hẹp hơn để mỗi dòng chứa nhiều chữ hơn
    const SX = 0.35, SW = W - 2 * SX, AREA_H = 6.5;
    const SMAX = S.scriptureMax || 75, SMIN = S.scriptureMin || 65;
    // cỡ chữ LỚN NHẤT (SMAX → SMIN) mà đoạn chữ vẫn nằm trọn trong vùng hiển thị; ưu tiên giãn dòng 1.0 rồi mới 0.92
    const fitPt = (flat) => {
      for (let p = SMAX; p >= SMIN; p--) {
        const n = wrapCount(flat, cpl(SW, p, "body"));
        for (const l of [1.0, 0.92]) if (n * Mz.lineHeight(F.body, p, l) <= AREA_H) return { pt: p, ls: l };
      }
      return null;
    };
    // MỖI CÂU 1 SLIDE. Câu vừa 1 slide (ở cỡ nào đó trong SMAX…SMIN) → giữ trọn, chữ to nhất có thể.
    // Không vừa cả ở SMIN → tách ở dấu câu (đo ở SMIN, chừa chỗ cho "…"), mỗi mảnh lại phóng to tối đa,
    // các mảnh nối bằng "…" ở cuối slide trước / đầu slide sau.
    const slides = [];
    for (const v of verses) {
      const full = `#${v.n} ${v.text}`;
      const f = fitPt(full);
      if (f) { slides.push({ flat: full, ...f, part: "" }); continue; }
      const perMin = reserveEll(cpl(SW, SMIN, "body"));
      const maxL = Math.max(1, Math.floor(AREA_H / Mz.lineHeight(F.body, SMIN, 0.92)));
      const pieces = splitProse([{ n: v.n, text: v.text }], perMin, maxL).map((pc) => pc.map((c) => (c.n ? `#${c.n} ` : "") + c.text).join(" "));
      ellipsize(pieces).forEach((flat, i) =>
        slides.push({ flat, ...(fitPt(flat) || { pt: SMIN, ls: 0.92 }), part: ` (phần ${i + 1}/${pieces.length})` }));
    }
    slides.forEach((sl, i) => {
      const s = add("CONTENT");
      if (MODE === "co-dien") text(s, head, { x: SX, y: 0.2, w: SW, h: 0.4, fontSize: 18, color: P.accent, align: "center", bold: true });
      else header(pres, s, head, { color: P.accent, x: SX, w: SW });
      // chuỗi của slide (số câu = token "#n"), ngắt dòng cân bằng ở đúng cỡ chữ của slide, rồi tách lại thành runs
      const { flat, pt, ls } = sl;
      const lines = balance(flat, cpl(SW, pt, "body")).split("\n");
      const runs = [];
      lines.forEach((line, li) => {
        const words = line.split(" ");
        let buf = [];
        const flush = (last) => { if (buf.length) runs.push({ text: buf.join(" ") + (last ? "" : " "), options: {} }); buf = []; };
        words.forEach((w, wi) => {
          const m = /^#(\d+)$/.exec(w);
          if (m) { flush(false); runs.push({ text: m[1] + " ", options: { fontSize: Math.round(pt * 0.55), color: P.accent, bold: true, superscript: true } }); }
          else buf.push(w);
          if (wi === words.length - 1) flush(true);
        });
        if (li < lines.length - 1 && runs.length) runs[runs.length - 1].options.breakLine = true;
      });
      text(s, runs, { x: SX, y: 0.7, w: SW, h: 6.6, fontSize: pt, align: "center", valign: "middle", lineSpacingMultiple: ls, shadow: shadow() });
      s.addNotes(notesFor(idx, `slide ${i + 1}/${slides.length}${sl.part}${verNote}`));
    });
  }

  if (it.keyVerse) {
    const kv = it.keyVerse;
    if (!kv.text) { missing.push(`Câu gốc ${kv.ref}: thiếu nội dung`); return; }
    // câu gốc: ưu tiên TRỌN 1 slide — cỡ chữ lớn nhất trong keyVerseMax → keyVerseMin mà vừa vùng chữ, không giới hạn số dòng.
    // Dài hơn nữa mới tách ở dấu câu, chia đều các mảnh (không để slide cuối trơ vài chữ), nối bằng "…".
    // Font serif nghiêng riêng cho câu gốc, dùng chung mọi phong cách (Montserrat không có kiểu nghiêng thật).
    const SX = 0.5, SW = W - 2 * SX, KY = 1.0, KH = 5.35, kvText = names(kv.text, kv.ref);
    const KF = F.keyVerse || "Playfair Display";
    const KMAX = S.keyVerseMax || 70, KMIN = S.keyVerseMin || 56;
    const kper = (pt) => cpl(SW, pt, "body", KF);
    const kLines = (pt) => Math.floor(KH / leading(pt, 1.27));
    const kfit = (t) => { for (let p = KMAX; p >= KMIN; p--) if (balance(t, kper(p)).split("\n").length <= kLines(p)) return p; return null; };
    let pieces = [kvText];
    if (!kfit(kvText)) {
      const per = reserveEll(kper(KMIN));
      const cut = (cap) => splitProse([{ text: kvText }], per, cap);
      const k = cut(kLines(KMIN)).length;
      let cap = 1;
      while (cut(cap).length > k) cap++;
      pieces = ellipsize(cut(cap).map((p) => p.map((c) => c.text).join(" ")));
    }
    const kpt = Math.min(...pieces.map((t) => kfit(t) || KMIN));
    pieces.forEach((p, i) => {
      const s = add("TITLE");
      text(s, "CÂU GỐC", { x: SX, y: 0.45, w: SW, h: 0.5, fontFace: F.heading, fontSize: 22, color: P.accent, bold: true, align: "center", charSpacing: 5 });
      text(s, balance(p, kper(kpt)), { x: SX, y: KY, w: SW, h: KH, fontFace: KF, fontSize: kpt, italic: true, color: P.ivory, align: "center", valign: "middle", lineSpacing: leading(kpt, 1.27) * 72, shadow: shadowStrong() });
      if (i === pieces.length - 1) text(s, `(${kv.ref})`, { x: SX, y: 6.45, w: SW, h: 0.6, fontFace: KF, fontSize: 28, color: P.accent, align: "center", bold: true });
      s.addNotes(notesFor(idx, `câu gốc ${i + 1}/${pieces.length} — ${kpt}pt`));
    });
  }
}

async function readingSlides(pres, add, it, idx, notesFor) {
  // có phụ đề (vd "An Tâm Do Xác Tín") → tựa nhỏ là tên mục, tựa lớn là phụ đề
  if (it.subtitle) await titleSlide(pres, add, { ...it, title: it.subtitle, showPerson: false }, idx, notesFor, it.title);
  else await titleSlide(pres, add, { ...it, showPerson: false }, idx, notesFor);
  if (it.titleOnly) return; // Hội Thánh đọc thuộc lòng (vd Tín điều): chỉ 1 slide tựa
  const lines = it.lines;
  // chỉ Kinh Thánh Đối Đáp có lời (tra CSDL / dán tay); mục đọc khác (Tín điều…) không có lời → chỉ slide tựa
  if ((!lines || !lines.length) && !doiDapNumber(it)) return;
  if (!lines || !lines.length) {
    const s = add("CONTENT");
    text(s, `[THIẾU NỘI DUNG: ${it.title}]`, { x: MX, y: 2.8, w: CW, h: 1.4, fontSize: 44, bold: true, color: WARN(), align: "center" });
    s.addNotes(notesFor(idx, "THIẾU NỘI DUNG"));
    return;
  }
  // dòng: "HD: ..." | "HT: ..." | "..." ; dòng trống = ngắt slide
  const parsed = []; let block = [];
  for (const raw of lines) {
    if (!raw.trim()) { if (block.length) parsed.push(block); block = []; continue; }
    const m = /^(HD|HT):\s*(.*)$/.exec(raw.trim());
    // dòng tham chiếu "— Thi-thiên 118:1-21": không đọc, đi kèm slide cuối của đoạn (chữ nhỏ màu nhấn)
    if (!m && /^[—–-]\s/.test(raw.trim())) block.push({ role: "REF", text: raw.trim() });
    else block.push(m ? { role: m[1], text: names(m[2], it.title) } : { role: "", text: names(raw.trim(), it.title) });
  }
  if (block.length) parsed.push(block);
  // Phần Hội Thánh đọc = màu vàng + đậm (không có dòng chú thích "Hướng dẫn · Hội Thánh"). Lề hẹp như Kinh Thánh.
  // Nhiều chữ trên mỗi slide, ưu tiên 4–5 dòng (reading-pack.js):
  //   1) cả lượt đọc (giữa 2 dòng trống) vừa 1 slide (≤ 5 dòng) ở cỡ chữ lớn nhất trong readingMax → readingMin
  //   2) không vừa → dồn các câu vào slide tới 4–5 dòng; câu làm slide vượt 5 dòng thì tách ở dấu câu để slide
  //      đủ 4 dòng (không được thì 5), phần còn lại sang slide sau, nối "…"
  //   3) không có dấu câu hợp → tách theo từ
  // Dòng được đếm ở readingMin (cỡ nhỏ nhất); mỗi slide tự chọn cỡ lớn nhất vừa trọn nội dung của nó.
  // AREA_H chừa lề trong của khung chữ + khoảng 8pt sau đoạn cuối (khung cao 6.6in) — đo thực tế trên Keynote
  const RX = 0.35, RW = W - 2 * RX, AREA_H = 6.15, GAP = 8 / 72, REF_H = 0.7;
  const RMAX = S.readingMax || 75, RMIN = S.readingMin || 65;
  const fit = (texts, extra = 0) => fitBlock(texts, RW, "bodyBold", RMAX, RMIN, AREA_H, GAP, extra);
  const perMin = cpl(RW, RMIN, "bodyBold");
  const pack = {
    lines: (t) => wrapCount(t, perMin),
    fits: (texts, extra) => !!fit(texts, extra),
    splitWords: (t) => splitLong(t, RW, "bodyBold", RMIN, AREA_H),
  };
  const slides = [];
  for (const b0 of parsed) {
    const refs = b0.filter((l) => l.role === "REF").map((l) => l.text);
    const b = b0.filter((l) => l.role !== "REF");
    if (!b.length) { if (refs.length && slides.length) slides[slides.length - 1].refs = refs; continue; }
    const extra = refs.length ? REF_H : 0;
    const groups = packRows(b, { ...pack, extraLast: extra });
    groups.forEach((g, gi) => {
      const last = gi === groups.length - 1;
      const f = fit(g.map((l) => l.text), last ? extra : 0) || fit(g.map((l) => l.text)) || { pt: RMIN, ls: 0.92 };
      slides.push({ lines: g, ...f, ...(last && refs.length ? { refs } : {}) });
    });
  }
  slides.forEach((sl, i) => {
    const s = add("CONTENT");
    header(pres, s, (it.subtitle ? it.subtitle + " · " : "") + it.title, { x: RX, w: RW });
    const per = cpl(RW, sl.pt, "bodyBold");
    const refs = sl.refs || [];
    const runs = sl.lines.map((l, j) => ({ text: balance(l.text, per), options: { breakLine: j < sl.lines.length - 1 || refs.length > 0, color: l.role === "HT" ? P.response : P.text, bold: l.role === "HT" } }));
    refs.forEach((r, j) => runs.push({ text: r, options: { fontSize: 32, color: P.accent, bold: false, breakLine: j < refs.length - 1 } }));
    text(s, runs, { x: RX, y: 0.75, w: RW, h: 6.6, fontSize: sl.pt, align: "center", valign: "middle", lineSpacingMultiple: sl.ls, paraSpaceAfter: 8, shadow: shadow() });
    s.addNotes(notesFor(idx, `${i + 1}/${slides.length} — ${sl.pt}pt`));
  });
}

function sermonSlides(pres, add, it, idx, notesFor) {
  const s = add(CENTERED ? "HEAD" : "TITLE"); // co-dien: cùng nền slide tựa (khối chữ căn giữa)
  const hasKv = !!it.keyVerseText;
  // không có câu gốc → khối tựa nằm giữa slide; có câu gốc → đẩy lên trên
  const y0 = hasKv ? 1.35 : 2.2;
  ornament(pres, s, W / 2, y0 - 0.72, 1.6, P.accent);
  text(s, (it.kicker || "GIẢNG LỜI CHÚA").toUpperCase(), { x: MX, y: y0 - 0.55, w: CW, h: 0.5, fontFace: F.heading, fontSize: 22, color: P.accent, bold: true, align: "center", charSpacing: 5 });
  const theme0 = it.title.toUpperCase();
  let size = fitSize(theme0, CW - 1, hasKv ? 58 : 66, 2, "headingCaps", 40);
  // font tựa của phong cách sáng tạo có thể cao hơn Playfair → thu cho vừa khung cao 2 in
  if (LOOK) while (size > 40 && titleLines(theme0, cpl(CW - 1, size, "headingCaps")) * Mz.lineHeight(F.heading, size, 0.95) > 1.95) size--;
  const theme = balance(theme0, cpl(CW - 1, size, "headingCaps"));
  text(s, theme, { x: MX + 0.5, y: y0, w: CW - 1, h: 2.0, fontFace: F.heading, fontSize: size, color: P.accent, bold: true, align: "center", valign: "middle", lineSpacingMultiple: 0.95, glow: { size: 12, opacity: 0.35, color: P.accent }, shadow: shadow() });
  if (it.ref) text(s, it.ref, { x: MX, y: y0 + 2.15, w: CW, h: 0.55, fontFace: F.heading, fontSize: 28, color: P.ivory, italic: true, align: "center" });
  if (hasKv) {
    const kvSize = fitSize(it.keyVerseText, CW - 2, 24, 3, "body", 18);
    text(s, `“${names(it.keyVerseText, it.keyVerseRef || it.title)}”`, { x: MX + 1, y: 4.35, w: CW - 2, h: 1.45, fontSize: kvSize, color: P.text, italic: true, align: "center", valign: "middle", shadow: shadow() });
    if (it.keyVerseRef) text(s, `(${it.keyVerseRef})`, { x: MX, y: 5.8, w: CW, h: 0.45, fontSize: 20, color: P.accent, bold: true, align: "center" });
  }
  if (it.person) text(s, it.person, { x: MX, y: 6.55, w: CW, h: 0.5, fontSize: 22, color: P.muted, align: "center" });
  s.addNotes(notesFor(idx, "tựa bài giảng"));

  (it.points || []).forEach((pt, i) => {
    const p = typeof pt === "string" ? { text: pt } : pt;
    const ps = add("CONTENT");
    text(ps, it.title, { x: MX, y: 0.3, w: CW, h: 0.42, fontSize: 16, color: P.muted, align: "center" });
    if (p.marker) text(ps, p.marker, { x: MX, y: 1.2, w: CW, h: 1.0, fontFace: F.heading, fontSize: 54, color: P.accent, bold: true, align: "center" });
    const size2 = fitSize(p.text, CW, S.sermonPoint, 4, "bodyBold", 36);
    text(ps, p.text, { x: MX, y: 2.2, w: CW, h: 3.6, fontSize: size2, bold: true, align: "center", valign: "middle", shadow: shadow() });
    if (p.ref) text(ps, p.ref, { x: MX, y: 5.9, w: CW, h: 0.6, fontFace: F.heading, fontSize: 28, color: P.accent, italic: true, align: "center" });
    ps.addNotes(notesFor(idx, `ý ${i + 1}`));
  });
}

async function announcementSlides(pres, add, it, idx, notesFor) {
  await titleSlide(pres, add, { ...it, showPerson: false }, idx, notesFor);
  const list = it.announcements || [];
  if (!list.length) { missing.push("Thông báo: chưa có nội dung"); return; }
  // Thiết kế: CANH TRÁI, mỗi thông báo 1 mục có chấm tròn màu nhấn làm đầu dòng.
  //   Nhãn trước dấu ":" (mốc thời gian "19h30 thứ Năm 03/12/2026", "Bài đọc Kinh Thánh"…) → dòng riêng, màu nhấn, đậm;
  //   nội dung ở các dòng dưới, thụt vào thẳng hàng với nhãn.
  // Cỡ chữ: lớn nhất trong announcementMax → announcementMin (66 → 55pt) mà hiện TRỌN thông báo trên 1 slide;
  // thông báo dài thu tiếp tới announcementFloor (40pt) để vẫn trọn 1 slide. Giãn dòng cố định (xem leading).
  // Dễ đọc trước hết: thông báo dài hơn 1 dòng (kể cả dòng nhãn) → 1 slide riêng. Chỉ các thông báo ngắn trọn 1 dòng
  // liền nhau mới gộp chung (tối đa 3). Chỉ khi ở cỡ nhỏ nhất vẫn không vừa mới tách ở dấu câu, nối "…".
  const AX = 0.5, DOT = 0.2, TX = AX + 0.45, TW = W - TX - 0.3;
  const TOP = 0.85, AREA_H = 6.45, GAP = 0.42;
  const AMAX = S.announcementMax || 66, AMIN = S.announcementMin || 55;
  // thông báo dài: thu chữ tới AFLOOR để vẫn trọn 1 slide (đọc liền một mạch dễ hơn là nối "…" sang slide sau)
  const AFLOOR = Math.min(AMIN, S.announcementFloor || 40);
  // gộp nhiều thông báo ngắn vào 1 slide: xét ở cỡ này (không theo AMAX, để chữ to hơn không làm tăng số slide)
  const AJOIN = Math.min(AMAX, 60);
  const lead = (pt) => leading(pt, 1.2);
  // tách nhãn: "<nhãn ngắn>: <nội dung>"
  const parse = (t) => {
    const m = /^([^:]{3,34}):\s+(.+)$/.exec(t);
    return m ? { label: m[1] + ":", body: m[2] } : { label: null, body: t };
  };
  // nhãn luôn nằm trọn 1 dòng: thu nhỏ riêng nhãn (tới 40pt) nếu cần
  const labelPt = (label, pt) => { let lp = pt; while (lp > 40 && wrapCount(label, cpl(TW, lp, "bodyBold")) > 1) lp--; return lp; };
  const layout = (t, pt) => {
    const { label, body } = parse(t);
    const lp = label ? labelPt(label, pt) : pt;
    const bod = balance(body, cpl(TW, pt, "body")).split("\n");
    const h = ((label ? 1 : 0) + bod.length) * lead(pt);
    return { label, lp, bod, h };
  };
  // cỡ lớn nhất trong [hi, lo] để cả nhóm thông báo vừa vùng hiển thị
  const fitItems = (items, hi, lo) => {
    for (let pt = hi; pt >= lo; pt--) {
      const h = items.reduce((acc, t) => acc + layout(t, pt).h, 0) + GAP * (items.length - 1);
      if (h <= AREA_H) return pt;
    }
    return null;
  };
  // Lùi rất ít cỡ chữ nếu nhờ vậy bớt được dòng (đỡ ngắt vụn "điểm nhóm / Hòa Xuân"): thông báo ngắn đang ở cỡ tối đa
  // được lùi tới AJOIN, thông báo dài chỉ lùi 2pt.
  const tidy = (items, best) => {
    const rows = (pt) => items.reduce((a, t) => a + layout(t, pt).bod.length, 0);
    let pick = best;
    if (best < AMIN) return best; // đã nhỏ rồi thì không lùi thêm
    for (let pt = best - 1; pt >= (best === AMAX ? AJOIN : best - 2); pt--) if (rows(pt) < rows(pick)) pick = pt;
    return pick;
  };
  const oneLine = (t) => { const b = layout(t, AJOIN); return !b.label && b.bod.length <= 1; };
  const pages = [];
  for (const a of list.map((x) => names(x, it.title))) {
    const last = pages[pages.length - 1];
    if (last && !last.split && last.items.length < 3 && oneLine(a) && last.items.every(oneLine) && fitItems([...last.items, a], AJOIN, AJOIN)) { last.items.push(a); continue; }
    if (fitItems([a], AMAX, AFLOOR)) { pages.push({ items: [a] }); continue; }
    // quá dài cả ở cỡ AFLOOR → tách ở dấu câu (giữ nhãn ở mảnh đầu)
    const { label, body } = parse(a);
    const lh = lead(AMIN);
    // slide đầu có dòng nhãn → ít hơn 1 dòng nội dung; các slide sau dùng trọn vùng hiển thị
    const full = Math.max(1, Math.floor(AREA_H / lh)), first = label ? full - 1 : full;
    const per = reserveEll(cpl(TW, AMIN, "body"));
    const join = (sl) => sl.map((c) => c.text).join(" ");
    const head0 = splitProse([{ text: body }], per, first);
    const rest = head0.slice(1).map(join).join(" ");
    const raw = [join(head0[0]), ...(rest ? splitProse([{ text: rest }], per, full).map(join) : [])];
    const parts = ellipsize(raw);
    parts.forEach((t, i) => pages.push({ items: [i === 0 && label ? `${label} ${t}` : t], split: true }));
  }
  const head = UP(it.title).replace(/\s+[–—-]\s+/, "  ·  ");
  pages.forEach((pg, i) => {
    const s = add("CONTENT");
    const label = head + (pages.length > 1 ? `  (${i + 1}/${pages.length})` : "");
    if (MODE === "co-dien") text(s, label, { x: MX, y: 0.3, w: CW, h: 0.55, fontFace: F.heading, fontSize: 24, color: P.accent, bold: true, align: "center" });
    else header(pres, s, label, { color: P.accent, x: AX - 0.25, w: W - 2 * (AX - 0.25) });
    const pt = tidy(pg.items, fitItems(pg.items, AMAX, pg.split ? AMIN : AFLOOR) || AMIN);
    const blocks = pg.items.map((t) => layout(t, pt));
    const total = blocks.reduce((acc, b) => acc + b.h, 0) + GAP * (blocks.length - 1);
    let y = TOP + Math.max(0, (AREA_H - total) / 2);
    blocks.forEach((b) => {
      // chấm đầu dòng: căn giữa theo dòng đầu tiên của mục
      const firstH = lead(pt);
      s.addShape(pres.shapes.OVAL, { x: AX, y: y + firstH * 0.5 - DOT / 2, w: DOT, h: DOT, fill: { color: P.accent }, line: { type: "none" } });
      const runs = [
        ...(b.label ? [{ text: b.label, options: { bold: true, color: P.accent, fontSize: b.lp, breakLine: true } }] : []),
        ...b.bod.map((l, j) => ({ text: l, options: { breakLine: j < b.bod.length - 1 } })),
      ];
      text(s, runs, { x: TX, y, w: TW, h: b.h + 0.05, margin: 0, fontSize: pt, align: "left", valign: "top", lineSpacing: lead(pt) * 72, shadow: shadow() });
      y += b.h + GAP;
    });
    s.addNotes(notesFor(idx, `thông báo ${i + 1}/${pages.length} — ${pt}pt`));
  });
}

async function closingSlide(pres, add, it, idx, notesFor, logo) {
  const sp = await special(it, { centeredText: true });
  const s = add(sp ? sp.master : CENTERED ? "HEAD" : "TITLE");
  const P0 = { ...P }; // dùng màu/font của ảnh đặc trưng (nếu có) cho slide này
  if (sp?.st.accent) P.accent = sp.st.accent;
  if (sp?.st.ivory) P.ivory = sp.st.ivory;
  const F0 = F.heading; if (sp?.st.headingFont) F.heading = sp.st.headingFont;
  try { closingBody(s, it, logo); } finally { Object.assign(P, P0); F.heading = F0; }
  s.addNotes(notesFor(idx));
}
function closingBody(s, it, logo) {
  const body = it.text; // Chúc phước, Thông công…: chỉ tựa, trừ khi chương trình tự ghi chữ (it.text)
  if (fs.existsSync(logo)) s.addImage({ path: logo, x: W / 2 - 0.55, y: body ? 0.5 : 1.3, w: 1.1, h: 1.1, altText: "Logo Hội Thánh" });
  text(s, UP(it.title), { x: MX, y: body ? 1.7 : 2.6, w: CW, h: 1.3, fontFace: F.heading, fontSize: 66, color: P.accent, bold: true, align: "center", valign: "middle", glow: { size: 10, opacity: 0.3, color: P.accent }, shadow: shadow() });
  if (body) text(s, body, { x: MX + 0.6, y: 3.1, w: CW - 1.2, h: 3.2, fontFace: F.heading, fontSize: 30, italic: true, color: P.ivory, align: "center", valign: "middle", shadow: shadow() });
  text(s, `${cfg.church.denomination} · ${cfg.church.branch}`, { x: MX, y: 6.55, w: CW, h: 0.45, fontFace: F.heading, fontSize: 16, color: P.muted, align: "center", charSpacing: 2 });
}

// Kèm font để mang sang máy khác: output/fonts/ (chỉ font slide thật sự dùng) + CAI-FONT.txt + <tên>.zip gói tất cả.
async function packageFonts(pptxFile, outDir) {
  const JSZip = require("jszip");
  const zipIn = await JSZip.loadAsync(fs.readFileSync(pptxFile));
  const families = new Set();
  for (const name of Object.keys(zipIn.files).filter((n) => /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(n))) {
    const xml = await zipIn.file(name).async("string");
    for (const m of xml.matchAll(/typeface="([^"+][^"]*)"/g)) if (Mz.FILES[m[1]]) families.add(m[1]);
  }
  const fontSrc = path.join(ROOT, "assets/fonts");
  const fontOut = path.join(outDir, "fonts");
  fs.mkdirSync(fontOut, { recursive: true });
  const files = [...families].flatMap((fam) => [...new Set(Object.values(Mz.FILES[fam]))])
    .filter((f) => fs.existsSync(path.join(fontSrc, f)));
  for (const f of files) fs.copyFileSync(path.join(fontSrc, f), path.join(fontOut, f));
  const guide = [
    "CÀI FONT TRƯỚC KHI MỞ FILE TRÌNH CHIẾU",
    "=======================================",
    `File ${path.basename(pptxFile)} dùng các font: ${[...families].join(", ")}.`,
    "Nếu máy chưa có, PowerPoint sẽ thay bằng font khác → vỡ bố cục, có thể lỗi dấu.",
    "",
    "WINDOWS:  mở thư mục fonts → chọn tất cả file .ttf (Ctrl+A) → chuột phải → \"Install for all users\"",
    "          (hoặc \"Cài đặt cho tất cả người dùng\"). Sau đó TẮT HẲN rồi mở lại PowerPoint.",
    "MAC:      mở thư mục fonts → chọn tất cả file .ttf → nhấp đúp → \"Install\" trong Font Book.",
    "          Sau đó thoát hẳn (Cmd+Q) rồi mở lại PowerPoint / Keynote.",
    "",
    "Kiểm tra: mở file, xem slide đầu — tiêu đề phải đúng kiểu chữ như bản xem trước, không phải Arial/Calibri.",
  ].join("\n");
  fs.writeFileSync(path.join(outDir, "CAI-FONT.txt"), guide + "\n");
  const base = path.basename(pptxFile, ".pptx");
  const z = new JSZip();
  z.file(path.basename(pptxFile), fs.readFileSync(pptxFile));
  z.file("CAI-FONT.txt", guide + "\n");
  for (const f of files) z.file(`fonts/${f}`, fs.readFileSync(path.join(fontOut, f)));
  const zipPath = path.join(outDir, `${base}.zip`);
  fs.writeFileSync(zipPath, await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  return { zip: zipPath, files, families: [...families] };
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { balance, titleBreak, wrapCount, cpl, splitProse, tokens };
