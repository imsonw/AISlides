import type {
  ContentSource,
  LibraryItem,
  Program,
  ProgramItem,
  ProgramType,
  ScriptureVerse,
  SongLyrics,
  StandardItemRule,
} from "../types";

const SAFE_NAMES: Array<[RegExp, string]> = [
  [/(?<!\p{L})đức\s+chúa\s+trời(?!\p{L})/giu, "Đức Chúa Trời"],
  [/(?<!\p{L})đức\s+chúa\s+cha(?!\p{L})/giu, "Đức Chúa Cha"],
  [/(?<!\p{L})đức\s+thánh\s+linh(?!\p{L})/giu, "Đức Thánh Linh"],
  [/(?<!\p{L})đức\s+giê\s*-\s*hô\s*-\s*va(?!\p{L})/giu, "Đức Giê-hô-va"],
  [/(?<!\p{L})giê\s*-\s*hô\s*-\s*va(?!\p{L})/giu, "Giê-hô-va"],
  [/(?<!\p{L})chúa\s+trời(?!\p{L})/giu, "Chúa Trời"],
  [/(?<!\p{L})chúa\s+cha(?!\p{L})/giu, "Chúa Cha"],
  [/(?<!\p{L})chúa\s+con(?!\p{L})/giu, "Chúa Con"],
  [/(?<!\p{L})thánh\s+linh(?!\p{L})/giu, "Thánh Linh"],
  [/(?<!\p{L})thánh\s+thần(?!\p{L})/giu, "Thánh Thần"],
  [/(?<!\p{L})thượng\s+đế(?!\p{L})/giu, "Thượng Đế"],
  [/(?<!\p{L})đấng\s+christ(?!\p{L})/giu, "Đấng Christ"],
  [/(?<!\p{L})đấng\s+cứu\s+thế(?!\p{L})/giu, "Đấng Cứu Thế"],
  [/(?<!\p{L})đấng\s+tạo\s+hóa(?!\p{L})/giu, "Đấng Tạo Hóa"],
  [/(?<!\p{L})em\s*-\s*ma\s*-\s*nu\s*-\s*ên(?!\p{L})/giu, "Em-ma-nu-ên"],
  [/(?<!\p{L})j[êe]\s*-\s*sus(?!\p{L})/giu, "Jê-sus"],
  [/(?<!\p{L})j[êe]sus(?!\p{L})/giu, "Jêsus"],
  [/(?<!\p{L})gi[êe]\s*-\s*xu(?!\p{L})/giu, "Giê-xu"],
  [/(?<!\p{L})gi[êe]xu(?!\p{L})/giu, "Giê-xu"],
  [/(?<!\p{L})christ(?!\p{L})/giu, "Christ"],
];

export function fixDivineNames(text: string): string {
  let out = text;
  for (const [re, target] of SAFE_NAMES) {
    out = out.replace(re, (m) => (m === m.toUpperCase() && m !== m.toLowerCase() ? target.toUpperCase() : target));
  }
  return out;
}

export function normText(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐÐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanLine(s: string): string {
  return s
    .replace(/Ð/g, "Đ")
    .replace(/\s+/g, " ")
    .replace(/(\p{L}) - (\p{Ll})/gu, "$1-$2")
    .trim();
}

export function parseSongText(rawText: string): { lyrics: SongLyrics; number?: string } {
  const lines = rawText.split(/\r?\n/);
  let order: string[] | null = null;
  let number: string | undefined;
  const sections: Record<string, string[]> = {};
  const seq: string[] = [];
  let key: string | null = null;
  let buf: string[] = [];
  let verseAuto = 0;

  const flush = () => {
    if (key === null && !buf.some((l) => l)) {
      buf = [];
      return;
    }
    const k = key || "C1";
    while (buf.length && !buf[0]) buf.shift();
    while (buf.length && !buf[buf.length - 1]) buf.pop();
    if (!buf.length) {
      buf = [];
      return;
    }
    if (sections[k] && sections[k].join("\n") !== buf.join("\n")) {
      let i = 2;
      while (sections[`${k}-${i}`]) i++;
      sections[`${k}-${i}`] = buf;
      seq.push(`${k}-${i}`);
    } else {
      sections[k] = buf;
      seq.push(k);
    }
    buf = [];
  };

  for (const raw of lines) {
    const l = cleanLine(raw);
    const ord = /^Thứ tự:\s*(.*)$/i.exec(l);
    if (ord) {
      const o = ord[1].split(/[,\s]+/).filter(Boolean);
      if (o.length) order = o;
      continue;
    }
    const hymn = /^Thánh ca\s+(\d+)\s*[-–:]/i.exec(l);
    if (hymn) {
      number = hymn[1];
      continue;
    }
    const lab = /^\[(.+?)\]$/.exec(l) || /^(Câu\s*\d+|Điệp khúc|ĐK|Đk|Coda|Kết)\s*:?\s*$/i.exec(l);
    if (lab) {
      flush();
      const t = lab[1];
      const v = /Câu\s*(\d+)/i.exec(t);
      key = v ? `C${v[1]}` : /điệp khúc|^đk$/i.test(t) ? "ĐK" : t.toUpperCase();
      if (/^C$/.test(key)) key = `C${++verseAuto}`;
      continue;
    }
    if (!l) {
      buf.push("");
      continue;
    }
    buf.push(fixDivineNames(l));
  }
  flush();

  for (const k of Object.keys(sections)) {
    sections[k] = sections[k].filter((l, i, a) => l || a[i - 1]);
  }
  return { lyrics: { order: order || seq, sections }, number };
}

export function lyricsToEditableText(lyrics?: SongLyrics): string {
  if (!lyrics) return "";
  const seen = new Set<string>();
  const out: string[] = [];
  if (lyrics.order.length) {
    out.push(`Thứ tự: ${lyrics.order.join(", ")}`);
    out.push("");
  }
  for (const secKey of lyrics.order) {
    if (seen.has(secKey) || !lyrics.sections[secKey]) continue;
    seen.add(secKey);
    const label = /^C(\d+)$/.test(secKey) ? `Câu ${secKey.slice(1)}:` : secKey === "ĐK" ? "Điệp khúc:" : `[${secKey}]`;
    out.push(label);
    out.push(...lyrics.sections[secKey]);
    out.push("");
  }
  return out.join("\n").trim();
}

export function parseScriptureText(rawText: string): ScriptureVerse[] {
  const verses: ScriptureVerse[] = [];
  for (const raw of rawText.split(/\r?\n/)) {
    const l = cleanLine(raw);
    const m = /^(\d+)\s+(.+)$/.exec(l);
    if (m) {
      verses.push({ n: parseInt(m[1], 10), text: fixDivineNames(m[2]) });
    } else if (verses.length && l && !/^[\p{L} ]+\d+:\d+/u.test(l)) {
      verses[verses.length - 1].text = fixDivineNames(`${verses[verses.length - 1].text} ${l}`);
    }
  }
  return verses;
}

export function versesToEditableText(verses?: ScriptureVerse[]): string {
  if (!verses?.length) return "";
  return verses.map((v) => `${v.n} ${v.text}`).join("\n");
}

export function inferPerformerRole(label?: string, performer?: string): string | undefined {
  if (label && /^(Đơn ca|Song ca|Tam ca|Tứ ca|Tốp ca|Hợp ca|Ban\s)/i.test(label)) {
    return label.split(":")[0].trim();
  }
  if (!performer) return undefined;
  const p = performer.trim();
  if (/^(Ban|Nhóm|Tốp|Hợp ca)/i.test(p)) return undefined;
  const count = p.split(/[,&+]|\bvà\b/i).filter((s) => s.trim()).length;
  if (count === 1) return "Đơn ca";
  if (count === 2) return "Song ca";
  if (count === 3) return "Tam ca";
  if (count === 4) return "Tứ ca";
  return count > 4 ? "Tốp ca" : undefined;
}

export function parseProgramText(
  rawText: string,
  base: Program,
  standardItems: StandardItemRule[]
): Program {
  const next: Program = {
    ...base,
    items: [],
  };
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const titleMeta = /^Tiêu đề\s*:\s*(.+)$/i.exec(line);
    if (titleMeta) {
      next.title = titleMeta[1].trim();
      continue;
    }
    const themeMeta = /^Chủ đề\s*:\s*(.+)$/i.exec(line);
    if (themeMeta) {
      next.theme = themeMeta[1].trim();
      continue;
    }
    const verseMeta = /^Câu gốc\s*:\s*(.+)$/i.exec(line);
    if (verseMeta) {
      next.keyVerseRef = verseMeta[1].trim();
      continue;
    }
    const speakerMeta = /^(Diễn giả|Giảng lời Chúa|Giảng luận)\s*:\s*(.+)$/i.exec(line);
    if (speakerMeta && !/^\d+\./.test(line)) {
      next.speaker = speakerMeta[2].trim();
      continue;
    }
    const hostMeta = /^Hướng dẫn\s*:\s*(.+)$/i.exec(line);
    if (hostMeta && !/^\d+\./.test(line)) {
      next.host = hostMeta[1].trim();
      continue;
    }
    const dateMeta = /^Ngày\s*:\s*(\d{4}-\d{2}-\d{2})$/i.exec(line);
    if (dateMeta) {
      next.date = dateMeta[1];
      continue;
    }

    // Parse item line: "[n.] <body...> [ - <person>]"
    let num: number | undefined;
    let body = line;
    const numMatch = /^(\d+)[.)]\s+(.+)$/.exec(line);
    if (numMatch) {
      num = parseInt(numMatch[1], 10);
      body = numMatch[2].trim();
    }

    let titleOnly = false;
    if (/\((?:hát theo sách|đọc thuộc lòng|chỉ slide tựa)\)/i.test(body)) {
      titleOnly = true;
      body = body.replace(/\((?:hát theo sách|đọc thuộc lòng|chỉ slide tựa)\)/gi, "").trim();
    }

    let person: string | undefined;
    const personSplit = /^(.+?)\s+[-–]\s+([^–-]+)$/.exec(body);
    if (personSplit && !/^Thánh ca\s+\d+\s+[-–]/i.test(body)) {
      body = personSplit[1].trim();
      person = personSplit[2].trim();
    }

    const item = buildItemFromText(body, num, person, titleOnly, next.type, standardItems, next.theme);
    if (item) next.items.push(item);
  }

  return next;
}

function buildItemFromText(
  body: string,
  n: number | undefined,
  person: string | undefined,
  titleOnly: boolean,
  progType: ProgramType,
  standardItems: StandardItemRule[],
  theme?: string
): ProgramItem | null {
  // Song patterns: "Thánh ca 52: Quanh Đêm Luôn Ngày" or "Đơn ca: Sống Với Chúa" or "TVCHH 12: ..."
  const songMatch = /^(Thánh ca(?:\s+\d+)?|TVCHH(?:\s+\d+)?|Tôn Vinh Chúa Hằng Hữu(?:\s+\d+)?|Đơn ca|Song ca|Tam ca|Tứ ca|Tốp ca|Hợp ca|Ca khúc|Hát kêu gọi|Tôn vinh Chúa)\s*[:–-]\s*(.+)$/i.exec(
    body
  );
  if (songMatch) {
    const label = songMatch[1].trim();
    const title = songMatch[2].trim();
    const numInLabel = /(\d+)/.exec(label);
    const isSpecialPerformer = person && !/^(Hội Thánh|Hội chúng|Hướng dẫn)$/i.test(person);
    return {
      ...(n ? { n } : {}),
      kind: "song",
      label,
      title,
      ...(numInLabel ? { number: numInLabel[1].padStart(3, "0") } : {}),
      ...(isSpecialPerformer ? { performer: person, performerRole: inferPerformerRole(label, person) } : {}),
      ...(person ? { person } : {}),
      ...(titleOnly ? { titleOnly: true } : {}),
    };
  }

  // Kinh Thánh đối đáp số N
  const ddMatch = /^Kinh Thánh đối đáp(?:\s+số)?\s*(\d+)(?:\s*[:–-]\s*(.+))?$/i.exec(body);
  if (ddMatch) {
    const so = ddMatch[1];
    return {
      ...(n ? { n } : {}),
      kind: "reading",
      title: `Kinh Thánh đối đáp số ${so}`,
      ...(ddMatch[2] ? { subtitle: ddMatch[2].trim() } : {}),
      content: `kinh-thanh-doi-dap-${so}`,
      person: person || "Hội Thánh",
      ...(titleOnly ? { titleOnly: true } : {}),
    };
  }

  // Đọc Kinh Thánh: <ref>
  const scripMatch = /^(?:Đọc\s+)?Kinh Thánh\s*[:–-]\s*(.+)$/i.exec(body);
  if (scripMatch) {
    return {
      ...(n ? { n } : {}),
      kind: "scripture",
      title: "Đọc Kinh Thánh",
      ref: scripMatch[1].trim(),
      version: "Bản Truyền Thống 1925",
      ...(person ? { person } : {}),
      ...(titleOnly ? { titleOnly: true } : {}),
    };
  }

  // Giảng lời Chúa: <title>
  const sermonMatch = /^(Giảng lời Chúa|Giảng luận|Giảng Tin Lành|Chia sẻ lời Chúa|Chia sẻ niềm tin)(?:\s*[:–-]\s*(.+))?$/i.exec(
    body
  );
  if (sermonMatch) {
    return {
      ...(n ? { n } : {}),
      kind: "sermon",
      title: sermonMatch[2]?.trim() || theme || sermonMatch[1].trim(),
      kicker: progType === "truyen-giang" ? "Giảng Tin Lành" : "Giảng lời Chúa",
      ...(person ? { person } : {}),
    };
  }

  // Match against muc-chuan.yaml
  const nb = normText(body);
  for (const rule of standardItems) {
    const candidates = [rule.name, ...(rule.aliases || [])];
    const hit = candidates.find((c) => nb.startsWith(normText(c)));
    if (hit) {
      return {
        ...(n ? { n } : {}),
        kind: rule.kind,
        title: body.split(/[:]/)[0].trim(),
        ...(rule.content && !rule.content.includes("{so}") ? { content: rule.content } : {}),
        ...(rule.content === "tin-dieu-cac-su-do" ? { subtitle: "Bài Tín Điều Các Sứ Đồ", titleOnly: true } : {}),
        ...(rule.kind === "announcements" ? { announcements: [] } : {}),
        ...(person ? { person } : {}),
        ...(titleOnly ? { titleOnly: true } : {}),
      };
    }
  }

  return {
    ...(n ? { n } : {}),
    kind: "item",
    title: body,
    ...(person ? { person } : {}),
    ...(titleOnly ? { titleOnly: true } : {}),
  };
}

export function getItemSourceStatus(
  item: ProgramItem,
  libraryItems: LibraryItem[]
): { source: ContentSource; summary: string } {
  if (item.titleOnly) {
    return { source: "titleOnly", summary: "Chỉ slide tựa" };
  }
  if (item.kind === "item") {
    return { source: "none", summary: "1 slide tựa" };
  }
  if (item.kind === "song") {
    if (item.pptx) return { source: "manual", summary: `File ${item.pptx}` };
    if (item.lyrics && Object.keys(item.lyrics.sections || {}).length > 0) {
      const count = item.lyrics.order.length;
      return {
        source: item._source === "db" ? "db" : "manual",
        summary: item._dbInfo || `${count} đoạn lời`,
      };
    }
    return { source: "missing", summary: "Chưa có lời bài hát" };
  }
  if (item.kind === "scripture") {
    if (item.verses && item.verses.length > 0) {
      return {
        source: item._source === "db" ? "db" : "manual",
        summary: `${item.verses.length} câu (${item.version || "1925"})`,
      };
    }
    return { source: "missing", summary: "Chưa có câu Kinh Thánh" };
  }
  if (item.kind === "reading" || item.kind === "closing") {
    if (item.lines?.length || item.text) {
      return { source: "manual", summary: "Nội dung dán tay" };
    }
    if (item.content) {
      const lib = libraryItems.find((l) => l.id === item.content);
      if (lib && !lib.isMissing) {
        return { source: "library", summary: `Thư viện: ${lib.title}` };
      }
      if (item.kind === "closing") {
        return { source: "missing", summary: `Thư viện ${item.content} trống` };
      }
      return { source: "missing", summary: `Chưa có ${item.content}` };
    }
    return item.kind === "closing"
      ? { source: "none", summary: "Slide kết" }
      : { source: "missing", summary: "Chưa có nội dung đọc" };
  }
  if (item.kind === "announcements") {
    if (item.announcements && item.announcements.length > 0) {
      return { source: "manual", summary: `${item.announcements.length} thông báo` };
    }
    return { source: "missing", summary: "Chưa có thông báo" };
  }
  if (item.kind === "sermon") {
    return {
      source: "none",
      summary: item.points?.length ? `Tựa + ${item.points.length} ý dàn bài` : "Slide tựa bài giảng",
    };
  }
  return { source: "none", summary: "" };
}

export function estimateItemSlides(item: ProgramItem): number {
  if (item.titleOnly || item.kind === "item") return 1;
  if (item.kind === "song") {
    if (!item.lyrics) return 1;
    let total = 1;
    for (const secKey of item.lyrics.order) {
      const lines = item.lyrics.sections[secKey] || [];
      const nonEmpty = lines.filter((l) => l.trim()).length;
      total += Math.max(1, Math.ceil(nonEmpty / 4));
    }
    return total;
  }
  if (item.kind === "scripture") {
    return 1 + (item.verses?.length || 0) + (item.keyVerse ? 1 : 0);
  }
  if (item.kind === "reading") {
    const lines = item.lines || [];
    if (!lines.length) return 1;
    return 1 + Math.max(1, lines.filter((l) => !l.trim()).length + 1);
  }
  if (item.kind === "announcements") {
    return 1 + Math.max(0, Math.ceil((item.announcements?.length || 0) / 2));
  }
  if (item.kind === "sermon") {
    return 1 + (item.points?.length || 0);
  }
  return 1;
}

export function buildNoiDungMd(program: Program, libraryItems: LibraryItem[]): string {
  const out: string[] = [`# Nội dung — ${program.title || ""} ${program.date || ""}`.trim(), ""];
  const seenLib = new Set<string>();

  for (const it of program.items || []) {
    if (it.titleOnly) continue;
    if (it.kind === "song") {
      out.push(`## ${it.label ? it.label + " - " : ""}${it.title}`);
      if (it.lyrics) {
        out.push(lyricsToEditableText(it.lyrics));
      } else {
        out.push("");
      }
      out.push("");
    } else if (it.kind === "scripture") {
      out.push(`## Kinh Thánh - ${it.ref || it.title} (${it.version || "Bản Truyền Thống 1925"})`);
      if (it.verses?.length) {
        out.push(versesToEditableText(it.verses));
      } else {
        out.push("");
      }
      out.push("");
    } else if ((it.kind === "reading" || it.kind === "closing") && it.content && !seenLib.has(it.content)) {
      seenLib.add(it.content);
      const lib = libraryItems.find((l) => l.id === it.content);
      if (lib && !lib.isMissing && !it.lines?.length && !it.text) continue;
      out.push(`## Thư viện: ${it.content} (${it.subtitle || it.title})`);
      if (it.lines?.length) out.push(it.lines.join("\n"));
      else if (it.text) out.push(it.text);
      else out.push("");
      out.push("");
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
}
