import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { VI } from "../../i18n/vi";
import type { DbSongHit } from "../../types";
import * as api from "../../services/api";

interface Props {
  initialQuery?: string;
  autoFocus?: boolean;
  onPick: (hit: DbSongHit) => void;
  /** Hiện thêm dòng "thêm bài chưa có trong CSDL" với chữ đang gõ. */
  onPickFreeText?: (q: string) => void;
}

/** Nhãn hiển thị: "Thánh ca 54", "Tôn Vinh Chúa Hằng Hữu 54", "<nhóm> 12". */
export function hitLabel(h: DbSongHit): string {
  return `${h.cat === 1 ? "Thánh ca" : h.TheLoai} ${h.So}`;
}

export function SongSearch({ initialQuery = "", autoFocus, onPick, onPickFreeText }: Props) {
  const S = VI.ws.search;
  const [q, setQ] = useState(initialQuery);
  const [hits, setHits] = useState<DbSongHit[]>([]);
  const [loading, setLoading] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (!query) {
      reqId.current++;
      setHits([]);
      setLoading(false);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await api.searchSongs(query);
        if (id === reqId.current) setHits(res);
      } catch {
        if (id === reqId.current) setHits([]);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  // Nhóm liền nhau theo (khớp tựa | khớp lời) rồi theo thể loại — server đã xếp đúng thứ tự.
  const sections: Array<{ key: string; head: string; items: DbSongHit[] }> = [];
  for (const h of hits) {
    const inLyrics = h.match === "loi";
    const key = `${inLyrics ? "loi" : "ten"}-${h.cat}`;
    const last = sections[sections.length - 1];
    if (last && last.key === key) last.items.push(h);
    else sections.push({ key, head: inLyrics ? `${S.inLyrics} · ${h.TheLoai}` : h.TheLoai, items: [h] });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="search"
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => setQ(e.target.value)}
          placeholder={S.placeholder}
          className="h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] pr-9 pl-9 text-sm focus:border-[var(--gold-primary)] focus:outline-none"
        />
        {loading && (
          <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-[var(--gold-primary)]" />
        )}
      </div>
      <span className="text-[11.5px] text-[var(--text-muted)]">{S.order}</span>

      {q.trim() && (
        <div className="flex max-h-80 flex-col gap-2 overflow-y-auto rounded-[10px] border border-[var(--border-soft)] bg-[var(--bg-white)] p-1.5">
          {!loading && hits.length === 0 && (
            <p className="px-2 py-1.5 text-[13px] text-[var(--text-muted)]">{S.noResult}</p>
          )}
          {sections.map((sec) => (
            <div key={sec.key} className="flex flex-col">
              <span className="px-2 pt-1 pb-0.5 text-[11px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase">
                {sec.head}
              </span>
              {sec.items.map((h) => {
                const first = h.Lines.find((l) => l.trim() && !/^(Câu\s*\d+|Điệp khúc|ĐK)\s*:?$/i.test(l.trim())) || "";
                return (
                  <button
                    key={h.ID}
                    type="button"
                    onClick={() => onPick(h)}
                    className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">
                        {hitLabel(h)} · {h.Ten}
                      </span>
                      <span className="block truncate text-[11.5px] text-[var(--text-muted)]">{first}</span>
                    </span>
                    <span className="shrink-0 text-[12px] font-semibold text-[var(--gold-primary)]">{S.pick}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {onPickFreeText && (
            <button
              type="button"
              onClick={() => onPickFreeText(q.trim())}
              className="rounded-lg border-t border-[var(--border-soft)] px-2 py-2 text-left text-[12.5px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              {VI.ws.add.notInDb.replace("{q}", q.trim())}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
