import { useState, useMemo } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Database,
  Download,
  Edit3,
  Hammer,
  ImagePlus,
  Library,
  Loader2,
  Package,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { VI } from "../i18n/vi";
import { DEFAULT_PALETTE, PALETTE_PRESETS } from "../data/defaults";
import type {
  BackgroundPromptResult,
  ItemKind,
  LibraryBackground,
  LibraryItem,
  Program,
  ProgramDetail,
  ProgramItem,
  ProgramType,
  ScriptureVerse,
  SermonPoint,
  SlideDesign,
} from "../types";
import {
  estimateItemSlides,
  fixDivineNames,
  getItemSourceStatus,
  lyricsToEditableText,
  parseScriptureText,
  parseSongText,
  versesToEditableText,
} from "../utils/parser";
import { buildPreviewSlides } from "../utils/slideModel";
import * as api from "../services/api";
import { SlideCanvas } from "./SlideCanvas";
import { DebugLogPanel } from "./DebugLogPanel";
import { LibraryRecommendModal, PromptModal } from "./BackgroundModals";

interface Props {
  detail: ProgramDetail;
  program: Program;
  libraryItems: LibraryItem[];
  church: { denomination: string; branch: string; address: string };
  hasDb: boolean;
  logText: string;
  onChangeProgram: (next: Program) => void;
  onUpdateDetail: (next: ProgramDetail) => void;
}

const BIBLE_VERSIONS = [
  "Bản Truyền Thống 1925",
  "Bản Truyền Thống Hiệu Đính",
  "Bản Dịch Mới",
  "Bản Phổ Thông",
];

function slotNameAt(index: number): string {
  return index === 0 ? "background.png" : `background-${index + 1}.png`;
}

function slotIndexFromName(name: string): number {
  if (name === "background.png") return 0;
  const m = /^background-(\d+)\.png$/i.exec(name);
  return m ? Math.max(1, parseInt(m[1], 10) - 1) : 0;
}

export function Stage2Workspace({
  detail,
  program,
  libraryItems,
  church,
  hasDb,
  logText,
  onChangeProgram,
  onUpdateDetail,
}: Props) {
  // Khối A state
  const [showMeta, setShowMeta] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftRef, setDraftRef] = useState("");
  const [draftVersion, setDraftVersion] = useState("Bản Truyền Thống 1925");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftPerformer, setDraftPerformer] = useState("");

  const [dbModalIdx, setDbModalIdx] = useState<number | null>(null);
  const [dbQuery, setDbQuery] = useState("");
  const [dbResults, setDbResults] = useState<Array<Record<string, unknown>>>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [busyLookup, setBusyLookup] = useState(false);

  // Khối B state: dynamic background slots
  const initialMaxIdx = Math.max(
    1,
    ...(detail.bgFiles || []).map((f) => slotIndexFromName(f))
  );
  const [extraCount, setExtraCount] = useState(initialMaxIdx); // index 0 = main, 1..extraCount = extra
  const [bgBust, setBgBust] = useState(0);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [savedSlotNotice, setSavedSlotNotice] = useState<string | null>(null);

  const [libModalSlot, setLibModalSlot] = useState<string | null>(null);
  const [libModalLoading, setLibModalLoading] = useState(false);
  const [libModalItems, setLibModalItems] = useState<LibraryBackground[]>([]);

  const [promptModalSlot, setPromptModalSlot] = useState<string | null>(null);
  const [promptModalLoading, setPromptModalLoading] = useState(false);
  const [promptModalData, setPromptModalData] = useState<BackgroundPromptResult | null>(null);

  // Khối C state: build, preview, swipe
  const [busyBuild, setBusyBuild] = useState(false);
  const [buildError, setBuildError] = useState("");
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const statuses = useMemo(
    () => program.items.map((it) => getItemSourceStatus(it, libraryItems)),
    [program.items, libraryItems]
  );
  const missingCount = statuses.filter((s) => s.source === "missing").length;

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
    () => buildPreviewSlides(program, libraryItems, availableBgUrls, church),
    [program, libraryItems, availableBgUrls, church]
  );
  const activeSlide = slides[Math.min(selectedSlideIdx, Math.max(0, slides.length - 1))];

  // ---- Khối A helpers ----
  const updateItem = (idx: number, patch: Partial<ProgramItem>) => {
    const items = program.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    onChangeProgram({ ...program, items });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= program.items.length) return;
    const items = [...program.items];
    const [picked] = items.splice(idx, 1);
    items.splice(target, 0, picked);
    onChangeProgram({ ...program, items });
  };

  const removeItem = (idx: number) => {
    onChangeProgram({ ...program, items: program.items.filter((_, i) => i !== idx) });
  };

  const addItem = () => {
    const nextN = program.items.reduce((m, it) => (it.n && it.n > m ? it.n : m), 0) + 1;
    onChangeProgram({
      ...program,
      items: [...program.items, { n: nextN, kind: "item", title: "Mục mới" }],
    });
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
      else if (it.text) setDraftText(it.text);
      else {
        const lib = it.content ? libraryItems.find((l) => l.id === it.content) : undefined;
        setDraftText(lib && !lib.isMissing ? lib.body : "");
      }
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

  const handleQuickBibleVersion = async (idx: number, version: string) => {
    const it = program.items[idx];
    const nextItems = program.items.map((x, i) => (i === idx ? { ...x, version } : x));
    const nextProg = { ...program, items: nextItems };
    onChangeProgram(nextProg);

    if (hasDb && it.ref) {
      setBusyLookup(true);
      try {
        await api.saveProgram(detail.id, nextProg);
        const res = await api.lookupDbForProgram(detail.id, {
          only: it.ref,
          ban: version,
          override: true,
          autoImport: true,
        });
        onUpdateDetail(res.detail);
        onChangeProgram(res.detail.program);
      } finally {
        setBusyLookup(false);
      }
    }
  };

  const openDbSearch = async (idx: number) => {
    const it = program.items[idx];
    const q = it.kind === "reading" ? "12" : it.number || it.title || "";
    setDbModalIdx(idx);
    setDbQuery(q);
    await runDbSearch(it.kind === "reading" ? "doidap" : "song", q);
  };

  const runDbSearch = async (type: "song" | "doidap", q: string) => {
    setDbLoading(true);
    try {
      const res = await api.searchDb(type, q);
      setDbResults(res.results || []);
    } finally {
      setDbLoading(false);
    }
  };

  const applyDbRow = (row: Record<string, unknown>) => {
    if (dbModalIdx === null) return;
    const it = program.items[dbModalIdx];
    if (it.kind === "song") {
      const parsed = parseSongText(String(row.Loi || ""));
      const so = Number(row.So || 0);
      const cat = Number(row.cat || 1);
      updateItem(dbModalIdx, {
        title: String(row.Ten || it.title),
        label: cat === 1 && so ? `Thánh ca ${so}` : it.label,
        ...(cat === 1 && so ? { number: String(so).padStart(3, "0") } : {}),
        lyrics: parsed.lyrics,
        _source: "db",
        _dbInfo: `${String(row.TheLoai || "Thánh ca")} ${so}`,
      });
    }
    setDbModalIdx(null);
  };

  // ---- Khối B helpers ----
  const handleFileForSlot = async (slot: string, file: File | undefined) => {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const dataUrl = await api.fileToBase64(file);
      const updated = await api.uploadProgramBackground(detail.id, slot, dataUrl, file.name);
      onUpdateDetail(updated);
      setBgBust((b) => b + 1);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleClearSlot = async (slot: string) => {
    const updated = await api.removeProgramBackground(detail.id, slot);
    onUpdateDetail(updated);
    setBgBust((b) => b + 1);
  };

  const handleOpenLibraryAi = async (slot: string) => {
    setLibModalSlot(slot);
    setLibModalLoading(true);
    setLibModalItems([]);
    try {
      const items = await api.recommendBackgrounds({
        theme: program.theme || program.title || "",
        slotIndex: slotIndexFromName(slot),
        programId: detail.id,
        limit: 6,
      });
      setLibModalItems(items);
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

  const handleOpenPromptAi = async (slot: string) => {
    setPromptModalSlot(slot);
    setPromptModalLoading(true);
    setPromptModalData(null);
    try {
      const res = await api.generateBackgroundPrompt({
        program,
        programId: detail.id,
        slotIndex: slotIndexFromName(slot),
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
      });
      setSavedSlotNotice(slot);
      setTimeout(() => setSavedSlotNotice(null), 2500);
    } finally {
      setUploadingSlot(null);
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
        setBuildError("Kiểm tra bố cục phát hiện lỗi — xem Nhật ký xử lý hoặc thieu.txt bên dưới.");
      }
    } catch (err) {
      setBuildError((err as Error).message);
    } finally {
      setBusyBuild(false);
    }
  };

  const editingItem = editingIdx !== null ? program.items[editingIdx] : null;
  const dbTargetItem = dbModalIdx !== null ? program.items[dbModalIdx] : null;
  const pal = { ...DEFAULT_PALETTE, ...(program.palette || {}) };

  return (
    <div className="space-y-6">
      {/* KHỐI A: Khung Chương trình chuẩn */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading-classic text-xl font-bold sm:text-2xl">
              {VI.stage2.blockATitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)] sm:text-sm">
              {VI.stage2.blockASub}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasDb && (
              <button
                type="button"
                disabled={busyLookup}
                onClick={handleReLookupAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gold-primary)] bg-[var(--gold-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--gold-primary)] hover:opacity-90 disabled:opacity-50"
              >
                {busyLookup ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Database className="h-3.5 w-3.5" />}
                {VI.stage2.reLookupAll}
              </button>
            )}
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--gold-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--gold-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              {VI.stage2.addItem}
            </button>
          </div>
        </div>

        {/* Ceremony Metadata bar (collapsible for clean mobile view) */}
        <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)]">
          <button
            type="button"
            onClick={() => setShowMeta((s) => !s)}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[var(--gold-primary)]">{VI.stage2.metaToggle}:</span>
              <span className="font-bold">{program.theme || program.title}</span>
              {program.keyVerseRef && <span className="text-[var(--text-muted)]">· {program.keyVerseRef}</span>}
              {program.speaker && <span className="text-[var(--text-muted)]">· {program.speaker}</span>}
            </div>
            {showMeta ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
          </button>

          {showMeta && (
            <div className="grid gap-3 border-t border-[var(--border-warm)] p-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldType}
                </label>
                <select
                  value={program.type}
                  onChange={(e) => onChangeProgram({ ...program, type: e.target.value as ProgramType })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                >
                  <option value="tho-phuong">{VI.stage2.typeWorship}</option>
                  <option value="truyen-giang">{VI.stage2.typeEvangelism}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  Style thiết kế
                </label>
                <select
                  value={program.design || "co-dien"}
                  onChange={(e) => onChangeProgram({ ...program, design: e.target.value as SlideDesign })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                >
                  <option value="co-dien">Cổ điển</option>
                  <option value="hien-dai">Hiện đại</option>
                  <option value="pha-cach">Phá cách</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldDate}
                </label>
                <input
                  type="date"
                  value={program.date || ""}
                  onChange={(e) => onChangeProgram({ ...program, date: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldTitle}
                </label>
                <input
                  type="text"
                  value={program.title || ""}
                  onChange={(e) => onChangeProgram({ ...program, title: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldKeyVerse}
                </label>
                <input
                  type="text"
                  value={program.keyVerseRef || ""}
                  onChange={(e) => onChangeProgram({ ...program, keyVerseRef: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldTheme}
                </label>
                <input
                  type="text"
                  value={program.theme || ""}
                  onChange={(e) => onChangeProgram({ ...program, theme: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldSpeaker}
                </label>
                <input
                  type="text"
                  value={program.speaker || ""}
                  onChange={(e) => onChangeProgram({ ...program, speaker: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[var(--text-muted)]">
                  {VI.stage2.fieldHost}
                </label>
                <input
                  type="text"
                  value={program.host || ""}
                  onChange={(e) => onChangeProgram({ ...program, host: e.target.value })}
                  className="w-full rounded-lg border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
          )}
        </div>

        {/* Summary pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-[var(--bg-subtle)] px-3 py-1">
            {program.items.length} Mục · ~{slides.length} slide
          </span>
          {missingCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {missingCount} mục còn thiếu nội dung
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Đủ nội dung
            </span>
          )}
        </div>

        {/* Items list */}
        <div className="divide-y divide-[var(--border-warm)] overflow-hidden rounded-xl border border-[var(--border-warm)]">
          {program.items.map((it, idx) => {
            const st = statuses[idx];
            const est = estimateItemSlides(it);
            return (
              <div
                key={idx}
                className="flex flex-col gap-2.5 bg-[var(--bg-paper)] p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-[var(--bg-subtle)] px-1.5 text-xs font-bold">
                      {it.n ?? idx + 1}
                    </span>

                    <input
                      type="text"
                      value={it.title}
                      onChange={(e) => updateItem(idx, { title: e.target.value })}
                      className="min-w-[160px] flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-bold hover:border-[var(--border-warm)] focus:border-[var(--gold-primary)] focus:bg-[var(--bg-cream)] focus:outline-none"
                    />

                    {/* Source status badge */}
                    {st.source === "missing" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                        <AlertTriangle className="h-3 w-3" />
                        {VI.stage2.statusMissing}
                      </span>
                    ) : st.source === "db" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {VI.stage2.statusDb}
                      </span>
                    ) : st.source === "manual" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {VI.stage2.statusManual}
                      </span>
                    ) : st.source === "library" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--gold-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--gold-primary)]">
                        {VI.stage2.statusLibrary}
                      </span>
                    ) : st.source === "titleOnly" ? (
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        {VI.stage2.statusTitleOnly}
                      </span>
                    ) : (
                      <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        {VI.stage2.statusItem}
                      </span>
                    )}
                  </div>

                  {/* Quick controls row */}
                  <div className="flex flex-wrap items-center gap-2 pl-8 text-xs text-[var(--text-muted)]">
                    <select
                      value={it.kind}
                      onChange={(e) => updateItem(idx, { kind: e.target.value as ItemKind })}
                      className="rounded-md border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-ink)]"
                    >
                      <option value="item">Slide tựa</option>
                      <option value="song">Bài hát</option>
                      <option value="scripture">Kinh Thánh</option>
                      <option value="reading">Đọc đối đáp / Tín điều</option>
                      <option value="sermon">Bài giảng</option>
                      <option value="announcements">Thông báo</option>
                      <option value="closing">Slide kết</option>
                    </select>

                    <span>· {st.summary}</span>
                    <span>· ~{est} slide</span>

                    {(it.kind === "song" || it.kind === "reading" || it.kind === "scripture") && (
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[var(--text-ink)]">
                        <input
                          type="checkbox"
                          checked={Boolean(it.titleOnly)}
                          onChange={(e) => updateItem(idx, { titleOnly: e.target.checked })}
                        />
                        <span>{VI.stage2.titleOnlyCheck}</span>
                      </label>
                    )}

                    {it.kind === "scripture" && !it.titleOnly && (
                      <select
                        value={it.version || "Bản Truyền Thống 1925"}
                        onChange={(e) => handleQuickBibleVersion(idx, e.target.value)}
                        className="rounded-md border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2 py-0.5 text-[11px] text-[var(--text-ink)]"
                      >
                        {BIBLE_VERSIONS.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center justify-end gap-1 pl-8 sm:pl-0">
                  {it.kind === "song" && hasDb && !it.titleOnly && (
                    <button
                      type="button"
                      onClick={() => openDbSearch(idx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--gold-primary)]"
                    >
                      <Search className="h-3 w-3 text-[var(--gold-primary)]" />
                      {VI.stage2.quickSongChange}
                    </button>
                  )}

                  {it.kind !== "item" && !it.titleOnly && (
                    <button
                      type="button"
                      onClick={() => openEditor(idx)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        st.source === "missing"
                          ? "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                          : "border-[var(--border-warm)] bg-[var(--bg-cream)] hover:border-[var(--gold-primary)]"
                      }`}
                    >
                      <Edit3 className="h-3 w-3" />
                      {VI.stage2.editBtn}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => moveItem(idx, -1)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                    title="Lên"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveItem(idx, 1)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                    title="Xuống"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                    title="Xóa"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* KHỐI B: Background Chủ đề & Background Phụ */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading-classic text-xl font-bold sm:text-2xl">
              {VI.stage2.blockBTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)] sm:text-sm">
              {VI.stage2.blockBSub}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setExtraCount((c) => c + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gold-primary)] bg-[var(--gold-soft)] px-3.5 py-2 text-xs font-bold text-[var(--gold-primary)] hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            {VI.stage2.addExtraBgBtn}
          </button>
        </div>

        {/* Palette quick strip */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3.5 py-2.5 text-xs">
          <span className="font-bold">{VI.stage2.paletteTitle}:</span>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">{VI.stage2.accentLabel}</span>
            <input
              type="color"
              value={`#${pal.accent}`}
              onChange={(e) =>
                onChangeProgram({
                  ...program,
                  palette: { ...pal, accent: e.target.value.slice(1).toUpperCase() },
                })
              }
              className="h-6 w-8 cursor-pointer rounded border border-[var(--border-warm)]"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[var(--text-muted)]">{VI.stage2.baseLabel}</span>
            <input
              type="color"
              value={`#${pal.base}`}
              onChange={(e) =>
                onChangeProgram({
                  ...program,
                  palette: { ...pal, base: e.target.value.slice(1).toUpperCase() },
                })
              }
              className="h-6 w-8 cursor-pointer rounded border border-[var(--border-warm)]"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {PALETTE_PRESETS.map((pr) => (
              <button
                key={pr.name}
                type="button"
                onClick={() =>
                  onChangeProgram({
                    ...program,
                    palette: { ...pal, accent: pr.accent, base: pr.base },
                  })
                }
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2 py-0.5 text-[11px] hover:border-[var(--gold-primary)]"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: `#${pr.accent}` }}
                />
                {pr.name}
              </button>
            ))}
          </div>
        </div>

        {/* Background slots */}
        <div className="grid gap-4 md:grid-cols-2">
          {slotNames.map((slot, idx) => {
            const isMain = idx === 0;
            const imgUrl = bgUrlMap[slot];
            const isBusy = uploadingSlot === slot;
            const inputId = `bg-upload-${slot}`;

            return (
              <div
                key={slot}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFileForSlot(slot, e.dataTransfer.files?.[0]);
                }}
                className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 ${
                  isMain
                    ? "border-[var(--gold-primary)]/50 bg-[var(--bg-cream)] md:col-span-2"
                    : "border-[var(--border-warm)] bg-[var(--bg-cream)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    {isMain ? VI.stage2.mainBgTitle : `${VI.stage2.extraBgTitle} (${slot})`}
                  </p>
                  {!isMain && idx === extraCount && extraCount > 1 && !imgUrl && (
                    <button
                      type="button"
                      onClick={() => setExtraCount((c) => Math.max(1, c - 1))}
                      className="text-xs font-medium text-[var(--text-muted)] hover:text-red-600"
                    >
                      {VI.stage2.removeSlotBtn}
                    </button>
                  )}
                </div>

                <div className={`grid gap-4 ${isMain ? "sm:grid-cols-[260px_1fr]" : ""}`}>
                  {/* Preview / Drop area */}
                  <label
                    htmlFor={inputId}
                    className="relative flex aspect-video cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[var(--border-warm)] bg-[var(--bg-paper)] transition hover:border-[var(--gold-primary)]"
                  >
                    <input
                      id={inputId}
                      type="file"
                      accept="image/*,.heic,.heif"
                      className="hidden"
                      onChange={(e) => {
                        void handleFileForSlot(slot, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    {isBusy ? (
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--gold-primary)]" />
                    ) : imgUrl ? (
                      <img src={imgUrl} alt={slot} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex flex-col items-center gap-1 p-3 text-center text-xs text-[var(--text-muted)]">
                        <ImagePlus className="h-6 w-6 text-[var(--gold-primary)]" />
                        <span>Kéo thả hoặc bấm để chọn / chụp ảnh</span>
                      </div>
                    )}
                  </label>

                  {/* Controls */}
                  <div className="flex flex-col justify-between gap-2.5">
                    {isMain && (
                      <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-2.5 text-xs font-medium">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={Boolean(program.openingHasText)}
                          onChange={(e) =>
                            onChangeProgram({ ...program, openingHasText: e.target.checked })
                          }
                        />
                        <span>{VI.stage2.openingHasTextLabel}</span>
                      </label>
                    )}

                    {/* 2 buttons beside each Background slot */}
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenLibraryAi(slot)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-paper)] px-3 py-2 text-xs font-semibold hover:border-[var(--gold-primary)]"
                      >
                        <Library className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                        {VI.stage2.libraryAiBtn}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenPromptAi(slot)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-paper)] px-3 py-2 text-xs font-semibold hover:border-[var(--gold-primary)]"
                      >
                        <Wand2 className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                        {VI.stage2.promptAiBtn}
                      </button>
                    </div>

                    {/* Upload, Save to Library, Clear */}
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor={inputId}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-semibold hover:opacity-85"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {VI.stage2.uploadImageBtn}
                      </label>

                      {imgUrl && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveToLibrary(slot)}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--gold-primary)]"
                          >
                            {savedSlotNotice === slot ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                {VI.stage2.savedToLibraryMsg}
                              </>
                            ) : (
                              <>
                                <BookmarkPlus className="h-3.5 w-3.5 text-[var(--gold-primary)]" />
                                {VI.stage2.saveToLibraryBtn}
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleClearSlot(slot)}
                            className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            {VI.stage2.clearImageBtn}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* KHỐI C: Dựng slide, Xem trước đa thiết bị & Debug Log */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading-classic text-xl font-bold sm:text-2xl">
              {VI.stage2.blockCTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)] sm:text-sm">
              {VI.stage2.blockCSub}
            </p>
          </div>
        </div>

        {/* Action bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyBuild}
            onClick={handleRebuild}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--gold-primary)] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[var(--gold-hover)] disabled:opacity-50"
          >
            {busyBuild ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hammer className="h-4 w-4" />}
            {busyBuild ? VI.stage2.buildingBtn : VI.stage2.buildBtn}
          </button>

          {detail.pptxFile && (
            <a
              href={api.withAccessCodeUrl(
                `/api/programs/${encodeURIComponent(detail.id)}/files/${encodeURIComponent(detail.pptxFile)}?download=1`
              )}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--gold-primary)] bg-[var(--gold-soft)] px-4 py-2.5 text-sm font-bold text-[var(--gold-primary)]"
            >
              <Download className="h-4 w-4" />
              {VI.stage2.downloadPptx}
            </a>
          )}

          {detail.zipFile && (
            <a
              href={api.withAccessCodeUrl(
                `/api/programs/${encodeURIComponent(detail.id)}/files/${encodeURIComponent(detail.zipFile)}?download=1`
              )}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-4 py-2.5 text-sm font-bold hover:border-[var(--gold-primary)]"
            >
              <Package className="h-4 w-4 text-[var(--gold-primary)]" />
              {VI.stage2.downloadZip}
            </a>
          )}
        </div>

        {buildError && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {buildError}
          </div>
        )}

        {/* Responsive SlideCanvas 16:9 preview (touch swipe + buttons) */}
        {activeSlide && (
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[var(--text-muted)]">
              {VI.stage2.previewTitle}
            </p>
            <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
              <div className="space-y-2.5">
                <div
                  onTouchStart={(e) => setTouchStartX(e.changedTouches[0]?.clientX ?? null)}
                  onTouchEnd={(e) => {
                    if (touchStartX === null) return;
                    const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX;
                    if (dx < -40) setSelectedSlideIdx((i) => Math.min(slides.length - 1, i + 1));
                    if (dx > 40) setSelectedSlideIdx((i) => Math.max(0, i - 1));
                    setTouchStartX(null);
                  }}
                >
                  <SlideCanvas slide={activeSlide} palette={program.palette} />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2">
                  <button
                    type="button"
                    disabled={selectedSlideIdx <= 0}
                    onClick={() => setSelectedSlideIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Trước
                  </button>
                  <span className="text-xs font-bold">
                    {VI.stage2.slideLabel} {selectedSlideIdx + 1} / {slides.length}
                  </span>
                  <button
                    type="button"
                    disabled={selectedSlideIdx >= slides.length - 1}
                    onClick={() => setSelectedSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold hover:bg-[var(--bg-subtle)] disabled:opacity-40"
                  >
                    Sau
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3 text-xs">
                  <span className="font-bold text-[var(--text-muted)]">
                    {VI.stage2.notesLabel}:{" "}
                  </span>
                  <span>{activeSlide.notes}</span>
                </div>
              </div>

              {/* Slide list (horizontal strip on mobile, vertical on lg+) */}
              <div className="flex gap-2 overflow-x-auto rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-2.5 lg:max-h-[460px] lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto">
                {slides.map((sl, i) => (
                  <button
                    key={sl.index}
                    type="button"
                    onClick={() => setSelectedSlideIdx(i)}
                    className={`min-w-[140px] shrink-0 rounded-xl border p-2 text-left transition lg:w-full ${
                      i === selectedSlideIdx
                        ? "border-[var(--gold-primary)] bg-[var(--gold-soft)]"
                        : "border-transparent bg-[var(--bg-paper)] hover:bg-[var(--bg-subtle)]"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Slide {sl.index}</span>
                      {sl.isMissing && <span className="text-amber-600">⚠️</span>}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                      {sl.title || sl.header || sl.notes}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {detail.missingReport && (
          <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3.5">
            <p className="mb-1.5 text-xs font-bold">{VI.stage2.missingReportTitle}</p>
            <pre className="max-h-44 overflow-auto text-xs whitespace-pre-wrap text-[var(--text-muted)]">
              {detail.missingReport}
            </pre>
          </div>
        )}

        {/* Collapsible real-time Debug Log */}
        <DebugLogPanel logText={logText} defaultOpen={false} />
      </section>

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

      {/* DB search modal for changing hymn */}
      {dbTargetItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading-classic text-lg font-bold sm:text-xl">
                Đổi bài từ CSDL (chỉ đọc)
              </h3>
              <button
                type="button"
                onClick={() => setDbModalIdx(null)}
                className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 flex gap-2">
              <input
                type="text"
                value={dbQuery}
                onChange={(e) => setDbQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runDbSearch("song", dbQuery)}
                placeholder="Nhập số bài (vd: 52) hoặc tên bài hát..."
                className="flex-1 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => runDbSearch("song", dbQuery)}
                className="rounded-xl bg-[var(--gold-primary)] px-4 py-2 text-sm font-semibold text-white"
              >
                Tìm
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-2 overflow-y-auto">
              {dbLoading ? (
                <p className="text-sm text-[var(--text-muted)]">Đang tìm trong CSDL...</p>
              ) : dbResults.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">Không tìm thấy bài phù hợp.</p>
              ) : (
                dbResults.map((r) => (
                  <div
                    key={String(r.ID)}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-warm)] p-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold">
                        {String(r.TheLoai || "Thánh Ca")} {String(r.So)} — {String(r.Ten)}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {String(r.Loi || "").replace(/<[^>]+>/g, " ").slice(0, 110)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyDbRow(r)}
                      className="shrink-0 rounded-xl bg-[var(--gold-primary)] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Chọn bài này
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI Library Recommendation Modal */}
      <LibraryRecommendModal
        open={libModalSlot !== null}
        loading={libModalLoading}
        slotLabel={libModalSlot === "background.png" ? VI.stage2.mainBgTitle : `${VI.stage2.extraBgTitle} (${libModalSlot || ""})`}
        items={libModalItems}
        onClose={() => setLibModalSlot(null)}
        onSelect={handleSelectLibraryBg}
      />

      {/* AI Image Prompt Modal */}
      <PromptModal
        open={promptModalSlot !== null}
        loading={promptModalLoading}
        slotLabel={promptModalSlot === "background.png" ? VI.stage2.mainBgTitle : `${VI.stage2.extraBgTitle} (${promptModalSlot || ""})`}
        data={promptModalData}
        onClose={() => setPromptModalSlot(null)}
        onApplyPalette={(nextPal) =>
          onChangeProgram({
            ...program,
            palette: { ...pal, accent: nextPal.accent, base: nextPal.base },
          })
        }
      />
    </div>
  );
}
