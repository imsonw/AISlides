import type { LookupNote } from "../../utils/lookupNote";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import { VI, fmt } from "../../i18n/vi";
import type { ContentSource, DbSongHit, ItemKind, ProgramItem } from "../../types";
import { SongSearch } from "./SongSearch";
import { keyVerseText } from "../../utils/keyVerse";

export const KIND_ORDER: ItemKind[] = [
  "item",
  "song",
  "scripture",
  "reading",
  "sermon",
  "announcements",
];

export const BIBLE_VERSIONS = [
  "Bản Truyền Thống 1925",
  "Bản Truyền Thống Hiệu Đính",
  "Bản Dịch Mới",
  "Bản Phổ Thông",
];

const CHIP_STYLE: Record<ContentSource, string> = {
  missing: "bg-[var(--warn-bg)] text-[var(--warn-text)]",
  none: "bg-[var(--neutral-bg)] text-[var(--neutral-text)]",
  titleOnly: "bg-[var(--neutral-bg)] text-[var(--neutral-text)]",
  manual: "bg-[var(--ok-bg)] text-[var(--ok-text)]",
  db: "bg-[var(--info-bg)] text-[var(--info-text)]",
};

const SECTION_LABEL =
  "text-[11.5px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase";

function Grip() {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" className="shrink-0 fill-[#BCA98A]" aria-hidden="true">
      {[3, 8, 13].map((y) => (
        <g key={y}>
          <circle cx="2" cy={y} r="1.4" />
          <circle cx="8" cy={y} r="1.4" />
        </g>
      ))}
    </svg>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  cols,
  fit,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  cols?: number;
  /** Ô rộng theo chữ (không cắt chữ), xuống dòng khi hết chỗ. */
  fit?: boolean;
}) {
  return (
    <div
      className={`${fit ? "flex flex-wrap [&>button]:flex-auto [&>button]:whitespace-nowrap" : "grid"} gap-0.5 rounded-[9px] bg-[var(--bg-seg)] p-[3px]`}
      style={fit ? undefined : { gridTemplateColumns: `repeat(${cols ?? options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`h-8 rounded-[7px] ${fit ? "px-2" : "truncate px-1"} text-[12.5px] font-medium transition ${
              on
                ? "bg-[var(--bg-white)] text-[var(--text-ink)] shadow-[0_1px_2px_rgba(60,40,10,.18)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

interface Props {
  item: ProgramItem;
  idx: number;
  total: number;
  source: ContentSource;
  summary: string;
  slideCount: number;
  open: boolean;
  hasDb: boolean;
  busyLookup: boolean;
  dragging: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<ProgramItem>) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onEditContent: () => void;
  onPickSong: (hit: DbSongHit) => void;
  onScriptureLookup: (ref: string, version: string) => void;
  /** lời báo của lần tra Kinh Thánh gần nhất cho Mục này (kèm tham chiếu đề xuất) */
  lookupNote?: LookupNote | null;
  onInsertBelow: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}

export function ItemRow({
  item,
  idx,
  total,
  source,
  summary,
  slideCount,
  open,
  hasDb,
  busyLookup,
  dragging,
  onToggle,
  onChange,
  onMove,
  onDuplicate,
  onRemove,
  onEditContent,
  onPickSong,
  onScriptureLookup,
  lookupNote,
  onInsertBelow,
  onDragStart,
  onDragEnd,
  onDrop,
}: Props) {
  const W = VI.ws;
  const missing = source === "missing";
  const kindLabel = W.kinds[item.kind];
  const canTitleOnly = item.kind === "song" || item.kind === "reading" || item.kind === "scripture";
  const hasContentKind = item.kind !== "item" && !item.titleOnly;
  const [searching, setSearching] = useState(false);
  const [draftRef, setDraftRef] = useState(item.ref || "");
  // tham chiếu đổi từ ngoài (tra CSDL tự sửa "Cô-rinh-tô" → "I Cô-rinh-tô", bấm đề xuất…) → cập nhật ô nhập
  useEffect(() => setDraftRef(item.ref || ""), [item.ref]);
  useEffect(() => setDraftRef(item.ref || ""), [item.ref]);
  const [draftKv, setDraftKv] = useState(item.keyVerse?.ref || "");
  useEffect(() => setDraftKv(item.keyVerse?.ref || ""), [item.keyVerse?.ref]);
  const commitKeyVerse = () => {
    const ref = draftKv.trim();
    if (ref === (item.keyVerse?.ref || "")) return;
    onChange({ keyVerse: ref ? { ref, text: keyVerseText(item, ref) } : undefined });
  };
  useEffect(() => {
    if (!open) setSearching(false);
  }, [open]);
  const canSearchSong = item.kind === "song" && hasDb && !item.titleOnly;
  const placeholders = (item.announcements || []).filter((t) => /\.{3}|…/.test(t)).length;

  let meta = kindLabel;
  if (missing) meta += ` · ${W.metaMissing}`;
  else {
    if (source === "db" || source === "manual") meta += ` · ${summary}`;
    meta += ` · ${fmt(W.metaSlides, { n: slideCount })}`;
  }

  return (
    <div
      draggable={!open}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={`rounded-xl border transition ${
        open
          ? "border-[var(--ring-gold)] bg-[var(--bg-selected)]"
          : "border-[var(--border-soft)] bg-[var(--bg-paper)] hover:border-[var(--border-strong)]"
      } ${dragging ? "opacity-50" : ""}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-2.5 px-3 py-2 text-left"
      >
        <span title={W.dragAria} className="cursor-grab">
          <Grip />
        </span>
        <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-lg bg-[var(--bg-subtle)] text-xs font-bold text-[var(--neutral-text)]">
          {item.n ?? idx + 1}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-semibold">{item.title}</span>
          <span className="truncate text-xs text-[var(--text-muted)]">{meta}</span>
        </span>
        <span
          className={`flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11.5px] font-semibold ${CHIP_STYLE[source]}`}
        >
          {W.chips[source]}
        </span>
      </button>

      {open && (
        <div className="flex flex-col gap-3 px-3.5 pt-0.5 pb-3.5 sm:pl-[58px]">
          <div className="flex flex-col gap-1.5">
            <span className={SECTION_LABEL}>{W.itemTitle}</span>
            <input
              type="text"
              value={item.title}
              onChange={(e) => onChange({ title: e.target.value })}
              className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-3 text-sm focus:border-[var(--gold-primary)] focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className={SECTION_LABEL}>{W.itemKind}</span>
            <Segmented
              cols={item.kind === "closing" ? 4 : 3}
              value={item.kind}
              onChange={(k) => onChange({ kind: k })}
              // "Slide kết" không còn để chọn; Mục sẵn có loại này (vd "Thông công" theo muc-chuan.yaml) vẫn hiện đúng loại
              options={(item.kind === "closing" ? [...KIND_ORDER, "closing" as const] : KIND_ORDER).map((k) => ({
                value: k,
                label: W.kinds[k],
              }))}
            />
          </div>

          {canTitleOnly && (
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text-body)]">
              <input
                type="checkbox"
                checked={Boolean(item.titleOnly)}
                onChange={(e) => onChange({ titleOnly: e.target.checked })}
                className="m-0 h-[18px] w-[18px] accent-[var(--gold-primary)]"
              />
              {W.titleOnlyLabel}
            </label>
          )}

          {item.kind === "scripture" && !item.titleOnly && (
            <div className="flex flex-col gap-1.5">
              <span className={SECTION_LABEL}>{W.refEdit}</span>
              <input
                type="text"
                value={draftRef}
                onChange={(e) => setDraftRef(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && draftRef.trim() && onScriptureLookup(draftRef.trim(), item.version || BIBLE_VERSIONS[0])}
                placeholder={W.add.refPlaceholder}
                className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-3 text-sm focus:border-[var(--gold-primary)] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <select
                  value={item.version || BIBLE_VERSIONS[0]}
                  onChange={(e) => onScriptureLookup(draftRef.trim() || item.ref || "", e.target.value)}
                  aria-label={W.bibleVersion}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-2.5 text-[13px]"
                >
                  {BIBLE_VERSIONS.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
                {hasDb && (
                  <button
                    type="button"
                    disabled={busyLookup || !draftRef.trim()}
                    onClick={() => onScriptureLookup(draftRef.trim(), item.version || BIBLE_VERSIONS[0])}
                    className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 text-[12.5px] font-semibold text-[var(--gold-primary)] disabled:opacity-50"
                  >
                    {busyLookup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {W.relookup}
                  </button>
                )}
              </div>
              {lookupNote && (
                <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] px-2.5 py-2 text-[12.5px] text-[var(--warn-text)]">
                  <span>{lookupNote.text}</span>
                  {lookupNote.fixes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{W.refFixLabel}</span>
                      {lookupNote.fixes.map((f) => (
                        <button
                          key={f}
                          type="button"
                          disabled={busyLookup}
                          onClick={() => {
                            setDraftRef(f);
                            onScriptureLookup(f, item.version || BIBLE_VERSIONS[0]);
                          }}
                          className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-white)] px-2 py-0.5 font-semibold text-[var(--text-ink)] hover:border-[var(--gold-primary)] disabled:opacity-50"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <span className={`${SECTION_LABEL} mt-1.5`}>{W.keyVerse}</span>
              <input
                type="text"
                value={draftKv}
                onChange={(e) => setDraftKv(e.target.value)}
                onBlur={commitKeyVerse}
                onKeyDown={(e) => e.key === "Enter" && commitKeyVerse()}
                placeholder={W.keyVersePlaceholder}
                aria-label={W.keyVerse}
                className="h-9 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-3 text-sm focus:border-[var(--gold-primary)] focus:outline-none"
              />
              {item.keyVerse?.ref && (
                <span className={`text-[12.5px] ${item.keyVerse.text ? "text-[var(--text-muted)]" : "text-[var(--warn-text)]"}`}>
                  {item.keyVerse.text ? W.keyVerseOk : `⚠️ ${W.keyVerseMissing}`}
                </span>
              )}
            </div>
          )}

          {hasContentKind && missing && (
            <div className="flex flex-col gap-2.5 rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-soft)] p-3">
              <span className="text-[13px] text-[var(--warn-text)]">{W.missingHint}</span>
              <div className="flex flex-wrap gap-2">
                {canSearchSong && (
                  <button
                    type="button"
                    onClick={() => setSearching((v) => !v)}
                    className="h-9 rounded-lg bg-[var(--gold-primary)] px-3 text-[13px] font-semibold text-[var(--on-gold)] hover:bg-[var(--gold-hover)]"
                  >
                    {W.searchDb}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onEditContent}
                  className="h-9 rounded-lg border border-[var(--warn-border)] bg-[var(--bg-paper)] px-3 text-[13px] font-medium text-[var(--text-body)]"
                >
                  {W.pasteContent}
                </button>
              </div>
            </div>
          )}

          {hasContentKind && !missing && (
            <div className="flex items-center gap-2.5 rounded-[10px] border border-[var(--border-soft)] bg-[var(--bg-white)] px-3 py-2.5">
              <span className="min-w-0 flex-1 text-[13px] text-[var(--text-body)]">
                {summary} · {fmt(W.metaSlides, { n: slideCount })}
              </span>
              {canSearchSong && (
                <button
                  type="button"
                  onClick={() => setSearching((v) => !v)}
                  className="h-8 shrink-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 text-[12.5px] font-semibold text-[var(--gold-primary)]"
                >
                  {searching ? W.search.close : W.changeSong}
                </button>
              )}
              <button
                type="button"
                onClick={onEditContent}
                className="h-8 shrink-0 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 text-[12.5px] font-semibold text-[var(--gold-primary)]"
              >
                {W.editContent}
              </button>
            </div>
          )}

          {placeholders > 0 && (
            <div className="rounded-[10px] border border-[var(--warn-border)] bg-[var(--warn-soft)] px-3 py-2 text-[12.5px] text-[var(--warn-text)]">
              {fmt(W.placeholderWarn, { n: placeholders })}
            </div>
          )}

          {canSearchSong && searching && (
            <SongSearch
              autoFocus
              initialQuery={item.number ? String(+item.number) : item.title}
              onPick={(hit) => {
                onPickSong(hit);
                setSearching(false);
              }}
            />
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="flex gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => onMove(-1)}
                aria-label={W.moveUp}
                className="grid h-8 w-8 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={idx === total - 1}
                onClick={() => onMove(1)}
                aria-label={W.moveDown}
                className="grid h-8 w-8 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={onInsertBelow}
              title={W.add.insertBelowTitle}
              className="py-1 text-[12.5px] font-semibold text-[var(--gold-primary)] hover:underline"
            >
              + {W.add.insertBelow}
            </button>
            <button
              type="button"
              onClick={onDuplicate}
              className="ml-auto py-1 text-[12.5px] text-[var(--text-muted)] hover:text-[var(--text-ink)]"
            >
              {W.duplicate}
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="py-1 text-[12.5px] text-[var(--danger)] hover:underline"
            >
              {W.removeItem}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
