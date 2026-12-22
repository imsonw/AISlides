import { useEffect, useRef, useState } from "react";
import { X, Sparkles, Copy, Check, Loader2, Plus } from "lucide-react";
import { VI, fmt } from "../i18n/vi";
import type { BackgroundPromptResult, LibraryBackground, Program, SeasonInfo } from "../types";
import { detectSeasons, withAccessCodeUrl } from "../services/api";

interface LibraryModalProps {
  open: boolean;
  loading: boolean;
  slotLabel: string;
  items: LibraryBackground[];
  onClose: () => void;
  onSelect: (item: LibraryBackground, applyPalette: boolean) => void;
  /** Thêm ảnh vào thư viện ngay trong modal; trả về lỗi (nếu có) cho từng ảnh. */
  onAdd: (file: File, category: string) => Promise<string | null>;
}

const L = VI.library;

/** Thư viện ảnh nền: mở tức thì (không gọi AI), bấm ảnh để dùng, thêm ảnh ngay tại chỗ. */
export function LibraryRecommendModal({ open, loading, slotLabel, items, onClose, onSelect, onAdd }: LibraryModalProps) {
  const [filter, setFilter] = useState<string>("all");
  const [withPalette, setWithPalette] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  if (!open) return null;

  const groupOf = (it: LibraryBackground) => (it.source === "program" ? "program" : it.category);
  const groups = [...new Set(items.map(groupOf))];
  const shown = filter === "all" ? items : items.filter((it) => groupOf(it) === filter);
  const labelOf = (g: string) => (L.groups as Record<string, string>)[g] || g;
  // ảnh mới vào nhóm đang lọc (nếu là thư mục), mặc định "chu-de"
  const addCategory = filter !== "all" && filter !== "program" ? filter : "chu-de";

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setAdding(true);
    setNotice(null);
    let ok = 0;
    const errs: string[] = [];
    for (const f of Array.from(files)) {
      const err = await onAdd(f, addCategory);
      if (err) errs.push(`${f.name}: ${err}`);
      else ok++;
    }
    setAdding(false);
    setNotice(errs.length ? { ok: false, text: [ok ? fmt(L.added, { n: ok }) : "", ...errs].filter(Boolean).join(" · ") } : { ok: true, text: fmt(L.added, { n: ok }) });
  };

  const chip = (on: boolean) =>
    `h-8 shrink-0 rounded-full border px-3 text-[12.5px] font-semibold ${
      on ? "border-[var(--gold-primary)] bg-[var(--gold-soft)] text-[var(--gold-ink)]" : "border-[var(--border-warm)] text-[var(--text-muted)] hover:text-[var(--text-ink)]"
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col gap-3 rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-5"
      >
        <div className="flex items-center gap-3">
          <h3 className="text-base font-bold">{L.title}</h3>
          <span className="truncate text-[12.5px] text-[var(--text-muted)]">{slotLabel}</span>
          <button type="button" onClick={onClose} aria-label={L.close} className="ml-auto rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button type="button" className={chip(filter === "all")} onClick={() => setFilter("all")}>
            {L.all} · {items.length}
          </button>
          {groups.map((g) => (
            <button key={g} type="button" className={chip(filter === g)} onClick={() => setFilter(g)}>
              {labelOf(g)}
            </button>
          ))}
          <label className="ml-auto flex shrink-0 cursor-pointer items-center gap-1.5 pl-2 text-[12px] text-[var(--text-body)]">
            <input type="checkbox" checked={withPalette} onChange={(e) => setWithPalette(e.target.checked)} className="h-4 w-4 accent-[var(--gold-primary)]" />
            {L.withPalette}
          </label>
        </div>

        {notice && (
          <p className={`text-[12.5px] ${notice.ok ? "text-[var(--ok-text)]" : "text-[var(--warn-text)]"}`}>{notice.text}</p>
        )}

        <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
          <input ref={fileRef} type="file" accept="image/*,.heic,.heif" multiple className="hidden" onChange={(e) => { void handleFiles(e.target.files); e.target.value = ""; }} />
          <button
            type="button"
            disabled={adding}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); void handleFiles(e.dataTransfer.files); }}
            className="flex aspect-video flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[var(--border-warm)] text-[var(--gold-primary)] hover:border-[var(--gold-primary)] disabled:opacity-60"
          >
            {adding ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
            <span className="text-[12.5px] font-semibold">{adding ? L.adding : L.add}</span>
            <span className="text-[10.5px] text-[var(--text-muted)]">{fmt(L.addTo, { group: labelOf(addCategory) })}</span>
          </button>
          {loading
            ? Array.from({ length: 5 }, (_, i) => <span key={i} className="aspect-video animate-pulse rounded-xl bg-[var(--bg-subtle)]" />)
            : shown.map((item) => (
                <button
                  key={item.relKey}
                  type="button"
                  title={item.sourceTheme || item.mood || item.name}
                  onClick={() => onSelect(item, withPalette)}
                  className="group relative aspect-video overflow-hidden rounded-xl border border-[var(--border-warm)] hover:ring-2 hover:ring-[var(--gold-primary)]"
                >
                  <img src={withAccessCodeUrl(item.url)} alt={item.name} loading="lazy" className="h-full w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1 text-left text-[11px] font-medium text-white">
                    {item.sourceTheme || labelOf(groupOf(item))}
                  </span>
                </button>
              ))}
        </div>
        {!loading && items.length === 0 && <p className="text-center text-[12.5px] text-[var(--text-muted)]">{L.empty}</p>}
      </div>
    </div>
  );
}

interface PromptModalProps {
  open: boolean;
  loading: boolean;
  slotLabel: string;
  data: BackgroundPromptResult | null;
  program: Program;
  onChangeProgram: (p: Program) => void;
  /** Tạo prompt với dịp + ý thêm đang chọn (lưu trong program.season / program.imageNote). */
  onGenerate: () => void;
  onClose: () => void;
}

/** Prompt vẽ ảnh nền bằng AI: chọn Dịp (tự nhận theo ngày + chủ đề) và ý thêm trước, rồi mới tạo prompt. */
export function PromptModal({
  open,
  loading,
  slotLabel,
  data,
  program,
  onChangeProgram,
  onGenerate,
  onClose,
}: PromptModalProps) {
  const W = VI.ws;
  const [copied, setCopied] = useState(false);
  const [seasonInfo, setSeasonInfo] = useState<SeasonInfo | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    detectSeasons(program).then((r) => alive && setSeasonInfo(r)).catch(() => {});
    return () => {
      alive = false;
    };
    // chỉ nhận diện lại khi mở popup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const seasonPick = program.season || "auto";
  const detectedName = seasonInfo?.seasons.find((x) => x.id === seasonInfo.detected?.id)?.name;
  const chip = (on: boolean) =>
    `h-8 rounded-full border px-3 text-[12.5px] font-medium ${
      on
        ? "border-[var(--gold-primary)] bg-[var(--gold-primary)] text-white"
        : "border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--text-body)] hover:border-[var(--gold-primary)]"
    }`;

  const handleCopy = async () => {
    if (!data?.promptEn) return;
    try {
      await navigator.clipboard.writeText(data.promptEn);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-heading-classic flex items-center gap-2 text-lg font-bold sm:text-xl">
              <Sparkles className="h-5 w-5 text-[var(--gold-primary)]" />
              {VI.stage2.promptModalTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {slotLabel}
              {data?.season ? ` · ${fmt(VI.stage2.promptSeason, { name: data.season.name })}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex-1 space-y-4 overflow-y-auto pr-1">
          {/* Dịp + ý thêm: chọn trước khi tạo prompt */}
          <div className="space-y-3 rounded-xl border border-[var(--border-warm)] p-3.5">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold" title={W.seasonHint}>
                {W.seasonLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={seasonPick === "auto"} onClick={() => onChangeProgram({ ...program, season: undefined })} className={chip(seasonPick === "auto")}>
                  {detectedName ? fmt(W.seasonAutoDetected, { name: detectedName }) : W.seasonAuto}
                </button>
                {(seasonInfo?.seasons || []).map((x) => (
                  <button key={x.id} type="button" aria-pressed={seasonPick === x.id} onClick={() => onChangeProgram({ ...program, season: x.id })} className={chip(seasonPick === x.id)}>
                    {x.name}
                  </button>
                ))}
                <button type="button" aria-pressed={seasonPick === "none"} onClick={() => onChangeProgram({ ...program, season: "none" })} className={chip(seasonPick === "none")}>
                  {W.seasonNone}
                </button>
              </div>
              <p className="text-[11.5px] text-[var(--text-muted)]">{W.seasonHint}</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold">{W.imageNoteLabel}</span>
              <input
                type="text"
                value={program.imageNote || ""}
                onChange={(e) => onChangeProgram({ ...program, imageNote: e.target.value || undefined })}
                placeholder={W.imageNotePlaceholder}
                className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-2.5 text-[13px]"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              {!data && !loading ? <p className="text-[11.5px] text-[var(--text-muted)]">{W.promptSetupHint}</p> : <span />}
              <button
                type="button"
                disabled={loading}
                onClick={onGenerate}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--gold-primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--gold-hover)] disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {data ? W.promptRegenerate : W.promptGenerate}
              </button>
            </div>
          </div>
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-sm text-[var(--text-muted)]">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--gold-primary)]" />
              <span>{VI.stage2.promptLoading}</span>
            </div>
          ) : data ? (
            <>
              <div className="rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3.5">
                <p className="text-xs font-bold text-[var(--gold-primary)]">{VI.stage2.ideaLabel}</p>
                <p className="mt-1 text-sm leading-relaxed">{data.ideaVi}</p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold">{VI.stage2.promptLabel}</p>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--gold-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--gold-hover)]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? VI.stage2.copiedPromptBtn : VI.stage2.copyPromptBtn}
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={data.promptEn}
                  className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3 font-mono text-xs leading-relaxed"
                />
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
