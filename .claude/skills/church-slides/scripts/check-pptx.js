#!/usr/bin/env node
// Kiểm tra bố cục .pptx bằng máy (thay cho việc xem tay từng slide):
//   LỖI  : chữ hoặc hình nằm ngoài mép slide → bị cắt khi chiếu
//   CẢNH BÁO: chữ dài hơn khung chứa nó quá nhiều (vẫn trong slide nhưng có thể đè lên chữ khác)
// Chiều cao chữ được ƯỚC LƯỢNG bằng bề rộng chữ thật đo từ file font (cùng cách build.js ngắt dòng),
// nên bắt được ca "khung vừa slide nhưng chữ bên trong tràn ra ngoài" — thứ mà so sánh vị trí khung không thấy.
//
//   node check-pptx.js <file.pptx>        in kết quả, mã thoát 1 nếu có LỖI
//   require("./check-pptx").checkPptx(file) → { errors: [...], warnings: [...] }
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const Mz = require("./measure");
const { findRoot } = require("./headings");

const EMU = 914400;
const TOL = 0.04;        // dung sai (inch) cho sai số ước lượng
const WARN_OVER = 0.25;  // chữ vượt khung quá mức này (inch) mới cảnh báo

const attr = (s, name) => { const m = new RegExp(`\\b${name}="([^"]*)"`).exec(s); return m ? m[1] : null; };
const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

// opentype.js báo lỗi với vài tổ hợp font nghiêng + chữ có dấu (vd Playfair Display nghiêng): thử lại bằng kiểu chữ thường
// rồi font mặc định — bộ kiểm tra chỉ cần ước lượng, không được dừng giữa chừng.
function safeWidth(text, family, pt, style) {
  for (const [fam, st] of [[family, style], [family, {}], ["Be Vietnam Pro", {}]]) {
    try { return Mz.width(text, fam, pt, st); } catch { /* thử cách tiếp theo */ }
  }
  return text.length * pt * 0.55 / 72;
}
function safeLineHeight(family, pt, spacing) {
  try { return Mz.lineHeight(family, pt, spacing); } catch { return pt * 1.3 * spacing / 72; }
}

// các đoạn chữ của 1 khung: [{ runs: [{text, family, pt, bold, italic, spc}], lnSpc, spcAft }]
function paragraphs(txBody) {
  const out = [];
  for (const pm of txBody.matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)) {
    const p = pm[1];
    const pPr = (/<a:pPr[^>]*?(?:\/>|>[\s\S]*?<\/a:pPr>)/.exec(p) || [""])[0];
    const lnSpc = (/<a:lnSpc>\s*<a:spcPct val="(\d+)"/.exec(pPr) || [])[1];
    const lnPts = (/<a:lnSpc>\s*<a:spcPts val="(\d+)"/.exec(pPr) || [])[1]; // giãn dòng cố định theo điểm
    const spcAft = (/<a:spcAft>\s*<a:spcPts val="(\d+)"/.exec(pPr) || [])[1];
    const defPt = (/<a:endParaRPr[^>]*\bsz="(\d+)"/.exec(p) || [])[1];
    const runs = [];
    for (const rm of p.matchAll(/<a:r>([\s\S]*?)<\/a:r>|<a:br\s*\/?>(?:[\s\S]*?<\/a:br>)?/g)) {
      if (!rm[1]) { runs.push({ br: true }); continue; }
      const rPr = (/<a:rPr[^>]*>/.exec(rm[1]) || [""])[0];
      const t = (/<a:t>([\s\S]*?)<\/a:t>/.exec(rm[1]) || [, ""])[1];
      runs.push({
        text: decode(t),
        family: (/<a:latin typeface="([^"]*)"/.exec(rm[1]) || [])[1] || "Be Vietnam Pro",
        pt: (attr(rPr, "sz") ? +attr(rPr, "sz") / 100 : defPt ? +defPt / 100 : 18),
        bold: attr(rPr, "b") === "1", italic: attr(rPr, "i") === "1",
        spc: attr(rPr, "spc") ? +attr(rPr, "spc") / 100 : 0,
      });
    }
    out.push({ runs, lnSpc: lnSpc ? +lnSpc / 100000 : 1, lnPts: lnPts ? +lnPts / 100 : 0, spcAft: spcAft ? +spcAft / 100 : 0 });
  }
  return out;
}

// chiều cao ước lượng (inch) của khối chữ trong chiều rộng availW
function textHeight(paras, availW) {
  let h = 0;
  for (const p of paras) {
    let lineW = 0, lineH = 0, lines = 0;
    const flush = () => { h += lineH; lines++; lineW = 0; lineH = 0; };
    const lh = (r) => (p.lnPts ? p.lnPts / 72 : safeLineHeight(r.family, r.pt, p.lnSpc));
    for (const r of p.runs) {
      if (r.br) { if (!lineH) lineH = lh({ family: "Be Vietnam Pro", pt: 18 }); flush(); continue; }
      for (const token of r.text.split(/(\s+)/)) {
        if (!token) continue;
        const w = safeWidth(token, r.family, r.pt, { bold: r.bold, italic: r.italic }) + (r.spc ? token.length * r.spc / 72 : 0);
        if (lineW + w > availW && lineW > 0 && token.trim()) flush();
        lineW += w; lineH = Math.max(lineH, lh(r));
      }
    }
    if (lineH || !lines) flush();
    h += p.spcAft / 72;
  }
  return h;
}

const MAX_SHADOW = 0.5 * EMU; // bóng thật chỉ vài point

async function checkPptx(file, opts = {}) {
  Mz.init(opts.fontDir || path.join(findRoot(__dirname), "assets/fonts"));
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  const pres = await zip.file("ppt/presentation.xml").async("string");
  const sz = /<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(pres);
  const SW = +sz[1] / EMU, SH = +sz[2] / EMU;
  const errors = [], warnings = [];
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => +/(\d+)\.xml/.exec(a)[1] - +/(\d+)\.xml/.exec(b)[1]);

  for (const name of names) {
    const no = +/(\d+)\.xml/.exec(name)[1];
    const xml = await zip.file(name).async("string");
    for (const m of xml.matchAll(/<p:(sp|pic)>([\s\S]*?)<\/p:\1>/g)) {
      const kind = m[1], body = m[2];
      const off = /<a:off x="(-?\d+)" y="(-?\d+)"\/>/.exec(body), ext = /<a:ext cx="(\d+)" cy="(\d+)"\/>/.exec(body);
      if (!off || !ext) continue;
      const x = +off[1] / EMU, y = +off[2] / EMU, w = +ext[1] / EMU, h = +ext[2] / EMU;
      const label = (/<p:cNvPr[^>]*name="([^"]*)"/.exec(body) || [, kind])[1];
      // hình/khối nằm ngoài slide
      if (x < -TOL || y < -TOL || x + w > SW + TOL || y + h > SH + TOL) {
        errors.push({ slide: no, msg: `${kind === "pic" ? "hình" : "khung"} "${label}" nằm ngoài slide (x ${x.toFixed(2)}–${(x + w).toFixed(2)}, y ${y.toFixed(2)}–${(y + h).toFixed(2)} so với ${SW.toFixed(2)}×${SH.toFixed(2)} in)` });
      }
      // bóng đổ văng xa (hoặc số hỏng như "2.6e+21") → chữ thành hai dòng chồng nhau, PowerPoint có thể báo file hỏng
      for (const s of body.matchAll(/<a:(?:outer|inner)Shdw[^>]*>/g)) {
        const bad = ["dist", "blurRad"].some((k) => { const v = attr(s[0], k); return v != null && (!/^\d+$/.test(v) || +v > MAX_SHADOW); });
        if (bad) { errors.push({ slide: no, msg: `bóng đổ của "${label}" sai (lệch hoặc nhòe quá xa)` }); break; }
      }
      const tx = /<p:txBody>([\s\S]*?)<\/p:txBody>/.exec(body);
      if (!tx) continue;
      const paras = paragraphs(tx[1]);
      const text = paras.map((p) => p.runs.map((r) => r.text || "").join("")).join(" ").trim();
      if (!text) continue;
      const bodyPr = (/<a:bodyPr[^>]*>/.exec(tx[1]) || [""])[0];
      const l = +(attr(bodyPr, "lIns") ?? 91440) / EMU, r2 = +(attr(bodyPr, "rIns") ?? 91440) / EMU;
      const t = +(attr(bodyPr, "tIns") ?? 45720) / EMU, b = +(attr(bodyPr, "bIns") ?? 45720) / EMU;
      const anchor = attr(bodyPr, "anchor") || "t";
      const th = textHeight(paras, Math.max(0.2, w - l - r2));
      const top = anchor === "ctr" ? y + (h - th) / 2 : anchor === "b" ? y + h - b - th : y + t;
      const bottom = top + th;
      const short = `"${text.slice(0, 40)}${text.length > 40 ? "…" : ""}"`;
      if (top < -TOL || bottom > SH + TOL) {
        errors.push({ slide: no, msg: `chữ ${short} tràn ra ngoài mép slide (chữ cao ~${th.toFixed(2)} in, kéo từ y ${top.toFixed(2)} đến ${bottom.toFixed(2)} so với ${SH.toFixed(2)} in)` });
      } else if (bottom > y + h + WARN_OVER || top < y - WARN_OVER) {
        warnings.push({ slide: no, msg: `chữ ${short} dài hơn khung ~${Math.max(bottom - (y + h), y - top).toFixed(2)} in (khung cao ${h.toFixed(2)} in, chữ ~${th.toFixed(2)} in)` });
      }
    }
  }
  return { errors, warnings, slides: names.length };
}

module.exports = { checkPptx };

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error("Dùng: node check-pptx.js <file.pptx>"); process.exit(2); }
  checkPptx(path.resolve(file)).then(({ errors, warnings, slides }) => {
    const show = (icon, arr) => arr.forEach((e) => console.log(`${icon} slide ${e.slide}: ${e.msg}`));
    show("❌", errors); show("⚠️ ", warnings);
    console.log(`KIỂM TRA BỐ CỤC ${path.basename(file)}: ${slides} slide — ${errors.length} lỗi, ${warnings.length} cảnh báo`);
    process.exit(errors.length ? 1 : 0);
  }).catch((e) => { console.error("Không đọc được file:", e.message); process.exit(2); });
}
