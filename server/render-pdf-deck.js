/**
 * Renders structured PDF-summarized JSON deck into a 16:9 .pptx + font-bundled .zip
 * reusing AutoSlides fonts, palette, measure.js, and check-pptx.js.
 */
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const pptxgen = require("pptxgenjs");
const yaml = require("js-yaml");

const ROOT = path.resolve(__dirname, "..");
const SCRIPTS = path.join(ROOT, ".claude/skills/church-slides/scripts");
const Mz = require(path.join(SCRIPTS, "measure"));
const { checkPptx } = require(path.join(SCRIPTS, "check-pptx"));

Mz.init(path.join(ROOT, "assets/fonts"));

const W = 13.333;
const H = 7.5;
const MX = 0.75;
const CW = W - 2 * MX;

function loadDefaultPalette() {
  try {
    const cfg = yaml.load(fs.readFileSync(path.join(ROOT, "config/hoi-thanh.yaml"), "utf8"));
    return {
      accent: cfg.palette?.accent || "E9C46A",
      base: cfg.palette?.base || "14213D",
      text: cfg.palette?.text || "FFFFFF",
      ivory: cfg.palette?.ivory || "F6EFDF",
      muted: cfg.palette?.muted || "D9CBA8",
    };
  } catch {
    return {
      accent: "E9C46A",
      base: "14213D",
      text: "FFFFFF",
      ivory: "F6EFDF",
      muted: "D9CBA8",
    };
  }
}

function wrapLines(text, family, pt, maxW, bold = false) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    let widthIn = 0;
    try {
      widthIn = Mz.width(next, family, pt, { bold });
    } catch {
      widthIn = (next.length * pt * 0.55) / 72;
    }
    if (widthIn > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function fitTextSize(text, family, maxW, maxH, maxPt, minPt, bold = false) {
  for (let pt = maxPt; pt >= minPt; pt -= 2) {
    const lines = wrapLines(text, family, pt, maxW, bold);
    let lh = (pt * 1.28) / 72;
    try {
      lh = Mz.lineHeight(family, pt, 1.15);
    } catch {
      // fallback
    }
    if (lines.length * lh <= maxH) {
      return { pt, lines };
    }
  }
  return { pt: minPt, lines: wrapLines(text, family, minPt, maxW, bold) };
}

function splitBulletsForSlides(slide) {
  const bullets = slide.bullets || [];
  if (bullets.length <= 4) return [slide];
  const pages = [];
  for (let i = 0; i < bullets.length; i += 4) {
    const partIdx = Math.floor(i / 4) + 1;
    const totalParts = Math.ceil(bullets.length / 4);
    pages.push({
      ...slide,
      title: totalParts > 1 ? `${slide.title} (${partIdx}/${totalParts})` : slide.title,
      bullets: bullets.slice(i, i + 4),
    });
  }
  return pages;
}

async function bundleWithFonts(pptxFile, outDir) {
  const zipIn = await JSZip.loadAsync(fs.readFileSync(pptxFile));
  const families = new Set(["Be Vietnam Pro", "Playfair Display"]);
  for (const name of Object.keys(zipIn.files).filter((n) => /^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(n))) {
    const xml = await zipIn.file(name).async("string");
    for (const m of xml.matchAll(/typeface="([^"+][^"]*)"/g)) {
      if (Mz.FILES[m[1]]) families.add(m[1]);
    }
  }
  const fontSrc = path.join(ROOT, "assets/fonts");
  const files = [...families]
    .flatMap((fam) => [...new Set(Object.values(Mz.FILES[fam] || {}))])
    .filter((f) => fs.existsSync(path.join(fontSrc, f)));

  const guide = [
    "CÀI FONT TRƯỚC KHI MỞ FILE TRÌNH CHIẾU",
    "=======================================",
    `File ${path.basename(pptxFile)} dùng các font: ${[...families].join(", ")}.`,
    "Cài các file .ttf trong thư mục fonts/ để hiển thị đúng bố cục và dấu tiếng Việt.",
  ].join("\n");

  const base = path.basename(pptxFile, ".pptx");
  const z = new JSZip();
  z.file(path.basename(pptxFile), fs.readFileSync(pptxFile));
  z.file("CAI-FONT.txt", guide + "\n");
  for (const f of files) {
    z.file(`fonts/${f}`, fs.readFileSync(path.join(fontSrc, f)));
  }
  const zipPath = path.join(outDir, `${base}.zip`);
  fs.writeFileSync(zipPath, await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  return zipPath;
}

async function renderPdfDeckToPptx(deck, outDir, options = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const P = { ...loadDefaultPalette(), ...(options.palette || {}) };
  const design = ["co-dien", "hien-dai", "pha-cach"].includes(options.design) ? options.design : "hien-dai";
  const headingFont = design === "hien-dai" ? "Montserrat" : "Playfair Display";
  const bodyFont = "Be Vietnam Pro";

  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.title = deck.title || "AutoSlides PDF";

  // Slide 1: Cover
  const cover = pres.addSlide();
  cover.background = { color: P.base };
  if (design === "hien-dai") {
    cover.addShape(pres.shapes.RECTANGLE, { x: MX, y: 1.55, w: 1.1, h: 0.08, fill: { color: P.accent }, line: { type: "none" } });
  }
  const titleFit = fitTextSize(deck.title, headingFont, CW, 2.5, 48, 30, true);
  cover.addText(titleFit.lines.join("\n"), {
    x: MX,
    y: 1.85,
    w: CW,
    h: 2.6,
    fontFace: headingFont,
    fontSize: titleFit.pt,
    color: P.accent,
    bold: true,
    align: design === "co-dien" ? "center" : "left",
    valign: "middle",
  });
  if (deck.subtitle) {
    const subFit = fitTextSize(deck.subtitle, bodyFont, CW, 1.4, 24, 16, false);
    cover.addText(subFit.lines.join("\n"), {
      x: MX,
      y: 4.65,
      w: CW,
      h: 1.5,
      fontFace: bodyFont,
      fontSize: subFit.pt,
      color: P.ivory,
      align: design === "co-dien" ? "center" : "left",
      valign: "top",
    });
  }
  cover.addNotes(`${deck.title}\n${deck.subtitle || ""}`);

  // Expand long bullet slides automatically so nothing overflows
  const expandedSlides = [];
  for (const sl of deck.slides || []) {
    if (sl.layout === "bullets") expandedSlides.push(...splitBulletsForSlides(sl));
    else expandedSlides.push(sl);
  }

  let slideCount = 1;
  for (const sl of expandedSlides) {
    slideCount++;
    const s = pres.addSlide();
    s.background = { color: P.base };

    if (sl.layout === "section") {
      if (design === "hien-dai") {
        s.addShape(pres.shapes.RECTANGLE, { x: MX, y: 2.1, w: 0.1, h: 2.6, fill: { color: P.accent }, line: { type: "none" } });
      }
      const x = design === "hien-dai" ? MX + 0.35 : MX;
      const w = design === "hien-dai" ? CW - 0.35 : CW;
      const fit = fitTextSize(sl.title, headingFont, w, 2.4, 46, 28, true);
      s.addText(fit.lines.join("\n"), {
        x,
        y: 2.0,
        w,
        h: 2.4,
        fontFace: headingFont,
        fontSize: fit.pt,
        color: P.accent,
        bold: true,
        align: design === "co-dien" ? "center" : "left",
        valign: "middle",
      });
      if (sl.subtitle) {
        s.addText(sl.subtitle, {
          x,
          y: 4.5,
          w,
          h: 1.1,
          fontFace: bodyFont,
          fontSize: 22,
          color: P.ivory,
          align: design === "co-dien" ? "center" : "left",
          valign: "top",
        });
      }
    } else if (sl.layout === "quote") {
      s.addText(sl.title || "ĐIỂM NHẤN", {
        x: MX,
        y: 0.45,
        w: CW,
        h: 0.5,
        fontFace: headingFont,
        fontSize: 18,
        color: P.accent,
        bold: true,
        align: "center",
      });
      const qFit = fitTextSize(`“${sl.quote}”`, headingFont, CW - 1.2, 4.2, 34, 20, false);
      s.addText(qFit.lines.join("\n"), {
        x: MX + 0.6,
        y: 1.3,
        w: CW - 1.2,
        h: 4.3,
        fontFace: headingFont,
        fontSize: qFit.pt,
        color: P.ivory,
        italic: true,
        align: "center",
        valign: "middle",
      });
      if (sl.source) {
        s.addText(`— ${sl.source}`, {
          x: MX,
          y: 5.9,
          w: CW,
          h: 0.5,
          fontFace: bodyFont,
          fontSize: 18,
          color: P.muted,
          align: "center",
        });
      }
    } else {
      // bullets
      const hFit = fitTextSize(sl.title, headingFont, CW, 1.0, 32, 22, true);
      s.addText(hFit.lines.join("\n"), {
        x: MX,
        y: 0.45,
        w: CW,
        h: 0.95,
        fontFace: headingFont,
        fontSize: hFit.pt,
        color: P.accent,
        bold: true,
        align: design === "co-dien" ? "center" : "left",
        valign: "middle",
      });
      s.addShape(pres.shapes.RECTANGLE, {
        x: MX,
        y: 1.48,
        w: CW,
        h: 0.02,
        fill: { color: P.accent, transparency: 55 },
        line: { type: "none" },
      });

      const bullets = sl.bullets || [];
      let pt = 24;
      for (const tryPt of [26, 24, 22, 20, 18]) {
        const totalLines = bullets.reduce(
          (acc, b) => acc + wrapLines(`• ${b}`, bodyFont, tryPt, CW - 0.3, false).length,
          0
        );
        const estH = totalLines * ((tryPt * 1.35) / 72) + bullets.length * 0.14;
        if (estH <= 5.2 || tryPt === 18) {
          pt = tryPt;
          break;
        }
      }

      const runs = [];
      bullets.forEach((b, idx) => {
        const lines = wrapLines(b, bodyFont, pt, CW - 0.45, false);
        runs.push({
          text: "• ",
          options: { color: P.accent, bold: true },
        });
        runs.push({
          text: lines.join("\n"),
          options: {
            color: P.text,
            breakLine: idx < bullets.length - 1,
          },
        });
      });

      if (runs.length > 0) {
        s.addText(runs, {
          x: MX,
          y: 1.72,
          w: CW,
          h: 5.25,
          fontFace: bodyFont,
          fontSize: pt,
          align: "left",
          valign: "top",
          paraSpaceAfter: 10,
          lineSpacingMultiple: 1.15,
        });
      }
    }

    if (sl.notes) s.addNotes(sl.notes);
  }

  const safeSlug = String(options.fileBase || "autoslides-pdf")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .slice(0, 60);
  const pptxPath = path.join(outDir, `${safeSlug}.pptx`);
  await pres.writeFile({ fileName: pptxPath });
  const check = await checkPptx(pptxPath);
  const zipPath = await bundleWithFonts(pptxPath, outDir);

  return {
    pptxPath,
    zipPath,
    slideCount,
    check,
  };
}

module.exports = { renderPdfDeckToPptx };
