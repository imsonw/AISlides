import { DEFAULT_CHURCH, DEFAULT_PALETTE } from "../data/defaults";
import type { LibraryItem, PdfDeck, Program, ProgramItem, SlideDesign } from "../types";
import { inferPerformerRole } from "./parser";

export type SlideLayoutKind =
  | "opening"
  | "title"
  | "song-title"
  | "song-lyrics"
  | "scripture-title"
  | "scripture-verse"
  | "reading"
  | "sermon-title"
  | "sermon-point"
  | "announcements"
  | "closing"
  | "missing"
  | "pdf-bullets"
  | "pdf-quote";

export interface SlideRun {
  text: string;
  accent?: boolean;
  italic?: boolean;
  bold?: boolean;
  muted?: boolean;
  verseNum?: number;
}

export interface PreviewSlide {
  index: number;
  kind: SlideLayoutKind;
  design: SlideDesign;
  bgSlot: "opening" | "title" | "content";
  bgUrl?: string;
  openingHasText?: boolean;
  splitImage?: boolean;
  kicker?: string;
  header?: string;
  title?: string;
  subtitle?: string;
  person?: string;
  dateText?: string;
  metaLines?: string[];
  runs?: SlideRun[];
  bulletItems?: Array<{ label?: string; body: string }>;
  footerRef?: string;
  notes: string;
  isMissing?: boolean;
}

function formatDateVi(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `Chúa nhật, ${m[3]}/${m[2]}/${m[1]}` : iso || "";
}

function shouldShowPerson(it: ProgramItem): boolean {
  if (typeof it.showPerson === "boolean") return it.showPerson;
  if (it.kind === "song" && it.performer) return true;
  if (it.kind === "sermon" && it.person) return true;
  return false;
}

function songPerformerText(it: ProgramItem): string | undefined {
  if (!it.performer) return undefined;
  const role = it.performerRole || inferPerformerRole(it.label, it.performer);
  if (role && !it.performer.toLowerCase().startsWith(role.toLowerCase())) {
    return `${role}: ${it.performer}`;
  }
  return it.performer;
}

function splitLyricsIntoChunks(lines: string[]): string[][] {
  const groups: string[][] = [[]];
  for (const l of lines) {
    if (!l.trim()) {
      if (groups[groups.length - 1].length > 0) groups.push([]);
      continue;
    }
    const cur = groups[groups.length - 1];
    if (cur.length >= 4) {
      groups.push([l]);
    } else {
      cur.push(l);
    }
  }
  return groups.filter((g) => g.length > 0);
}

export function buildPreviewSlides(
  program: Program,
  libraryItems: LibraryItem[],
  bgUrls: string[] = [],
  church = DEFAULT_CHURCH
): PreviewSlide[] {
  const design: SlideDesign = program.design || "co-dien";
  const slides: PreviewSlide[] = [];
  const mainBg = bgUrls[0];
  const songBg = (songIdx: number) => (bgUrls.length ? bgUrls[songIdx % bgUrls.length] : undefined);

  const pushSlide = (s: Omit<PreviewSlide, "index" | "design">) => {
    slides.push({ ...s, index: slides.length + 1, design });
  };

  // 1. Opening slide
  const people: string[] = [];
  if (program.speaker) people.push(`${program.speakerLabel || "Giảng lời Chúa"}: ${program.speaker}`);
  if (program.host) people.push(`Hướng dẫn: ${program.host}`);

  pushSlide({
    kind: "opening",
    bgSlot: "opening",
    bgUrl: mainBg,
    openingHasText: Boolean(program.openingHasText && mainBg),
    kicker: `${church.denomination} · ${church.branch}`,
    subtitle: program.title || (program.type === "truyen-giang" ? "CHƯƠNG TRÌNH THÁNH NHẠC VÀ CHIA SẺ NIỀM TIN" : "LỄ THỜ PHƯỢNG CHÚA"),
    title: (program.theme || program.title || "CHƯƠNG TRÌNH").toLocaleUpperCase("vi"),
    footerRef: program.keyVerseRef,
    dateText: formatDateVi(program.date),
    metaLines: people,
    notes: `${program.title} — ${formatDateVi(program.date)}`,
  });

  let songCounter = 0;

  for (const it of program.items || []) {
    const numPrefix = it.n ? `Mục ${it.n}` : undefined;
    const notesBase = `${it.n ? it.n + ". " : ""}${it.title}${it.person ? ` — ${it.person}` : ""}`;

    if (it.kind === "item") {
      pushSlide({
        kind: "title",
        bgSlot: "title",
        bgUrl: mainBg,
        kicker: numPrefix,
        title: it.title.toLocaleUpperCase("vi"),
        person: shouldShowPerson(it) ? it.person : undefined,
        notes: notesBase,
      });
      continue;
    }

    if (it.kind === "song") {
      const sBg = songBg(songCounter++) || mainBg;
      const numMatch = it.number || (/Thánh ca\s+(\d+)/i.exec(it.label || "")?.[1] ?? undefined);
      const kicker = numMatch ? `THÁNH CA ${parseInt(numMatch, 10)}` : it.label?.toUpperCase() || "THÁNH CA";
      pushSlide({
        kind: "song-title",
        bgSlot: "title",
        bgUrl: sBg,
        splitImage: Boolean(sBg),
        kicker,
        title: it.title.toLocaleUpperCase("vi"),
        person: songPerformerText(it),
        notes: `${notesBase} (${it.label || ""})`,
      });

      if (it.titleOnly) continue;

      if (!it.lyrics || !Object.keys(it.lyrics.sections || {}).length) {
        pushSlide({
          kind: "missing",
          bgSlot: "content",
          bgUrl: sBg,
          header: it.title.toLocaleUpperCase("vi"),
          title: `THIẾU LỜI BÀI HÁT: ${it.title}`,
          isMissing: true,
          notes: `${notesBase} — THIẾU LỜI`,
        });
        continue;
      }

      const verseCount = Object.keys(it.lyrics.sections).filter((k) => /^C\d+/.test(k)).length;
      const showNums = verseCount >= 2;
      for (const secKey of it.lyrics.order) {
        const rawLines = it.lyrics.sections[secKey] || [];
        const chunks = splitLyricsIntoChunks(rawLines);
        const isChorus = secKey === "ĐK";
        chunks.forEach((chunk, ci) => {
          const runs: SlideRun[] = chunk.map((line, li) => {
            if (showNums && ci === 0 && li === 0) {
              if (isChorus) return { text: `ĐK: ${line}`, accent: true, italic: true };
              const m = /^C(\d+)/.exec(secKey);
              if (m) return { text: `${m[1]}. ${line}` };
            }
            return { text: line, italic: isChorus };
          });
          pushSlide({
            kind: "song-lyrics",
            bgSlot: "content",
            bgUrl: sBg,
            header: `${it.title.toLocaleUpperCase("vi")}${isChorus ? " · Điệp khúc" : ""}`,
            runs,
            notes: `${it.title} [${secKey}]`,
          });
        });
      }
      continue;
    }

    if (it.kind === "scripture") {
      pushSlide({
        kind: "scripture-title",
        bgSlot: "title",
        bgUrl: mainBg,
        kicker: "KINH THÁNH",
        title: (it.ref || it.title).toLocaleUpperCase("vi"),
        subtitle: it.title,
        notes: `${notesBase} (${it.ref || ""} - ${it.version || ""})`,
      });
      if (it.titleOnly) continue;

      if (!it.verses?.length) {
        pushSlide({
          kind: "missing",
          bgSlot: "content",
          bgUrl: mainBg,
          header: (it.ref || it.title).toLocaleUpperCase("vi"),
          title: `THIẾU KINH THÁNH: ${it.ref || it.title}`,
          isMissing: true,
          notes: `${notesBase} — THIẾU NỘI DUNG`,
        });
        continue;
      }

      for (const v of it.verses) {
        pushSlide({
          kind: "scripture-verse",
          bgSlot: "content",
          bgUrl: mainBg,
          header: (it.ref || it.title).toLocaleUpperCase("vi"),
          runs: [{ text: v.text, verseNum: v.n }],
          notes: `${it.ref} câu ${v.n} (${it.version || "1925"})`,
        });
      }

      if (it.keyVerse?.text) {
        pushSlide({
          kind: "scripture-verse",
          bgSlot: "content",
          bgUrl: mainBg,
          header: `CÂU GỐC · ${(it.keyVerse.ref || "").toUpperCase()}`,
          runs: [{ text: `“${it.keyVerse.text}”`, accent: true }],
          notes: `Câu gốc: ${it.keyVerse.ref}`,
        });
      }
      continue;
    }

    if (it.kind === "reading") {
      pushSlide({
        kind: "title",
        bgSlot: "title",
        bgUrl: mainBg,
        kicker: it.subtitle ? it.title.toUpperCase() : numPrefix,
        title: (it.subtitle || it.title).toLocaleUpperCase("vi"),
        notes: notesBase,
      });
      if (it.titleOnly) continue;

      const lib = it.content ? libraryItems.find((l) => l.id === it.content) : undefined;
      const lines = it.lines?.length ? it.lines : lib && !lib.isMissing ? lib.body.split(/\r?\n/) : [];
      if (!lines.length) {
        pushSlide({
          kind: "missing",
          bgSlot: "content",
          bgUrl: mainBg,
          header: it.title.toLocaleUpperCase("vi"),
          title: `THIẾU NỘI DUNG: ${it.title}`,
          isMissing: true,
          notes: `${notesBase} — THIẾU NỘI DUNG`,
        });
        continue;
      }

      const blocks: string[][] = [[]];
      for (const l of lines) {
        if (!l.trim()) {
          if (blocks[blocks.length - 1].length) blocks.push([]);
        } else {
          blocks[blocks.length - 1].push(l.trim());
        }
      }
      for (const blk of blocks.filter((b) => b.length)) {
        const runs: SlideRun[] = blk.map((line) => ({
          text: line,
          accent: /^HT:/i.test(line),
          bold: /^HT:/i.test(line),
        }));
        pushSlide({
          kind: "reading",
          bgSlot: "content",
          bgUrl: mainBg,
          header: `${it.subtitle ? it.subtitle + " · " : ""}${it.title}`.toLocaleUpperCase("vi"),
          runs,
          notes: `${it.title}`,
        });
      }
      continue;
    }

    if (it.kind === "announcements") {
      pushSlide({
        kind: "title",
        bgSlot: "title",
        bgUrl: mainBg,
        kicker: numPrefix,
        title: it.title.toLocaleUpperCase("vi"),
        notes: notesBase,
      });
      const list = it.announcements || [];
      if (!list.length) {
        pushSlide({
          kind: "missing",
          bgSlot: "content",
          bgUrl: mainBg,
          header: it.title.toLocaleUpperCase("vi"),
          title: "THIẾU NỘI DUNG THÔNG BÁO",
          isMissing: true,
          notes: "Thông báo — THIẾU",
        });
        continue;
      }
      for (let i = 0; i < list.length; i += 2) {
        const chunk = list.slice(i, i + 2).map((a) => {
          const m = /^([^:]{3,34}):\s+(.+)$/.exec(a);
          return m ? { label: m[1] + ":", body: m[2] } : { body: a };
        });
        pushSlide({
          kind: "announcements",
          bgSlot: "content",
          bgUrl: mainBg,
          header: it.title.toLocaleUpperCase("vi"),
          bulletItems: chunk,
          notes: `Thông báo (${i + 1}-${Math.min(list.length, i + 2)}/${list.length})`,
        });
      }
      continue;
    }

    if (it.kind === "sermon") {
      pushSlide({
        kind: "sermon-title",
        bgSlot: "title",
        bgUrl: mainBg,
        kicker: (it.kicker || "GIẢNG LỜI CHÚA").toUpperCase(),
        title: it.title.toLocaleUpperCase("vi"),
        subtitle: it.ref,
        runs: it.keyVerseText ? [{ text: `“${it.keyVerseText}”`, italic: true }] : undefined,
        footerRef: it.keyVerseRef,
        person: it.person,
        notes: notesBase,
      });
      for (const pt of it.points || []) {
        pushSlide({
          kind: "sermon-point",
          bgSlot: "content",
          bgUrl: mainBg,
          header: it.title.toLocaleUpperCase("vi"),
          kicker: pt.marker,
          title: pt.text,
          footerRef: pt.ref,
          notes: `${it.title} — ${pt.marker || ""} ${pt.text}`,
        });
      }
      continue;
    }

    if (it.kind === "closing") {
      const lib = it.content ? libraryItems.find((l) => l.id === it.content) : undefined;
      const body = it.text || (lib && !lib.isMissing ? lib.body : "");
      pushSlide({
        kind: "closing",
        bgSlot: "title",
        bgUrl: mainBg,
        title: it.title.toLocaleUpperCase("vi"),
        subtitle: body,
        kicker: `${church.denomination} · ${church.branch}`,
        notes: notesBase,
      });
    }
  }

  return slides;
}

export function resolvePalette(program: Program) {
  return {
    ...DEFAULT_PALETTE,
    ...(program.palette || {}),
  };
}

export function pdfDeckToPreviewSlides(deck: PdfDeck, design: SlideDesign = "hien-dai"): PreviewSlide[] {
  const slides: PreviewSlide[] = [
    {
      index: 1,
      design,
      kind: "opening",
      bgSlot: "opening",
      kicker: "TÓM TẮT TÀI LIỆU PDF",
      title: deck.title,
      subtitle: deck.subtitle,
      notes: `${deck.title}\n${deck.subtitle || ""}`,
    },
  ];

  for (const sl of deck.slides || []) {
    if (sl.layout === "section") {
      slides.push({
        index: slides.length + 1,
        design,
        kind: "title",
        bgSlot: "title",
        kicker: "PHẦN",
        title: sl.title,
        subtitle: sl.subtitle,
        notes: sl.notes || sl.title,
      });
    } else if (sl.layout === "quote") {
      slides.push({
        index: slides.length + 1,
        design,
        kind: "pdf-quote",
        bgSlot: "content",
        header: sl.title || "ĐIỂM NHẤN",
        title: sl.quote || sl.title,
        footerRef: sl.source,
        notes: sl.notes || sl.quote || "",
      });
    } else {
      const bullets = sl.bullets || [];
      const pages = Math.max(1, Math.ceil(bullets.length / 4));
      for (let i = 0; i < pages; i++) {
        const chunk = bullets.slice(i * 4, (i + 1) * 4);
        slides.push({
          index: slides.length + 1,
          design,
          kind: "pdf-bullets",
          bgSlot: "content",
          title: pages > 1 ? `${sl.title} (${i + 1}/${pages})` : sl.title,
          bulletItems: chunk.map((b) => ({ body: b })),
          notes: sl.notes || sl.title,
        });
      }
    }
  }
  return slides;
}
