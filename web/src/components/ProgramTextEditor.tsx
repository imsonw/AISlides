import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { VI } from "../i18n/vi";
import type { StandardItemRule } from "../types";
import * as api from "../services/api";
import { titleFromDb } from "../utils/parser";
import { fold, matchBooks } from "../utils/bibleBooks";

/**
 * Ô nhập văn bản Chương trình có gợi ý khi gõ tay:
 * - gợi ý theo dòng đang gõ: nhãn thông tin chung, mẫu Mục, tên Mục chuẩn (muc-chuan.yaml),
 *   và tra CSDL: "Thánh ca <số hoặc tên>" → bài hát, "Kinh Thánh đối đáp <số hoặc tên>" → bài đối đáp,
 *   "Đọc Kinh Thánh: <tên sách>" → tên sách (kèm số đoạn);
 * - Enter trên dòng có số thì tự thêm số kế tiếp;
 * - hàng nút "Thêm nhanh" thêm một dòng mới đã đánh số.
 * Chỉ điền nhãn và tựa — lời bài hát / Kinh Thánh vẫn do bước tra CSDL lấy về.
 */

interface Props {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  hasDb: boolean;
  standardItems: StandardItemRule[];
  placeholder?: string;
  /** gọi khi người dùng dán: trả về văn bản đã bỏ các dòng thông tin chung (đã đưa lên form) */
  onPasteText?: (v: string) => string;
  /** bảng "Cách viết" đang mở (nút bật nằm ở Stage1Input) */
  guideOpen?: boolean;
  onCloseGuide?: () => void;
}

interface Suggestion {
  key: string;
  /** chữ điền vào phần thân của dòng (sau số thứ tự); "…" = chỗ đặt con trỏ */
  text: string;
  badge?: string;
}

const CARET = "…";
const NUM_RE = /^(\s*)(\d+)([.)])\s*/;

function lineAt(text: string, pos: number) {
  const start = text.lastIndexOf("\n", pos - 1) + 1;
  const endIdx = text.indexOf("\n", pos);
  const end = endIdx === -1 ? text.length : endIdx;
  return { start, end, line: text.slice(start, end) };
}

/** số lớn nhất đã dùng ở các dòng phía trên vị trí pos (cả văn bản nếu pos = length) */
function lastNumberBefore(text: string, pos: number) {
  let max = 0;
  for (const l of text.slice(0, pos).split("\n")) {
    const m = NUM_RE.exec(l);
    // dòng chỉ có số ("4. ", tự thêm khi Enter) chưa phải Mục: không tính
    if (m && l.slice(m[0].length).trim()) max = Math.max(max, parseInt(m[2], 10));
  }
  return max;
}

/** dòng chưa nhập gì: trống, hoặc chỉ có số thứ tự ("4. ") */
const isBlankLine = (l: string) => !l.replace(NUM_RE, "").trim();

export function ProgramTextEditor({
  value,
  onChange,
  disabled,
  hasDb,
  standardItems,
  placeholder,
  onPasteText,
  guideOpen,
  onCloseGuide,
}: Props) {
  const G = VI.stage1.guide;
  const S = VI.stage1.suggest;
  const ref = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const [dismissedLine, setDismissedLine] = useState<string | null>(null);
  const [dbHits, setDbHits] = useState<Suggestion[]>([]);
  const [books, setBooks] = useState<api.BibleBook[]>([]);
  const reqId = useRef(0);
  const pendingCaret = useRef<number | null>(null);
  const pasted = useRef(false);

  // Esc đóng popup "Cách viết"
  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCloseGuide?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guideOpen, onCloseGuide]);

  // đặt con trỏ sau khi React cập nhật value
  useEffect(() => {
    if (pendingCaret.current == null || !ref.current) return;
    const p = pendingCaret.current;
    pendingCaret.current = null;
    ref.current.focus();
    ref.current.setSelectionRange(p, p);
    setCaret(p);
  }, [value]);

  const { line, start: lineStart } = lineAt(value, caret);
  const numM = NUM_RE.exec(line);
  const body = numM ? line.slice(numM[0].length) : line.trimStart();
  const q = fold(body);

  // Dòng đang gõ thuộc loại nào cần tra CSDL (chỉ khi có CSDL)
  const raw = body.trim();
  const songM = /^(?:thánh ca|thanh ca|tc)\s+(.+)$/i.exec(raw);
  const ddM = /^(?:kinh thánh |kinh thanh )?(?:đối đáp|doi dap)(?:\s+(?:số|so))?\s*(.*)$/i.exec(raw);
  const ktM = !ddM ? /^((?:đọc\s+|doc\s+)?(?:kinh thánh|kinh thanh)\s*[:–-]\s*)(.*)$/i.exec(raw) : null;
  const dbQuery = !hasDb
    ? null
    : songM && !/^\d+\s*[:–-]/.test(songM[1]) // đã có "Thánh ca 52: ..." → khỏi tra
      ? { type: "song" as const, q: songM[1].replace(/[:–-].*$/, "").trim() }
      : ddM && !/^\d+\s*[:–-]/.test(ddM[1])
        ? { type: "doidap" as const, q: ddM[1].replace(/[:–-].*$/, "").trim() }
        : ktM && ktM[2].trim() && !/\d+\s*:/.test(ktM[2])
          ? { type: "book" as const, q: ktM[2].trim(), prefix: ktM[1].replace(/\s*$/, " ") }
          : null;
  const dbKey = dbQuery ? JSON.stringify(dbQuery) : "";

  // danh sách sách Kinh Thánh: tải một lần khi cần
  useEffect(() => {
    if (dbQuery?.type === "book" && !books.length) void api.getBibleBooks().then(setBooks);
  }, [dbQuery?.type, books.length]);

  useEffect(() => {
    const id = ++reqId.current;
    if (!dbQuery || (dbQuery.type === "song" && !dbQuery.q)) {
      setDbHits([]);
      return;
    }
    if (dbQuery.type === "book") {
      setDbHits(
        matchBooks(books, dbQuery.q).map(({ book, fill }) => ({
          key: `kt:${book.so}`,
          text: `${dbQuery.prefix}${fill}${CARET}`,
          badge: VI.stage1.suggest.chapters.replace("{n}", String(book.chapters)),
        }))
      );
      return;
    }
    const t = setTimeout(async () => {
      try {
        const out: Suggestion[] =
          dbQuery.type === "song"
            ? (await api.searchSongs(dbQuery.q))
                .filter((h) => h.cat === 1)
                .slice(0, 6)
                .map((h) => ({ key: `db:${h.ID}`, text: `Thánh ca ${h.So}: ${titleFromDb(h.Ten)}`, badge: S.fromDb }))
            : (await api.searchDoiDap(dbQuery.q)).slice(0, 6).map((h) => ({
                key: `dd:${h.ID}`,
                text: `Kinh Thánh đối đáp số ${h.So}: ${titleFromDb(h.Ten)}`,
                badge: S.fromDb,
              }));
        if (id === reqId.current) setDbHits(out);
      } catch {
        if (id === reqId.current) setDbHits([]);
      }
    }, 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbKey, books]);

  const pool = useMemo<Suggestion[]>(() => {
    const seen = new Set<string>();
    const out: Suggestion[] = [];
    const add = (s: Suggestion) => {
      const k = fold(s.text.replace(CARET, ""));
      if (seen.has(k)) return;
      seen.add(k);
      out.push(s);
    };
    for (const t of S.templates) add({ key: `t:${t}`, text: t });
    for (const r of standardItems) {
      if (r.kind === "song") continue; // tên bài hát chuẩn: để CSDL gợi ý
      for (const n of [r.name, ...(r.aliases || [])]) {
        add({
          key: `r:${n}`,
          text:
            r.kind === "reading" && /đối đáp/i.test(n) ? `${n} số ${CARET}` : n,
        });
      }
    }
    return out;
  }, [S, standardItems]);

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!q) return [];
    const words = q.split(" ");
    const matched = pool.filter((s) => {
      const t = fold(s.text.replace(CARET, ""));
      if (t === q) return false; // gõ đủ rồi
      // khớp đầu chuỗi, hoặc mọi từ đã gõ đều là đầu một từ trong gợi ý
      if (t.startsWith(q)) return true;
      const tw = t.split(" ");
      return words.every((w) => tw.some((x) => x.startsWith(w)));
    });
    // đang tra CSDL (bài hát / đối đáp / sách) thì chỉ hiện kết quả CSDL
    const db = dbHits.filter((h) => fold(h.text.replace(CARET, "")) !== q);
    return (dbHits.length ? db : matched).slice(0, 7);
  }, [q, pool, dbHits]);

  const lineKey = `${lineStart}:${line}`;
  const open =
    focused && !disabled && suggestions.length > 0 && dismissedLine !== lineKey;
  const activeIdx = Math.min(active, Math.max(0, suggestions.length - 1));

  useEffect(() => setActive(0), [q]);

  const syncCaret = () => ref.current && setCaret(ref.current.selectionStart);

  /** thay thân dòng đang gõ bằng gợi ý */
  const accept = (s: Suggestion) => {
    const { start, end } = lineAt(value, caret);
    let prefix = "";
    if (numM) prefix = numM[0].replace(/\s*$/, " ");
    else if (lastNumberBefore(value, start) > 0)
      prefix = `${lastNumberBefore(value, start) + 1}. `;
    const filled = prefix + s.text;
    const cut = filled.indexOf(CARET);
    const clean = filled.replace(CARET, "");
    const next = value.slice(0, start) + clean + value.slice(end);
    pendingCaret.current = start + (cut === -1 ? clean.length : cut);
    onChange(next);
  };

  /** nút Thêm nhanh: chèn một dòng mới sau dòng đang đứng (hoặc cuối văn bản) */
  /**
   * nút Thêm nhanh / ví dụ trong "Cách viết":
   * - dòng đang đứng còn trống (kể cả chỉ có số "4. ") → điền vào chính dòng đó, bỏ các dòng trống liền phía trên;
   * - không thì thêm dòng mới ngay dưới;
   * - chưa đứng trong ô nhập → điền vào cuối, gộp các dòng trống thừa ở cuối thành một.
   * Số thứ tự = số lớn nhất của các Mục đã có nội dung phía trên + 1.
   */
  const insertChip = (chip: string) => {
    const lines = value.split("\n");
    let li: number;
    if (focused) li = value.slice(0, caret).split("\n").length - 1;
    else {
      while (lines.length > 1 && isBlankLine(lines[lines.length - 1]) && isBlankLine(lines[lines.length - 2])) lines.pop();
      li = lines.length - 1;
    }
    const fill = isBlankLine(lines[li]);
    if (fill) {
      // Enter nhiều lần rồi mới bấm gợi ý: bỏ các dòng trống liền phía trên để danh sách liền mạch
      while (li > 0 && isBlankLine(lines[li - 1])) lines.splice(--li, 1);
    }
    const at = fill ? li : li + 1;
    const n = lastNumberBefore(lines.slice(0, at).join("\n"), Infinity) + 1;
    const lineText = `${n}. ${chip}`;
    const cut = lineText.indexOf(CARET);
    const clean = lineText.replace(CARET, "");
    if (fill) lines[at] = clean;
    else lines.splice(at, 0, clean);
    const startOfLine = lines.slice(0, at).reduce((sum, l) => sum + l.length + 1, 0);
    pendingCaret.current = startOfLine + (cut === -1 ? clean.length : cut);
    onChange(lines.join("\n"));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return; // đang gõ Telex/VNI
    if (open) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        return setActive((activeIdx + 1) % suggestions.length);
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        return setActive(
          (activeIdx - 1 + suggestions.length) % suggestions.length,
        );
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        return accept(suggestions[activeIdx]);
      }
      if (e.key === "Escape") {
        e.preventDefault();
        return setDismissedLine(lineKey);
      }
    }
    // Enter trên dòng có số → tự đánh số dòng kế; dòng chỉ có số (trống) → bỏ số
    if (e.key === "Enter" && !e.shiftKey && numM) {
      const el = e.currentTarget;
      if (el.selectionStart !== el.selectionEnd) return;
      const { start, end } = lineAt(value, el.selectionStart);
      e.preventDefault();
      if (!body.trim()) {
        const next = value.slice(0, start) + value.slice(end);
        pendingCaret.current = start;
        return onChange(next);
      }
      const ins = `\n${parseInt(numM[2], 10) + 1}${numM[3]} `;
      const p = el.selectionStart;
      pendingCaret.current = p + ins.length;
      onChange(value.slice(0, p) + ins + value.slice(p));
    }
  };

  return (
    <div className="space-y-2">
      {guideOpen && (
        // Popup: nằm đè lên trang, không đẩy bố cục. Bấm nền tối / Esc / ✕ để đóng.
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onMouseDown={(e) => e.target === e.currentTarget && onCloseGuide?.()}
        >
          <div
            id="program-format-guide"
            role="dialog"
            aria-modal="true"
            aria-label={G.title}
            className="w-full max-w-2xl rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4 shadow-2xl sm:p-5"
          >
            <div className="flex items-start gap-2">
              <div>
                <p className="text-base font-semibold">{G.title}</p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {G.intro}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseGuide}
                aria-label={G.close}
                className="ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-[70vh] space-y-3 overflow-y-auto pr-1">
              {G.sections.map((sec) => (
                <div key={sec.head}>
                  <p className="mb-1 text-[11px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase">
                    {sec.head}
                  </p>
                  <div className="divide-y divide-[var(--border-warm)] rounded-lg border border-[var(--border-warm)]">
                    {sec.rows.map((r) => (
                      <button
                        key={r.example}
                        type="button"
                        disabled={disabled}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          insertChip(r.example);
                          onCloseGuide?.();
                        }}
                        className="group flex w-full flex-col gap-0.5 px-2.5 py-1.5 text-left hover:bg-[var(--bg-selected)] sm:flex-row sm:items-baseline sm:gap-3"
                      >
                        <span className="text-[13px] font-medium text-[var(--text-ink)] sm:w-[55%] sm:shrink-0">
                          {r.example}
                        </span>
                        <span className="text-[11.5px] text-[var(--text-muted)]">
                          {r.note}
                        </span>
                        <Plus className="ml-auto hidden h-3.5 w-3.5 shrink-0 self-center text-[var(--gold-primary)] opacity-0 group-hover:opacity-100 sm:block" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="shrink-0 text-[11px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase">
          {S.chipsLabel}
        </span>
        {S.chips.map((c) => (
          <button
            key={c}
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertChip(c)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-warm)] bg-[var(--bg-cream)] px-2.5 py-1 text-xs font-medium hover:border-[var(--gold-primary)]"
          >
            <Plus className="h-3 w-3 text-[var(--gold-primary)]" />
            {c.replace(/[:\s]*…$/, "")}
          </button>
        ))}
      </div>

      <div className="relative">
        <textarea
          ref={ref}
          rows={9}
          disabled={disabled}
          value={value}
          onPaste={() => {
            pasted.current = true;
          }}
          onChange={(e) => {
            if (pasted.current && onPasteText) {
              pasted.current = false;
              const v = onPasteText(e.target.value);
              if (v !== e.target.value) {
                pendingCaret.current = v.length;
                return onChange(v);
              }
            }
            pasted.current = false;
            onChange(e.target.value);
            setCaret(e.target.selectionStart);
          }}
          onKeyDown={onKeyDown}
          onKeyUp={syncCaret}
          onClick={syncCaret}
          onSelect={syncCaret}
          onFocus={() => {
            setFocused(true);
            syncCaret();
          }}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          spellCheck={false}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          className="w-full rounded-xl border border-[var(--border-warm)] bg-[var(--bg-cream)] p-3.5 text-sm leading-relaxed focus:border-[var(--gold-primary)] focus:outline-none"
        />

        {open && (
          <div
            role="listbox"
            className="absolute inset-x-0 top-full z-20 -mt-1 overflow-hidden rounded-xl border border-[var(--ring-gold)] bg-[var(--bg-paper)] shadow-lg"
          >
            <div className="border-b border-[var(--border-warm)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
              {S.listLabel}
            </div>
            {suggestions.map((s, i) => (
              <button
                key={s.key}
                type="button"
                role="option"
                aria-selected={i === activeIdx}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => accept(s)}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${
                  i === activeIdx
                    ? "bg-[var(--bg-selected)]"
                    : "hover:bg-[var(--bg-subtle)]"
                }`}
              >
                <span className="truncate">
                  {s.text.replace(CARET, "").trim()}
                </span>
                {s.badge && (
                  <span className="ml-auto shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                    {s.badge}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
