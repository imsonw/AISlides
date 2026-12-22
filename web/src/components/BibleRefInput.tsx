import { useEffect, useState } from "react";
import { VI } from "../i18n/vi";
import * as api from "../services/api";
import { matchBooks, parseRef } from "../utils/bibleBooks";

interface Props {
  value: string;
  onChange: (v: string) => void;
  hasDb: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** Phần đọc liên quan (vd ô Câu gốc nhận "Thi Thiên 77:11-15"): ô trống thì gợi ý từng câu trong phần đó. */
  relatedRef?: string;
}

interface Hit {
  key: string;
  label: string;
  badge?: string;
  preview?: string;
  fill: string;
}

const clip = (s: string, n = 70) => (s.length > n ? s.slice(0, n).trimEnd() + "…" : s);

/**
 * Ô nhập tham chiếu Kinh Thánh có gợi ý từ CSDL: tên sách (kèm số đoạn) → số câu của đoạn (kèm vài chữ đầu)
 * → câu cuối khi gõ "3:16-"; ô trống mà có relatedRef thì gợi ý các câu trong phần đọc đó.
 */
export function BibleRefInput({ value, onChange, hasDb, disabled, placeholder, className, relatedRef }: Props) {
  const [books, setBooks] = useState<api.BibleBook[]>([]);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [verses, setVerses] = useState<{ key: string; list: api.BibleVerseHint[] } | null>(null);

  useEffect(() => {
    if (hasDb && focused && !books.length) void api.getBibleBooks().then(setBooks);
  }, [hasDb, focused, books.length]);

  // đoạn cần tải câu: đoạn đang gõ, hoặc (ô trống) đoạn của phần đọc liên quan
  const typedRef = parseRef(books, value);
  const related = !value.trim() && relatedRef ? parseRef(books, relatedRef) : null;
  const want = typedRef || related;
  const wantKey = want ? `${want.book.TenSach}|${want.chapter}` : "";
  useEffect(() => {
    if (!hasDb || !focused || !want || verses?.key === wantKey) return;
    let alive = true;
    void api.getBibleChapter(want.book.TenSach, want.chapter).then((list) => alive && setVerses({ key: wantKey, list }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDb, focused, wantKey]);
  const list = verses?.key === wantKey ? verses.list : [];

  let hits: Hit[] = [];
  if (related) {
    const a = Number(related.start) || 1;
    const b = Number(related.end) || (related.start ? a : list.length);
    hits = list
      .filter((v) => v.n >= a && v.n <= b)
      .map((v) => ({ key: `r${v.n}`, label: `${related.book.TenSach} ${related.chapter}:${v.n}`, preview: clip(v.text), fill: `${related.book.TenSach} ${related.chapter}:${v.n}` }));
  } else if (typedRef) {
    const base = `${typedRef.book.TenSach} ${typedRef.chapter}:`;
    if (typedRef.dash) {
      const from = Number(typedRef.start);
      hits = list
        .filter((v) => v.n > from && String(v.n).startsWith(typedRef.end))
        .map((v) => ({ key: `e${v.n}`, label: `${typedRef.chapter}:${from}-${v.n}`, preview: clip(v.text), fill: `${base}${from}-${v.n}` }));
    } else {
      hits = list
        .filter((v) => String(v.n).startsWith(typedRef.start))
        .map((v) => ({ key: `v${v.n}`, label: `${typedRef.chapter}:${v.n}`, preview: clip(v.text), fill: `${base}${v.n}` }));
    }
  } else {
    hits = matchBooks(books, value).map((h) => ({
      key: `b${h.book.so}`,
      label: h.book.TenSach,
      badge: VI.stage1.suggest.chapters.replace("{n}", String(h.book.chapters)),
      fill: h.fill,
    }));
  }
  hits = hits.filter((h) => h.fill.trim() !== value.trim());

  const open = focused && !disabled && hits.length > 0 && dismissed !== value;
  const idx = Math.min(active, Math.max(0, hits.length - 1));
  useEffect(() => setActive(0), [value]);

  const pick = (fill: string) => onChange(fill);

  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (!open || e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((idx + 1) % hits.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((idx - 1 + hits.length) % hits.length);
          } else if (e.key === "Enter" || e.key === "Tab") {
            e.preventDefault();
            pick(hits[idx].fill);
          } else if (e.key === "Escape") {
            setDismissed(value);
          }
        }}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        className={className}
      />
      {open && (
        <div
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-[var(--ring-gold)] bg-[var(--bg-paper)] shadow-lg"
        >
          {hits.map((h, i) => (
            <button
              key={h.key}
              type="button"
              role="option"
              aria-selected={i === idx}
              ref={i === idx ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(h.fill)}
              className={`flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-sm ${
                i === idx ? "bg-[var(--bg-selected)]" : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <span className="shrink-0 font-medium">{h.label}</span>
              {h.preview && <span className="min-w-0 truncate text-[12px] text-[var(--text-muted)]">{h.preview}</span>}
              {h.badge && (
                <span className="ml-auto shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                  {h.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
