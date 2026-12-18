import PptxGenJS from "pptxgenjs";
import type { LibraryItem, Program } from "../types";
import { buildPreviewSlides, resolvePalette } from "./slideModel";

const W = 13.333;
const H = 7.5;
const MX = 0.6;
const CW = W - 2 * MX;

export async function downloadBrowserPptx(
  program: Program,
  libraryItems: LibraryItem[],
  bgUrls: string[] = [],
  fileName = "AutoSlides.pptx"
): Promise<void> {
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = program.title || "AutoSlides";

  const P = resolvePalette(program);
  const slides = buildPreviewSlides(program, libraryItems, bgUrls);
  const headingFont = program.design === "hien-dai" ? "Montserrat" : "Playfair Display";
  const bodyFont = "Be Vietnam Pro";

  for (const sl of slides) {
    const s = pres.addSlide();
    s.background = { color: P.base };

    if (sl.bgUrl && sl.bgUrl.startsWith("data:image/")) {
      if (sl.splitImage) {
        s.addImage({
          data: sl.bgUrl,
          x: W * 0.45,
          y: 0,
          w: W * 0.55,
          h: H,
          sizing: { type: "cover", w: W * 0.55, h: H },
        });
        s.addShape(pres.ShapeType.rect, {
          x: 0,
          y: 0,
          w: W * 0.62,
          h: H,
          fill: { color: P.base, transparency: 12 },
          line: { type: "none" },
        });
      } else {
        s.addImage({
          data: sl.bgUrl,
          x: 0,
          y: 0,
          w: W,
          h: H,
          sizing: { type: "cover", w: W, h: H },
        });
        if (!sl.openingHasText) {
          s.addShape(pres.ShapeType.rect, {
            x: 0,
            y: 0,
            w: W,
            h: H,
            fill: { color: P.base, transparency: sl.bgSlot === "content" ? 28 : 42 },
            line: { type: "none" },
          });
        }
      }
    }

    if (sl.kind === "opening" && !sl.openingHasText) {
      const isLeft = sl.design === "hien-dai" || sl.design === "pha-cach" || Boolean(sl.bgUrl);
      const x = isLeft ? 0.75 : MX;
      const w = isLeft ? 7.2 : CW;
      const align = isLeft ? "left" : "center";
      if (sl.kicker) {
        s.addText(sl.kicker, {
          x,
          y: 0.7,
          w,
          h: 0.45,
          fontFace: headingFont,
          fontSize: 16,
          color: P.accent,
          bold: true,
          align,
        });
      }
      if (sl.subtitle) {
        s.addText(sl.subtitle, {
          x,
          y: 1.2,
          w,
          h: 0.55,
          fontFace: headingFont,
          fontSize: 24,
          color: P.ivory,
          bold: true,
          align,
        });
      }
      s.addText(sl.title || "", {
        x,
        y: 2.1,
        w,
        h: 2.2,
        fontFace: headingFont,
        fontSize: 54,
        color: P.accent,
        bold: true,
        italic: sl.design === "pha-cach",
        align,
        valign: "middle",
      });
      if (sl.footerRef) {
        s.addText(sl.footerRef, {
          x,
          y: 4.5,
          w,
          h: 0.5,
          fontFace: bodyFont,
          fontSize: 22,
          color: P.ivory,
          italic: true,
          align,
        });
      }
      const meta = [sl.dateText, ...(sl.metaLines || [])].filter(Boolean).join("\n");
      if (meta) {
        s.addText(meta, {
          x,
          y: 5.4,
          w,
          h: 1.6,
          fontFace: bodyFont,
          fontSize: 18,
          color: P.muted,
          align,
          valign: "bottom",
        });
      }
    } else if (sl.kind === "song-title" || sl.kind === "title" || sl.kind === "scripture-title") {
      const isLeft = sl.splitImage || sl.design === "hien-dai";
      const x = isLeft ? 0.75 : MX;
      const w = sl.splitImage ? 5.8 : CW;
      const align = isLeft ? "left" : "center";

      if (sl.design === "hien-dai") {
        s.addShape(pres.ShapeType.rect, {
          x: x - 0.25,
          y: 2.1,
          w: 0.08,
          h: 2.8,
          fill: { color: P.accent },
          line: { type: "none" },
        });
      }

      if (sl.kicker) {
        s.addText(sl.kicker, {
          x,
          y: 1.85,
          w,
          h: 0.55,
          fontFace: sl.design === "pha-cach" ? "Cormorant Garamond" : headingFont,
          fontSize: 22,
          color: P.accent,
          bold: sl.design !== "pha-cach",
          italic: sl.design === "pha-cach",
          align,
        });
      }
      s.addText(sl.title || "", {
        x,
        y: 2.45,
        w,
        h: 2.1,
        fontFace: headingFont,
        fontSize: sl.splitImage ? 48 : 60,
        color: P.ivory,
        bold: true,
        align,
        valign: "middle",
      });
      if (sl.person || sl.subtitle) {
        s.addText(sl.person || sl.subtitle || "", {
          x,
          y: 4.8,
          w,
          h: 0.6,
          fontFace: bodyFont,
          fontSize: 24,
          color: P.muted,
          align,
        });
      }
    } else if (sl.kind === "song-lyrics" || sl.kind === "scripture-verse" || sl.kind === "reading") {
      if (sl.header) {
        s.addText(sl.header, {
          x: MX,
          y: 0.3,
          w: CW,
          h: 0.45,
          fontFace: headingFont,
          fontSize: 18,
          color: P.accent,
          bold: true,
          align: sl.design === "hien-dai" ? "left" : "center",
        });
      }
      const runs = (sl.runs || []).map((r, idx, arr) => {
        const prefix = r.verseNum ? `${r.verseNum} ` : "";
        return {
          text: prefix + r.text,
          options: {
            color: r.accent ? P.response : P.text,
            italic: Boolean(r.italic),
            bold: Boolean(r.bold),
            breakLine: idx < arr.length - 1,
          },
        };
      });
      s.addText(runs, {
        x: MX,
        y: 0.9,
        w: CW,
        h: 6.1,
        fontFace: bodyFont,
        fontSize: sl.kind === "scripture-verse" ? 56 : 52,
        align: "center",
        valign: "middle",
      });
    } else if (sl.kind === "announcements") {
      if (sl.header) {
        s.addText(sl.header, {
          x: MX,
          y: 0.3,
          w: CW,
          h: 0.5,
          fontFace: headingFont,
          fontSize: 22,
          color: P.accent,
          bold: true,
          align: sl.design === "co-dien" ? "center" : "left",
        });
      }
      const runs: Array<{ text: string; options: Record<string, unknown> }> = [];
      (sl.bulletItems || []).forEach((b, idx, arr) => {
        if (b.label) {
          runs.push({
            text: `• ${b.label}`,
            options: { bold: true, color: P.accent, breakLine: true },
          });
          runs.push({
            text: `   ${b.body}`,
            options: { color: P.text, breakLine: idx < arr.length - 1 },
          });
        } else {
          runs.push({
            text: `• ${b.body}`,
            options: { color: P.text, breakLine: idx < arr.length - 1 },
          });
        }
      });
      s.addText(runs, {
        x: MX,
        y: 1.0,
        w: CW,
        h: 5.9,
        fontFace: bodyFont,
        fontSize: 40,
        align: "left",
        valign: "middle",
      });
    } else if (sl.kind === "sermon-title") {
      if (sl.kicker) {
        s.addText(sl.kicker, {
          x: MX,
          y: 1.2,
          w: CW,
          h: 0.5,
          fontFace: headingFont,
          fontSize: 22,
          color: P.accent,
          bold: true,
          align: "center",
        });
      }
      s.addText(sl.title || "", {
        x: MX,
        y: 1.85,
        w: CW,
        h: 1.8,
        fontFace: headingFont,
        fontSize: 54,
        color: P.accent,
        bold: true,
        align: "center",
        valign: "middle",
      });
      if (sl.subtitle) {
        s.addText(sl.subtitle, {
          x: MX,
          y: 3.7,
          w: CW,
          h: 0.5,
          fontFace: headingFont,
          fontSize: 26,
          color: P.ivory,
          italic: true,
          align: "center",
        });
      }
      if (sl.runs?.length) {
        s.addText(sl.runs.map((r) => r.text).join(" "), {
          x: MX + 0.8,
          y: 4.35,
          w: CW - 1.6,
          h: 1.4,
          fontFace: bodyFont,
          fontSize: 22,
          color: P.text,
          italic: true,
          align: "center",
          valign: "middle",
        });
      }
      if (sl.person) {
        s.addText(sl.person, {
          x: MX,
          y: 6.3,
          w: CW,
          h: 0.5,
          fontFace: bodyFont,
          fontSize: 22,
          color: P.muted,
          align: "center",
        });
      }
    } else if (sl.kind === "sermon-point") {
      if (sl.header) {
        s.addText(sl.header, {
          x: MX,
          y: 0.35,
          w: CW,
          h: 0.45,
          fontFace: bodyFont,
          fontSize: 16,
          color: P.muted,
          align: "center",
        });
      }
      if (sl.kicker) {
        s.addText(sl.kicker, {
          x: MX,
          y: 1.2,
          w: CW,
          h: 0.9,
          fontFace: headingFont,
          fontSize: 48,
          color: P.accent,
          bold: true,
          align: "center",
        });
      }
      s.addText(sl.title || "", {
        x: MX,
        y: 2.2,
        w: CW,
        h: 3.4,
        fontFace: bodyFont,
        fontSize: 46,
        color: P.text,
        bold: true,
        align: "center",
        valign: "middle",
      });
      if (sl.footerRef) {
        s.addText(sl.footerRef, {
          x: MX,
          y: 5.8,
          w: CW,
          h: 0.6,
          fontFace: headingFont,
          fontSize: 26,
          color: P.accent,
          italic: true,
          align: "center",
        });
      }
    } else if (sl.kind === "closing") {
      s.addText(sl.title || "", {
        x: MX,
        y: 1.8,
        w: CW,
        h: 1.3,
        fontFace: headingFont,
        fontSize: 60,
        color: P.accent,
        bold: true,
        align: "center",
      });
      if (sl.subtitle) {
        s.addText(sl.subtitle, {
          x: MX + 0.6,
          y: 3.2,
          w: CW - 1.2,
          h: 2.8,
          fontFace: headingFont,
          fontSize: 28,
          color: P.ivory,
          italic: true,
          align: "center",
          valign: "middle",
        });
      }
      if (sl.kicker) {
        s.addText(sl.kicker, {
          x: MX,
          y: 6.4,
          w: CW,
          h: 0.45,
          fontFace: headingFont,
          fontSize: 16,
          color: P.muted,
          align: "center",
        });
      }
    } else if (sl.kind === "missing") {
      s.addText(sl.title || "CHỖ THIẾU", {
        x: MX,
        y: 2.4,
        w: CW,
        h: 2.4,
        fontFace: bodyFont,
        fontSize: 40,
        color: "FF6B6B",
        bold: true,
        align: "center",
        valign: "middle",
      });
    }

    s.addNotes(sl.notes);
  }

  await pres.writeFile({ fileName });
}
