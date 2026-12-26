import { DEFAULT_CHURCH, DEFAULT_PALETTE, DEFAULT_TITLE, openingBase, openingStyleOf } from "../data/defaults";
import type { OpeningStyle, PdfDeck, Program, ProgramItem, SlideDesign } from "../types";
import { VI } from "../i18n/vi";
import { doiDapNumber, inferPerformerRole } from "./parser";
import { packRows } from "./readingPack";

export type SlideLayoutKind =
  | "opening"
  | "theme"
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
  /** slide mở đầu của phong cách "Sáng tạo" */
  openingStyle?: OpeningStyle;
  /** kiểu mở đầu mà slide này theo tông (màu giấy, màu chữ, font tựa) */
  followStyle?: OpeningStyle;
  /** lời câu gốc trên slide mở đầu */
  quote?: string;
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
  /** Vị trí Mục trong program.items; -1 là slide mở đầu. */
  itemIdx?: number;
}

function formatDateVi(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso || "";
  const day = ["Chúa nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"][new Date(`${iso}T00:00:00Z`).getUTCDay()];
  return `${day}, ${m[3]}/${m[2]}/${m[1]}`;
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
  bgUrls: string[] = [],
  church = DEFAULT_CHURCH
): PreviewSlide[] {
  // phong cách cũ "pha-cach" (đã bỏ) → co-dien, như build.js
  // "sang-tao": slide mở đầu theo kiểu; các slide khác theo bố cục nền của kiểu đó, cùng màu và font với slide mở đầu
  const openingStyle = openingStyleOf(program);
  const design: SlideDesign = openingStyle ? openingBase(openingStyle) : program.design === "hien-dai" ? "hien-dai" : "co-dien";
  const slides: PreviewSlide[] = [];
  const mainBg = bgUrls[0];
  // Ảnh chính đã có chữ sẵn → chỉ dùng cho slide mở đầu; các slide khác luân phiên nền phụ
  // (không có nền phụ thì dùng màu nền dự phòng). Như build.js.
  const textInMain = Boolean(program.openingHasText && mainBg);
  const pool = textInMain ? bgUrls.slice(1) : bgUrls;
  const songBg = (songIdx: number) => (pool.length ? pool[songIdx % pool.length] : undefined);
  let itemNo = 0;
  let itemBg: string | undefined = mainBg;

  let curItemIdx = -1;
  const pushSlide = (s: Omit<PreviewSlide, "index" | "design" | "itemIdx" | "followStyle">) => {
    slides.push({ ...s, index: slides.length + 1, design, itemIdx: curItemIdx, followStyle: (!textInMain && openingStyle) || undefined });
  };

  // 1. Opening slide
  const people: string[] = [];
  if (program.speaker) people.push(`${program.speakerLabel || "Giảng lời Chúa"}: ${program.speaker}`);
  if (program.host) people.push(`Hướng dẫn: ${program.host}`);

  const opening = {
    kind: "opening" as const,
    bgSlot: "opening" as const,
    bgUrl: mainBg,
    openingHasText: textInMain,
    openingStyle: openingStyle || undefined,
    quote: program.items.find((i) => i.keyVerse?.text && i.keyVerse.ref === program.keyVerseRef)?.keyVerse?.text,
    kicker: `${church.denomination} · ${church.branch}`,
    subtitle: program.title || DEFAULT_TITLE[program.type === "truyen-giang" ? "truyen-giang" : "tho-phuong"],
    title: (program.theme || program.title || "CHƯƠNG TRÌNH").toLocaleUpperCase("vi"),
    footerRef: program.keyVerseRef,
    dateText: formatDateVi(program.date),
    metaLines: people,
    notes: `${program.title} — ${formatDateVi(program.date)}`,
  };
  pushSlide(opening);
  // slide chủ đề + câu gốc ngay sau slide mở đầu, ở mọi phong cách (như build.js)
  if (program.theme || program.keyVerseRef)
    pushSlide({ ...opening, kind: "theme", bgUrl: textInMain ? pool[0] : mainBg, openingHasText: false, title: (program.theme || "").toLocaleUpperCase("vi"), notes: VI.ws.themeSlideNote });

  let songCounter = 0;

  for (const [itIdx, it] of (program.items || []).entries()) {
    curItemIdx = itIdx;
    itemBg = textInMain ? (pool.length ? pool[itemNo++ % pool.length] : undefined) : mainBg;
    const numPrefix = it.n ? `Mục ${it.n}` : undefined;
    const notesBase = `${it.n ? it.n + ". " : ""}${it.title}${it.person ? ` — ${it.person}` : ""}`;

    if (it.kind === "item") {
      pushSlide({
        kind: "title",
        bgSlot: "title",
        bgUrl: itemBg,
        kicker: numPrefix,
        title: it.title.toLocaleUpperCase("vi"),
        person: shouldShowPerson(it) ? it.person : undefined,
        notes: notesBase,
      });
      continue;
    }

    if (it.kind === "song") {
      const sBg = songBg(songCounter++) || itemBg;
      const numMatch = it.number || (/Thánh ca\s+(\d+)/i.exec(it.label || "")?.[1] ?? undefined);
      const kicker = numMatch ? `THÁNH CA ${parseInt(numMatch, 10)}` : it.label?.toUpperCase() || "THÁNH CA";
      pushSlide({
        kind: "song-title",
        bgSlot: "title",
        bgUrl: sBg,
        // nền slide tựa thánh ca cùng một kiểu với mọi slide tựa khác (xem SlideCanvas)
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
        bgUrl: itemBg,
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
          bgUrl: itemBg,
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
          bgUrl: itemBg,
          header: (it.ref || it.title).toLocaleUpperCase("vi"),
          runs: [{ text: v.text, verseNum: v.n }],
          notes: `${it.ref} câu ${v.n} (${it.version || "1925"})`,
        });
      }

      if (it.keyVerse?.text) {
        pushSlide({
          kind: "scripture-verse",
          bgSlot: "content",
          bgUrl: itemBg,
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
        bgUrl: itemBg,
        kicker: it.subtitle ? it.title.toUpperCase() : numPrefix,
        title: (it.subtitle || it.title).toLocaleUpperCase("vi"),
        notes: notesBase,
      });
      if (it.titleOnly) continue;

      const lines = it.lines || [];
      // chỉ Kinh Thánh Đối Đáp có lời (CSDL / dán tay); mục đọc khác (Tín điều…) chỉ có slide tựa
      if (!lines.length && !doiDapNumber(it)) continue;
      if (!lines.length) {
        pushSlide({
          kind: "missing",
          bgSlot: "content",
          bgUrl: itemBg,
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
      // chia giống bản dựng: dồn 4–5 dòng mỗi slide, tách ở dấu câu (utils/readingPack.ts ↔ lõi reading-pack.js)
      for (const blk of blocks.filter((b) => b.length)) {
        const isRef = (l: string) => /^[—–-]\s/.test(l);
        const rows = blk.filter((l) => !isRef(l)).map((l) => {
          const m = /^(HD|HT):\s*(.*)$/i.exec(l);
          return m ? { role: m[1].toUpperCase(), text: m[2] } : { role: "", text: l };
        });
        const refs = blk.filter(isRef);
        const groups = rows.length ? packRows(rows, refs.length > 0) : [];
        groups.forEach((g, gi) => {
          const runs: SlideRun[] = g.map((r) => ({ text: r.text, accent: r.role === "HT", bold: r.role === "HT" }));
          if (gi === groups.length - 1) refs.forEach((r) => runs.push({ text: r, accent: true }));
          pushSlide({
            kind: "reading",
            bgSlot: "content",
            bgUrl: itemBg,
            header: `${it.subtitle ? it.subtitle + " · " : ""}${it.title}`.toLocaleUpperCase("vi"),
            runs,
            notes: `${it.title}`,
          });
        });
      }
      continue;
    }

    if (it.kind === "announcements") {
      pushSlide({
        kind: "title",
        bgSlot: "title",
        bgUrl: itemBg,
        kicker: numPrefix,
        title: it.title.toLocaleUpperCase("vi"),
        notes: notesBase,
      });
      const list = it.announcements || [];
      if (!list.length) {
        pushSlide({
          kind: "missing",
          bgSlot: "content",
          bgUrl: itemBg,
          header: it.title.toLocaleUpperCase("vi"),
          title: "THIẾU NỘI DUNG THÔNG BÁO",
          isMissing: true,
          notes: "Thông báo — THIẾU",
        });
        continue;
      }
      // Như build.js: thông báo dài hơn 1 dòng (có nhãn "…:" hoặc quá ~28 ký tự ở cỡ 60pt) → 1 slide riêng;
      // chỉ các thông báo ngắn 1 dòng liền nhau mới gộp (tối đa 3).
      const parsed = list.map((a) => {
        const m = /^([^:]{3,34}):\s+(.+)$/.exec(a);
        return m ? { label: m[1] + ":", body: m[2] } : { body: a };
      });
      const oneLine = (x: { label?: string; body: string }) => !x.label && x.body.length <= 28;
      const pages: { from: number; items: typeof parsed }[] = [];
      parsed.forEach((x, i) => {
        const last = pages[pages.length - 1];
        if (last && last.items.length < 3 && oneLine(x) && last.items.every(oneLine)) last.items.push(x);
        else pages.push({ from: i, items: [x] });
      });
      for (const pg of pages) {
        const to = pg.from + pg.items.length;
        pushSlide({
          kind: "announcements",
          bgSlot: "content",
          bgUrl: itemBg,
          header: it.title.toLocaleUpperCase("vi"),
          bulletItems: pg.items,
          notes: `Thông báo (${pg.items.length > 1 ? `${pg.from + 1}-${to}` : pg.from + 1}/${list.length})`,
        });
      }
      continue;
    }

    if (it.kind === "sermon") {
      pushSlide({
        kind: "sermon-title",
        bgSlot: "title",
        bgUrl: itemBg,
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
          bgUrl: itemBg,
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
      const body = it.text || ""; // Chúc phước, Thông công…: chỉ tựa
      pushSlide({
        kind: "closing",
        bgSlot: "title",
        bgUrl: itemBg,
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
