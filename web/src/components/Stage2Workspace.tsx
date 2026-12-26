import { scriptureNoteFromReport, type LookupNote } from "../utils/lookupNote";
import { Fragment, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  Download,
  Hammer,
  Loader2,
  Moon,
  Pencil,
  Plus,
  Settings2,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { VI, fmt } from "../i18n/vi";
import { DEFAULT_PALETTE } from "../data/defaults";
import type {
  BackgroundPromptResult,
  DbSongHit,
  ItemKind,
  LibraryBackground,
  Program,
  ProgramDetail,
  ProgramItem,
  ProgramType,
  ScriptureVerse,
  SermonPoint,
  StandardItemRule,
} from "../types";
import {
  normText,
  fixDivineNames,
  titleFromDb,
  getItemSourceStatus,
  lyricsToEditableText,
  parseScriptureText,
  parseSongText,
  versesToEditableText,
} from "../utils/parser";
import { buildPreviewSlides } from "../utils/slideModel";
import { keyVerseText } from "../utils/keyVerse";
import * as api from "../services/api";
import { LibraryRecommendModal, PromptModal } from "./BackgroundModals";
import { ItemRow } from "./stage2/ItemRow";
import { ThemePanel } from "./stage2/ThemePanel";
import { useAutoPalette } from "../utils/useAutoPalette";
import { buildSteps } from "../utils/buildSteps";
import { StepList } from "./StepList";
import { PreviewPanel, groupSlides } from "./stage2/PreviewPanel";
import { CheckPanel } from "./stage2/CheckPanel";
import { AddItemPanel } from "./stage2/AddItemPanel";
import { hitLabel } from "./stage2/SongSearch";
import { BibleRefInput } from "./BibleRefInput";

interface Props {
  detail: ProgramDetail;
  program: Program;
  standardItems?: StandardItemRule[];
  church: { denomination: string; branch: string; address: string };
  hasDb: boolean;
  logText: string;
  dark: boolean;
  onChangeProgram: (next: Program) => void;
  onUpdateDetail: (next: ProgramDetail) => void;
  onBack: () => void;
  onOpenSystem: () => void;
  onToggleDark: () => void;
}

function slotNameAt(index: number): string {
  return index === 0 ? "background.png" : `background-${index + 1}.png`;
}

function slotIndexFromName(name: string): number {
  if (name === "background.png") return 0;
  const m = /^background-(\d+)\.png$/i.exec(name);
  return m ? Math.max(1, parseInt(m[1], 10) - 1) : 0;
}

function formatDateShort(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `CN ${m[3]}/${m[2]}/${m[1]}` : iso || "";
}

const FIELD_LABEL = "mb-1 block text-[11.5px] font-semibold text-[var(--text-muted)]";
const FIELD_INPUT =
  "w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-3 py-2 text-sm focus:border-[var(--gold-primary)] focus:outline-none";

export function Stage2Workspace({
  detail,
  program,
  standardItems = [],
  church,
  hasDb,
  logText,
  dark,
  onChangeProgram,
  onUpdateDetail,
  onBack,
  onOpenSystem,
  onToggleDark,
}: Props) {
  const W = VI.ws;

  // Bố cục
  const [tab, setTab] = useState<"program" | "theme">("program");
  const [filter, setFilter] = useState<"all" | "missing">("all");
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showMeta, setShowMeta] = useState(false);
  // ô "Kinh Thánh" trong Thông tin buổi lễ: nháp tham chiếu của mục Đọc Kinh Thánh đầu tiên, áp dụng khi đóng hộp
  const [metaReading, setMetaReading] = useState("");
  const [logOpen, setLogOpen] = useState(false);

  // Sửa nội dung
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftRef, setDraftRef] = useState("");
  const [draftVersion, setDraftVersion] = useState("Bản Truyền Thống 1925");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftPerformer, setDraftPerformer] = useState("");

  // Thêm mục: vị trí chèn (program.items.length = cuối danh sách), null = đóng
  const [addAt, setAddAt] = useState<number | null>(null);
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState("");
  const [busyLookup, setBusyLookup] = useState(false);
  /** lời báo + tham chiếu đề xuất sau lần tra Kinh Thánh gần nhất, gắn với một Mục */
  const [refNote, setRefNote] = useState<{ idx: number; note: LookupNote } | null>(null);

  // Ảnh nền
  const initialMaxIdx = Math.max(
    1,
    ...(detail.bgFiles || []).map((f) => slotIndexFromName(f))
  );
  const [extraCount, setExtraCount] = useState(initialMaxIdx); // 0 = nền chủ đề, 1..extraCount = nền phụ
  const [bgBust, setBgBust] = useState(0);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [savedSlotNotice, setSavedSlotNotice] = useState<{ slot: string; ok: boolean; text: string } | null>(null);

  const [libModalSlot, setLibModalSlot] = useState<string | null>(null);
  const [libModalLoading, setLibModalLoading] = useState(false);
  const [libModalItems, setLibModalItems] = useState<LibraryBackground[]>([]);

  const [promptModalSlot, setPromptModalSlot] = useState<string | null>(null);
  const [promptModalLoading, setPromptModalLoading] = useState(false);
  const [promptModalData, setPromptModalData] = useState<BackgroundPromptResult | null>(null);
  const [promptVariant, setPromptVariant] = useState(0);

  // Dựng & xem trước
  const [busyBuild, setBusyBuild] = useState(false);
  const [buildError, setBuildError] = useState("");
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);

  const statuses = useMemo(
    () => program.items.map((it) => getItemSourceStatus(it)),
    [program.items]
  );
  const missingIdx = statuses.flatMap((s, i) => (s.source === "missing" ? [i] : []));
  const missingCount = missingIdx.length;

  const slotNames = useMemo(
    () => Array.from({ length: extraCount + 1 }, (_, i) => slotNameAt(i)),
    [extraCount]
  );

  const bgUrlMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of detail.bgFiles || []) {
      map[f] = api.withAccessCodeUrl(
        `/api/programs/${encodeURIComponent(detail.id)}/files/${encodeURIComponent(f)}?v=${bgBust}`
      );
    }
    return map;
  }, [detail.bgFiles, detail.id, bgBust]);

  const availableBgUrls = useMemo(
    () => slotNames.map((s) => bgUrlMap[s]).filter((u): u is string => Boolean(u)),
    [slotNames, bgUrlMap]
  );

  const slides = useMemo(
    () => buildPreviewSlides(program, availableBgUrls, church),
    [program, availableBgUrls, church]
  );
  const groups = useMemo(() => groupSlides(slides), [slides]);
  const slideCountByItem = useMemo(() => {
    const m = new Map<number, number>();
    for (const g of groups) m.set(g.itemIdx, (m.get(g.itemIdx) || 0) + g.count);
    return m;
  }, [groups]);
  const activeIdx = Math.min(selectedSlideIdx, Math.max(0, slides.length - 1));

  const itemName = (i: number) => fmt(W.itemLabel, { n: program.items[i]?.n ?? i + 1 });

  // Đánh lại số Mục khi danh sách đang đánh số liền 1..N (giữ nguyên nếu chương trình gốc đánh số khác).
  const commitItems = (items: ProgramItem[], base: Program = program) => {
    const sequential = base.items.every((it, i) => it.n === i + 1);
    const next = { ...base, items: sequential ? items.map((it, i) => ({ ...it, n: i + 1 })) : items };
    onChangeProgram(next);
    return next;
  };

  const duplicateItem = (idx: number) => {
    const items = [...program.items];
    items.splice(idx + 1, 0, structuredClone(program.items[idx]));
    commitItems(items);
    setOpenIdx(idx + 1);
  };

  const moveItemTo = (from: number, to: number) => {
    if (from === to) return;
    const items = [...program.items];
    const [picked] = items.splice(from, 1);
    items.splice(to, 0, picked);
    commitItems(items);
    setOpenIdx(null);
  };

  const toggleItem = (idx: number) => {
    if (openIdx === idx) {
      setOpenIdx(null);
      return;
    }
    setOpenIdx(idx);
    const g = groups.find((x) => x.itemIdx === idx);
    if (g) setSelectedSlideIdx(g.first);
  };

  const showMissing = () => {
    setTab("program");
    setFilter("missing");
    if (missingIdx.length) toggleItem(missingIdx[0]);
  };

  // ---- Khối A helpers ----
  const updateItem = (idx: number, patch: Partial<ProgramItem>) => {
    const items = program.items.map((it, i) => {
      if (i !== idx) return it;
      const next = { ...it, ...patch };
      // câu gốc theo các câu của phần đọc: đổi phần đọc / lời câu thì cập nhật lời câu gốc
      if (next.kind === "scripture" && next.keyVerse?.ref && ("verses" in patch || "ref" in patch)) {
        next.keyVerse = { ...next.keyVerse, text: keyVerseText(next, next.keyVerse.ref) };
      }
      return next;
    });
    onChangeProgram({ ...program, items });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= program.items.length) return;
    const items = [...program.items];
    const [picked] = items.splice(idx, 1);
    items.splice(target, 0, picked);
    commitItems(items);
    if (openIdx === idx) setOpenIdx(target);
  };

  const removeItem = (idx: number) => {
    commitItems(program.items.filter((_, i) => i !== idx));
    setOpenIdx(null);
  };

  // ---- Thêm mục & tra CSDL ----
  const openAddPanel = (at: number) => {
    setAddAt(at);
    setAddError("");
    setFilter("all");
    setOpenIdx(null);
  };

  /** Chèn mục ở addAt, mở mục đó, trả về chương trình mới. */
  const insertItem = (item: ProgramItem): { next: Program; at: number } => {
    const at = addAt ?? program.items.length;
    const items = [...program.items];
    items.splice(at, 0, item);
    const next = commitItems(items);
    setOpenIdx(at);
    return { next, at };
  };

  /** Mục bài hát từ một kết quả tìm CSDL (lời đã làm sạch ở server qua db-clean). */
  // bài hát có quy tắc "chỉ slide tựa" trong muc-chuan.yaml (vd Chúc Cho Đấng Ngồi Trên Ngôi)
  const songTitleOnly = (title: string) => {
    const t = normText(title);
    return standardItems.some(
      (r) => r.kind === "song" && r.titleOnly && [r.name, ...(r.aliases || [])].some((c) => t.startsWith(normText(c)))
    );
  };

  const songPatchFromHit = (hit: DbSongHit): Partial<ProgramItem> => ({
    kind: "song",
    title: titleFromDb(hit.Ten),
    label: hit.cat === 1 ? `Thánh ca ${hit.So}` : undefined,
    number: hit.cat === 1 ? String(hit.So).padStart(3, "0") : undefined,
    lyrics: parseSongText(hit.Lines.join("\n")).lyrics,
    titleOnly: songTitleOnly(titleFromDb(hit.Ten)),
    _source: "db",
    _dbInfo: hitLabel(hit),
  });

  /** Lưu chương trình rồi chạy lookup-db.js cho một mục (--only), nhập kết quả về. */
  const lookupOne = async (
    next: Program,
    only: string,
    opts: { ban?: string; override?: boolean } = {},
    scriptureIdx?: number
  ) => {
    await api.saveProgram(detail.id, next);
    const res = await api.lookupDbForProgram(detail.id, { only, autoImport: true, ...opts });
    let prog = res.detail.program;
    // Câu Kinh Thánh vừa tra (ghi đè) từ CSDL: gắn nhãn nguồn "Từ CSDL" cho đúng.
    if (scriptureIdx !== undefined && prog.items[scriptureIdx]?.verses?.length) {
      prog = {
        ...prog,
        items: prog.items.map((it, i) => (i === scriptureIdx ? { ...it, _source: "db" as const } : it)),
      };
      await api.saveProgram(detail.id, prog);
    }
    onUpdateDetail(res.detail);
    onChangeProgram(prog);
    if (scriptureIdx !== undefined) {
      const note = scriptureNoteFromReport(res.report);
      setRefNote(note ? { idx: scriptureIdx, note } : null);
    }
    return prog;
  };

  const handleAddSong = (hit: DbSongHit) => {
    insertItem(songPatchFromHit(hit) as ProgramItem);
    setAddAt(null);
  };

  const handleAddPlain = (kind: ItemKind, title: string) => {
    insertItem({ kind, title });
    setAddAt(null);
  };

  const handleAddScripture = async (ref: string, version: string) => {
    const { next, at } = insertItem({ kind: "scripture", title: W.add.scriptureTitle, ref, version });
    if (!hasDb) return setAddAt(null);
    setAddBusy(true);
    try {
      const after = await lookupOne(next, ref, { ban: version, override: true }, at);
      if (after.items[at]?.verses?.length) setAddAt(null);
      else {
        setAddError(W.add.lookupFailRef);
        setOpenIdx(at);
        setAddAt(at + 1);
      }
    } catch {
      setAddError(W.add.lookupFail);
      setAddAt(at + 1);
    } finally {
      setAddBusy(false);
    }
  };

  const handleAddReading = async (n: number) => {
    const content = `kinh-thanh-doi-dap-${n}`;
    const { next, at } = insertItem({ kind: "reading", title: fmt(W.add.readingTitle, { n }), content });
    if (!hasDb) return setAddAt(null);
    setAddBusy(true);
    try {
      const after = await lookupOne(next, content);
      if (after.items[at]?.lines?.length) setAddAt(null);
      else {
        setAddError(W.add.lookupFail);
        setAddAt(at + 1);
      }
    } catch {
      setAddError(W.add.lookupFail);
      setAddAt(at + 1);
    } finally {
      setAddBusy(false);
    }
  };

  const openEditor = (idx: number) => {
    const it = program.items[idx];
    setEditingIdx(idx);
    setDraftRef(it.ref || "");
    setDraftVersion(it.version || "Bản Truyền Thống 1925");
    setDraftLabel(it.label || "");
    setDraftPerformer(it.performer || "");

    if (it.kind === "song") {
      setDraftText(lyricsToEditableText(it.lyrics));
    } else if (it.kind === "scripture") {
      setDraftText(versesToEditableText(it.verses));
    } else if (it.kind === "reading" || it.kind === "closing") {
      if (it.lines?.length) setDraftText(it.lines.join("\n"));
      else setDraftText(it.text || "");
    } else if (it.kind === "announcements") {
      setDraftText((it.announcements || []).join("\n"));
    } else if (it.kind === "sermon") {
      setDraftText(
        (it.points || [])
          .map((p) => `${p.marker ? p.marker + ". " : ""}${p.text}${p.ref ? ` — ${p.ref}` : ""}`)
          .join("\n")
      );
    } else {
      setDraftText("");
    }
  };

  const saveEditor = () => {
    if (editingIdx === null) return;
    const it = program.items[editingIdx];
    const patch: Partial<ProgramItem> = { _source: "manual" };

    if (it.kind === "song") {
      const parsed = parseSongText(draftText);
      patch.label = draftLabel.trim() || undefined;
      patch.performer = draftPerformer.trim() || undefined;
      if (parsed.number) patch.number = parsed.number;
      patch.lyrics = Object.keys(parsed.lyrics.sections).length ? parsed.lyrics : undefined;
    } else if (it.kind === "scripture") {
      const verses: ScriptureVerse[] = parseScriptureText(draftText);
      patch.ref = draftRef.trim();
      patch.version = draftVersion.trim() || "Bản Truyền Thống 1925";
      patch.verses = verses.length ? verses : undefined;
    } else if (it.kind === "reading") {
      const lines = draftText.split(/\r?\n/).map((l) => fixDivineNames(l.trimEnd()));
      patch.lines = lines.some((l) => l.trim()) ? lines : undefined;
    } else if (it.kind === "closing") {
      patch.text = fixDivineNames(draftText.trim()) || undefined;
    } else if (it.kind === "announcements") {
      patch.announcements = draftText
        .split(/\r?\n/)
        .map((l) => fixDivineNames(l.trim()))
        .filter(Boolean);
    } else if (it.kind === "sermon") {
      const points: SermonPoint[] = draftText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => {
          const m = /^([IVX\d]+)[.)]\s*(.+)$/.exec(line);
          const body = m ? m[2] : line;
          const parts = body.split(/\s+[—-]\s+/);
          return {
            ...(m ? { marker: m[1] } : {}),
            text: fixDivineNames(parts[0].trim()),
            ...(parts[1] ? { ref: parts[1].trim() } : {}),
          };
        });
      patch.points = points;
    }

    updateItem(editingIdx, patch);
    setEditingIdx(null);
  };

  const handleReLookupAll = async () => {
    setBusyLookup(true);
    try {
      await api.saveProgram(detail.id, program);
      const res = await api.lookupDbForProgram(detail.id, { autoImport: true });
      onUpdateDetail(res.detail);
      onChangeProgram(res.detail.program);
    } finally {
      setBusyLookup(false);
    }
  };

  const firstReadingIdx = () => program.items.findIndex((it) => it.kind === "scripture");
  const openMeta = () => {
    const i = firstReadingIdx();
    setMetaReading(i >= 0 ? program.items[i].ref || "" : "");
    setShowMeta(true);
  };
  /** Đóng hộp Thông tin buổi lễ; ô Kinh Thánh đổi → sửa tham chiếu mục Đọc Kinh Thánh đầu tiên (chưa có thì thêm trước bài giảng) rồi tra CSDL. */
  const closeMeta = async () => {
    setShowMeta(false);
    const ref = metaReading.trim();
    const i = firstReadingIdx();
    if (i >= 0) {
      const it = program.items[i];
      if (ref && ref !== (it.ref || "")) await handleScriptureLookup(i, ref, it.version || "Bản Truyền Thống 1925");
      return;
    }
    if (!ref) return;
    const sermon = program.items.findIndex((it) => it.kind === "sermon");
    const at = sermon >= 0 ? sermon : program.items.length;
    const items = [...program.items];
    items.splice(at, 0, { kind: "scripture", title: W.add.scriptureTitle, ref, version: "Bản Truyền Thống 1925" });
    const next = commitItems(items);
    if (!hasDb) return;
    setBusyLookup(true);
    try {
      await lookupOne(next, ref, { ban: "Bản Truyền Thống 1925", override: true }, at);
    } finally {
      setBusyLookup(false);
    }
  };

  const handleScriptureLookup = async (idx: number, ref: string, version: string) => {
    const items = program.items.map((x, i) => (i === idx ? { ...x, ref, version } : x));
    const next = { ...program, items };
    onChangeProgram(next);
    if (!hasDb || !ref) return;
    setBusyLookup(true);
    try {
      await lookupOne(next, ref, { ban: version, override: true }, idx);
    } finally {
      setBusyLookup(false);
    }
  };

  // ---- Khối B helpers ----
  const handleFileForSlot = async (slot: string, file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(slot);
    setSavedSlotNotice(null);
    try {
      const dataUrl = await api.fileToBase64(file);
      const updated = await api.uploadProgramBackground(detail.id, slot, dataUrl, file.name);
      onUpdateDetail(updated);
      setBgBust((b) => b + 1);
    } catch {
      setSavedSlotNotice({ slot, ok: false, text: W.uploadFailed });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleClearSlot = async (slot: string) => {
    const updated = await api.removeProgramBackground(detail.id, slot);
    onUpdateDetail(updated);
    setBgBust((b) => b + 1);
  };

  // thư viện: xếp theo từ khoá chủ đề, không gọi AI
  const loadLibrary = () =>
    api.recommendBackgrounds({
      theme: program.theme || program.title || "",
      slotIndex: 0,
      programId: detail.id,
      limit: 300,
      ai: false,
    });

  const handleAddToLibrary = async (file: File, category: string): Promise<string | null> => {
    try {
      const dataUrl = await api.fileToBase64(file);
      await api.saveBackgroundToLibrary({ dataUrl, fileName: file.name, category, theme: program.theme || "" });
      setLibModalItems(await loadLibrary());
      return null;
    } catch (err) {
      return (err as Error).message;
    }
  };

  const handleOpenLibraryAi = async (slot: string) => {
    setLibModalSlot(slot);
    setLibModalLoading(true);
    setLibModalItems([]);
    try {
      setLibModalItems(await loadLibrary());
    } finally {
      setLibModalLoading(false);
    }
  };

  const handleSelectLibraryBg = async (item: LibraryBackground, applyPalette: boolean) => {
    if (!libModalSlot) return;
    const slot = libModalSlot;
    setLibModalSlot(null);
    setUploadingSlot(slot);
    try {
      const updated = await api.applyLibraryBackground(detail.id, slot, item.relKey);
      onUpdateDetail(updated);
      setBgBust((b) => b + 1);
      const pal = item.suggestedPalette || item.palette;
      if (applyPalette && pal?.accent) {
        onChangeProgram({
          ...program,
          palette: {
            ...(program.palette || DEFAULT_PALETTE),
            accent: pal.accent,
            ...(pal.base ? { base: pal.base } : {}),
          },
        });
      }
    } finally {
      setUploadingSlot(null);
    }
  };

  // Mở popup trước để chọn Dịp / ý thêm; chỉ tạo prompt khi bấm "Tạo prompt"
  const handleOpenPromptAi = (slot: string) => {
    setPromptModalSlot(slot);
    setPromptModalLoading(false);
    setPromptModalData(null);
    setPromptVariant(0);
  };
  const handleGeneratePrompt = async () => {
    if (promptModalSlot === null) return;
    // lần đầu = biến thể 0; mỗi lần "Tạo lại" sang biến thể kế (cảnh / ánh sáng / góc máy khác)
    const variant = promptModalData ? promptVariant + 1 : promptVariant;
    setPromptVariant(variant);
    setPromptModalLoading(true);
    setPromptModalData(null);
    try {
      const res = await api.generateBackgroundPrompt({
        program,
        programId: detail.id,
        slotIndex: slotIndexFromName(promptModalSlot),
        variant,
        openingHasText: Boolean(program.openingHasText),
      });
      setPromptModalData(res);
    } finally {
      setPromptModalLoading(false);
    }
  };

  const handleSaveToLibrary = async (slot: string) => {
    setUploadingSlot(slot);
    try {
      await api.saveBackgroundToLibrary({
        programId: detail.id,
        slot,
        theme: program.theme || program.title,
        openingHasText: Boolean(program.openingHasText),
      });
      setSavedSlotNotice({ slot, ok: true, text: W.savedToLibrary });
    } catch (err) {
      // ảnh có chữ in sẵn / đã có trong thư viện → server từ chối, báo ngay dưới ô
      setSavedSlotNotice({ slot, ok: false, text: (err as Error).message });
    } finally {
      setUploadingSlot(null);
      setTimeout(() => setSavedSlotNotice(null), 5000);
    }
  };

  // ---- Khối C helpers ----
  const handleRebuild = async () => {
    setBusyBuild(true);
    setBuildError("");
    try {
      const res = await api.rebuildProgram(detail.id, program, program.design);
      onUpdateDetail(res.detail);
      if (!res.ok) {
        setBuildError(W.buildError);
        setLogOpen(true);
      }
    } catch (err) {
      setBuildError((err as Error).message);
    } finally {
      setBusyBuild(false);
    }
  };

  const editingItem = editingIdx !== null ? program.items[editingIdx] : null;
  const pal = { ...DEFAULT_PALETTE, ...(program.palette || {}) };
  const seasonInfo = useAutoPalette(program, pal, onChangeProgram);

  const fileUrl = (name?: string | null) =>
    name
      ? api.withAccessCodeUrl(
          `/api/programs/${encodeURIComponent(detail.id)}/files/${encodeURIComponent(name)}?download=1`
        )
      : undefined;
  const pptxUrl = fileUrl(detail.pptxFile);
  const zipUrl = fileUrl(detail.zipFile);

  const metaBits = [program.keyVerseRef, program.speaker, formatDateShort(program.date)].filter(Boolean);
  const visibleRows = program.items
    .map((it, idx) => ({ it, idx }))
    .filter(({ idx }) => filter === "all" || statuses[idx].source === "missing");

  const pillBtn = (on: boolean, warn = false) =>
    `h-8 rounded-full border px-3 text-[12.5px] font-semibold ${
      warn
        ? on
          ? "border-[#E2B65C] bg-[var(--warn-bg)] text-[var(--warn-text)]"
          : "border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--warn-text)]"
        : on
          ? "border-[var(--ring-gold)] bg-[#FFF1D6] text-[var(--text-body)] dark:bg-[var(--gold-soft)]"
          : "border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--text-body)]"
    }`;
  const tabBtn = (on: boolean) =>
    `h-12 border-b-2 px-2.5 text-sm font-semibold ${
      on ? "border-[var(--gold-primary)] text-[var(--text-ink)]" : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-ink)]"
    }`;
  const iconBtn =
    "grid h-11 w-11 place-items-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--text-body)] hover:border-[var(--gold-primary)]";

  const addPanel =
    addAt === null ? null : (
      <AddItemPanel
        key={addAt}
        heading={addAt >= program.items.length ? W.add.titleAtEnd : fmt(W.add.titleBelow, { n: program.items[addAt - 1]?.n ?? addAt })}
        hasDb={hasDb}
        busy={addBusy}
        error={addError}
        onAddSong={handleAddSong}
        onAddPlain={handleAddPlain}
        onAddScripture={(ref, v) => void handleAddScripture(ref, v)}
        onAddReading={(n) => void handleAddReading(n)}
        onCancel={() => setAddAt(null)}
      />
    );

  return (
    <div className="min-h-screen">
      {/* Thanh trên cùng */}
      <header className="top-0 z-30 flex flex-wrap items-center gap-x-4 sm:sticky gap-y-3 border-b border-[var(--border-warm)] bg-[var(--bg-paper)]/95 px-4 py-3 backdrop-blur-md sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 items-center gap-1.5 rounded-[10px] border border-[var(--border-strong)] px-3 text-[13px] font-medium text-[var(--text-body)] hover:border-[var(--gold-primary)]"
        >
          <ChevronLeft className="h-4 w-4" />
          <span className="hidden sm:inline">{VI.nav.backToStage1}</span>
        </button>
        <div className="flex flex-col">
          <span className="font-heading-classic text-[21px] leading-[1.15] font-bold">{VI.appName}</span>
          <span className="text-xs text-[var(--text-muted)]">{VI.nav.stage2Label}</span>
        </div>

        <button
          type="button"
          onClick={openMeta}
          className="flex min-h-11 flex-[1_1_320px] flex-wrap items-center gap-2.5 rounded-[10px] border border-[var(--border-warm)] bg-[var(--bg-tint)] px-3.5 py-1.5 text-left text-[13px] text-[var(--text-body)] hover:border-[var(--ring-gold)]"
        >
          <strong className="font-semibold">{program.theme || program.title}</strong>
          {metaBits.length > 0 && <span className="text-[var(--text-muted)]">{metaBits.join(" · ")}</span>}
          <span className="ml-auto flex items-center gap-1 font-medium text-[var(--gold-primary)]">
            <Pencil className="h-3.5 w-3.5" />
            {W.editMeta}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-8 items-center rounded-full bg-[var(--neutral-bg)] px-3 text-[12.5px] font-semibold text-[var(--neutral-text)]">
            {fmt(W.statText, { items: program.items.length, slides: slides.length })}
          </span>
          {missingCount > 0 && (
            <button
              type="button"
              onClick={showMissing}
              className="flex h-8 items-center gap-1.5 rounded-full border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 text-[12.5px] font-semibold text-[var(--warn-text)]"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {fmt(W.needFix, { n: missingCount })}
            </button>
          )}

          {pptxUrl ? (
            <>
              <button
                type="button"
                disabled={busyBuild}
                onClick={handleRebuild}
                className="flex h-11 items-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3.5 text-[13px] font-medium text-[var(--text-body)] hover:border-[var(--gold-primary)] disabled:opacity-60"
              >
                {busyBuild && <Loader2 className="h-4 w-4 animate-spin" />}
                {busyBuild ? W.building : W.rebuild}
              </button>
              <a
                href={pptxUrl}
                className="flex h-11 items-center gap-2 rounded-[10px] bg-[var(--gold-primary)] px-[18px] text-sm font-semibold text-[var(--on-gold)] hover:bg-[var(--gold-hover)]"
              >
                <Download className="h-4 w-4" />
                {VI.stage2.downloadPptx}
              </a>
            </>
          ) : (
            <button
              type="button"
              disabled={busyBuild}
              onClick={handleRebuild}
              className="flex h-11 items-center gap-2 rounded-[10px] bg-[var(--gold-primary)] px-[18px] text-sm font-semibold text-[var(--on-gold)] hover:bg-[var(--gold-hover)] disabled:opacity-60"
            >
              {busyBuild ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hammer className="h-4 w-4" />}
              {busyBuild ? W.building : W.build}
            </button>
          )}

          <button type="button" aria-label={W.systemAria} title={W.systemAria} onClick={onOpenSystem} className={iconBtn}>
            <Settings2 className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label={W.darkAria} title={W.darkAria} onClick={onToggleDark} className={iconBtn}>
            {dark ? <Sun className="h-[18px] w-[18px] text-[var(--gold-primary)]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </header>

      {busyBuild && (
        <div className="mx-auto max-w-[1480px] px-3 pt-5 sm:px-6">
          <StepList title={VI.steps.buildTitle} steps={buildSteps(logText)} />
        </div>
      )}

      <main className="mx-auto box-border flex max-w-[1480px] flex-wrap items-start gap-5 px-3 pt-5 pb-8 sm:px-6">
        {/* Cột trái: Chương trình / Giao diện */}
        <section className="min-w-0 flex-[1_1_440px] overflow-hidden rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)]">
          <div role="tablist" className="flex gap-1 border-b border-[var(--border-soft)] px-4">
            <button type="button" role="tab" aria-selected={tab === "program"} onClick={() => setTab("program")} className={tabBtn(tab === "program")}>
              {W.tabProgram}
            </button>
            <button type="button" role="tab" aria-selected={tab === "theme"} onClick={() => setTab("theme")} className={tabBtn(tab === "theme")}>
              {W.tabTheme}
            </button>
          </div>

          {tab === "program" ? (
            <>
              <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                <button type="button" onClick={() => setFilter("all")} className={pillBtn(filter === "all")}>
                  {fmt(W.filterAll, { n: program.items.length })}
                </button>
                <button type="button" onClick={showMissing} className={pillBtn(filter === "missing", true)}>
                  {fmt(W.filterMissing, { n: missingCount })}
                </button>
              </div>

              <div className="flex flex-col gap-1.5 px-3 pb-3">
                {visibleRows.map(({ it, idx }) => (
                  <Fragment key={idx}>
                  <ItemRow
                    item={it}
                    idx={idx}
                    total={program.items.length}
                    source={statuses[idx].source}
                    summary={statuses[idx].summary}
                    slideCount={slideCountByItem.get(idx) || 0}
                    open={openIdx === idx}
                    hasDb={hasDb}
                    busyLookup={busyLookup}
                    dragging={dragIdx === idx}
                    onToggle={() => toggleItem(idx)}
                    onChange={(patch) => updateItem(idx, patch)}
                    onMove={(d) => moveItem(idx, d)}
                    onDuplicate={() => duplicateItem(idx)}
                    onRemove={() => removeItem(idx)}
                    onEditContent={() => openEditor(idx)}
                    onPickSong={(hit) => updateItem(idx, songPatchFromHit(hit))}
                    onScriptureLookup={(ref, v) => void handleScriptureLookup(idx, ref, v)}
                    lookupNote={refNote?.idx === idx ? refNote.note : null}
                    onInsertBelow={() => openAddPanel(idx + 1)}
                    onDragStart={() => setDragIdx(idx)}
                    onDragEnd={() => setDragIdx(null)}
                    onDrop={() => {
                      if (dragIdx !== null) moveItemTo(dragIdx, idx);
                      setDragIdx(null);
                    }}
                  />
                  {addAt === idx + 1 && addAt < program.items.length && addPanel}
                  </Fragment>
                ))}
                {visibleRows.length === 0 && (
                  <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-3 text-center text-[12.5px] text-[var(--text-muted)]">
                    {W.noMissing}
                  </div>
                )}
                {addAt === program.items.length ? (
                  addPanel
                ) : (
                  filter === "all" && (
                    <button
                      type="button"
                      onClick={() => openAddPanel(program.items.length)}
                      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D9C6A2] text-[13px] font-semibold text-[var(--gold-primary)] hover:bg-[var(--bg-tint)]"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.4} />
                      {W.add.button}
                    </button>
                  )
                )}
              </div>
            </>
          ) : (
            <ThemePanel
              program={program}
              pal={pal}
              seasonInfo={seasonInfo}
              onChangeProgram={onChangeProgram}
              slotNames={slotNames}
              bgUrlMap={bgUrlMap}
              uploadingSlot={uploadingSlot}
              savedSlotNotice={savedSlotNotice}
              onFile={(slot, file) => void handleFileForSlot(slot, file)}
              onLibrary={(slot) => void handleOpenLibraryAi(slot)}
              onPrompt={(slot) => void handleOpenPromptAi(slot)}
              onSaveToLibrary={(slot) => void handleSaveToLibrary(slot)}
              onClear={(slot) => void handleClearSlot(slot)}
              onAddSlot={() => setExtraCount((c) => c + 1)}
              onRemoveLastSlot={() => setExtraCount((c) => Math.max(1, c - 1))}
            />
          )}
        </section>

        {/* Cột phải: Xem trước + Kiểm tra */}
        <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <PreviewPanel
            program={program}
            slides={slides}
            groups={groups}
            activeIdx={activeIdx}
            onSelect={setSelectedSlideIdx}
          />
          <CheckPanel
            itemCount={program.items.length}
            missingNames={missingIdx.map(itemName)}
            hasAnyBg={availableBgUrls.length > 0}
            buildError={buildError}
            pptxUrl={pptxUrl}
            zipUrl={zipUrl}
            missingReport={detail.missingReport}
            logText={logText}
            logOpen={logOpen}
            onToggleLog={() => setLogOpen((o) => !o)}
            onFixMissing={showMissing}
            onRelookup={hasDb ? () => void handleReLookupAll() : undefined}
            busyLookup={busyLookup}
            onPickBg={() => setTab("theme")}
          />
        </section>
      </main>

      {/* Thông tin buổi lễ */}
      {showMeta && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-heading-classic text-lg font-bold sm:text-xl">{W.metaModalTitle}</h3>
              <button type="button" onClick={() => void closeMeta()} className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 overflow-y-auto sm:grid-cols-2">
              <div>
                <label className={FIELD_LABEL}>{VI.stage2.fieldType}</label>
                <select
                  value={program.type}
                  onChange={(e) => onChangeProgram({ ...program, type: e.target.value as ProgramType })}
                  className={FIELD_INPUT}
                >
                  <option value="tho-phuong">{VI.stage2.typeWorship}</option>
                  <option value="truyen-giang">{VI.stage2.typeEvangelism}</option>
                </select>
              </div>
              <div>
                <label className={FIELD_LABEL}>{VI.stage2.fieldDate}</label>
                <input
                  type="date"
                  value={program.date || ""}
                  onChange={(e) => onChangeProgram({ ...program, date: e.target.value })}
                  className={FIELD_INPUT}
                />
              </div>
              {(
                [
                  ["title", VI.stage2.fieldTitle],
                  ["theme", VI.stage2.fieldTheme],
                  ["reading", VI.stage2.fieldReading],
                  ["keyVerseRef", VI.stage2.fieldKeyVerse],
                  ["speaker", VI.stage2.fieldSpeaker],
                  ["host", VI.stage2.fieldHost],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className={key === "title" ? "sm:col-span-2" : ""}>
                  <label className={FIELD_LABEL}>{label}</label>
                  {key === "reading" ? (
                    <>
                      <BibleRefInput
                        value={metaReading}
                        onChange={setMetaReading}
                        hasDb={hasDb}
                        placeholder={VI.stage1.info.fields.reading.placeholder}
                        className={FIELD_INPUT}
                      />
                      <p className="mt-1 text-[11.5px] text-[var(--text-muted)]">{VI.stage2.fieldReadingHint}</p>
                    </>
                  ) : key === "keyVerseRef" ? (
                    <BibleRefInput
                      value={program.keyVerseRef || ""}
                      onChange={(v) => onChangeProgram({ ...program, keyVerseRef: v })}
                      relatedRef={metaReading}
                      hasDb={hasDb}
                      placeholder={VI.stage1.info.fields.keyVerse.placeholder}
                      className={FIELD_INPUT}
                    />
                  ) : (
                    <input
                      type="text"
                      value={program[key] || ""}
                      onChange={(e) => onChangeProgram({ ...program, [key]: e.target.value })}
                      className={FIELD_INPUT}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => void closeMeta()}
                className="rounded-[10px] bg-[var(--gold-primary)] px-5 py-2 text-sm font-semibold text-[var(--on-gold)] hover:bg-[var(--gold-hover)]"
              >
                {W.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline content editor modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-heading-classic text-lg font-bold sm:text-xl">
                  {editingItem.title}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  Nội dung dán tay luôn được ưu tiên và không bị CSDL ghi đè.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingIdx(null)}
                className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 overflow-y-auto pr-1">
              {editingItem.kind === "song" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Nhãn (vd: Thánh ca 52)</label>
                    <input
                      type="text"
                      value={draftLabel}
                      onChange={(e) => setDraftLabel(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Người trình bày</label>
                    <input
                      type="text"
                      value={draftPerformer}
                      onChange={(e) => setDraftPerformer(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              {editingItem.kind === "scripture" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Tham chiếu Kinh Thánh</label>
                    <input
                      type="text"
                      value={draftRef}
                      onChange={(e) => setDraftRef(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Bản dịch</label>
                    <input
                      type="text"
                      value={draftVersion}
                      onChange={(e) => setDraftVersion(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <textarea
                rows={10}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder="Dán lời bài hát, câu Kinh Thánh hoặc thông báo..."
                className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3 font-mono text-xs leading-relaxed"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDraftText(fixDivineNames(draftText))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-warm)] px-3 py-2 text-xs font-semibold hover:bg-[var(--bg-subtle)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                Chuẩn hóa Danh xưng HOA
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingIdx(null)}
                  className="rounded-xl border border-[var(--border-warm)] px-4 py-2 text-sm font-semibold"
                >
                  {VI.stage2.cancelBtn}
                </button>
                <button
                  type="button"
                  onClick={saveEditor}
                  className="rounded-xl bg-[var(--gold-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--gold-hover)]"
                >
                  {VI.stage2.saveBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Library Recommendation Modal */}
      <LibraryRecommendModal
        open={libModalSlot !== null}
        loading={libModalLoading}
        slotLabel={libModalSlot ? (slotIndexFromName(libModalSlot) === 0 ? W.mainSlot : fmt(W.extraSlot, { n: slotIndexFromName(libModalSlot) })) : ""}
        items={libModalItems}
        onClose={() => setLibModalSlot(null)}
        onSelect={handleSelectLibraryBg}
        onAdd={handleAddToLibrary}
      />

      {/* AI Image Prompt Modal */}
      <PromptModal
        open={promptModalSlot !== null}
        loading={promptModalLoading}
        slotLabel={promptModalSlot === "background.png" ? VI.stage2.mainBgTitle : `${VI.stage2.extraBgTitle} (${promptModalSlot || ""})`}
        data={promptModalData}
        program={program}
        onChangeProgram={onChangeProgram}
        onGenerate={() => void handleGeneratePrompt()}
        onClose={() => setPromptModalSlot(null)}
      />
    </div>
  );
}
