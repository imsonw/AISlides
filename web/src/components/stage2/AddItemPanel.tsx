import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { VI } from "../../i18n/vi";
import type { DbSongHit, ItemKind } from "../../types";
import { BIBLE_VERSIONS, Segmented } from "./ItemRow";
import { SongSearch } from "./SongSearch";

type Mode = "song" | "scripture" | "reading" | "plain" | "other";
const OTHER_KINDS: ItemKind[] = ["sermon", "announcements", "closing"];

interface Props {
  heading: string;
  hasDb: boolean;
  busy: boolean;
  error: string;
  onAddSong: (hit: DbSongHit) => void;
  onAddPlain: (kind: ItemKind, title: string) => void;
  onAddScripture: (ref: string, version: string) => void;
  onAddReading: (n: number) => void;
  onCancel: () => void;
}

const LABEL = "text-[11.5px] font-semibold tracking-[.04em] text-[var(--text-muted)] uppercase";
const INPUT =
  "h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-white)] px-3 text-sm focus:border-[var(--gold-primary)] focus:outline-none";
const SUBMIT =
  "flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[var(--gold-primary)] px-4 text-[13px] font-semibold text-[var(--on-gold)] hover:bg-[var(--gold-hover)] disabled:opacity-50";

export function AddItemPanel({
  heading,
  hasDb,
  busy,
  error,
  onAddSong,
  onAddPlain,
  onAddScripture,
  onAddReading,
  onCancel,
}: Props) {
  const A = VI.ws.add;
  const [mode, setMode] = useState<Mode>(hasDb ? "song" : "plain");
  const [title, setTitle] = useState("");
  const [otherKind, setOtherKind] = useState<ItemKind>("sermon");
  const [ref, setRef] = useState("");
  const [version, setVersion] = useState(BIBLE_VERSIONS[0]);
  const [readingNo, setReadingNo] = useState("");

  const submitBtn = (disabled: boolean, onClick: () => void) => (
    <button type="button" disabled={disabled || busy} onClick={onClick} className={SUBMIT}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {A.submit}
    </button>
  );

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--ring-gold)] bg-[var(--bg-selected)] p-3.5">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">{heading}</span>
        <button
          type="button"
          onClick={onCancel}
          aria-label={A.cancel}
          className="ml-auto grid h-8 w-8 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <Segmented<Mode>
        fit
        value={mode}
        onChange={setMode}
        options={[
          { value: "song", label: A.song },
          { value: "scripture", label: A.scripture },
          { value: "reading", label: A.reading },
          { value: "plain", label: A.plain },
          { value: "other", label: A.other },
        ]}
      />

      {mode === "song" &&
        (hasDb ? (
          <SongSearch autoFocus onPick={onAddSong} onPickFreeText={(q) => onAddPlain("song", q)} />
        ) : (
          <div className="flex gap-2">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={A.titleLabel} className={INPUT} />
            {submitBtn(!title.trim(), () => onAddPlain("song", title.trim()))}
          </div>
        ))}

      {mode === "scripture" && (
        <div className="flex flex-col gap-2">
          <span className={LABEL}>{A.refLabel}</span>
          <input
            autoFocus
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ref.trim() && onAddScripture(ref.trim(), version)}
            placeholder={A.refPlaceholder}
            className={INPUT}
          />
          <div className="flex gap-2">
            <select value={version} onChange={(e) => setVersion(e.target.value)} className={INPUT}>
              {BIBLE_VERSIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
            {submitBtn(!ref.trim(), () => onAddScripture(ref.trim(), version))}
          </div>
        </div>
      )}

      {mode === "reading" && (
        <div className="flex flex-col gap-2">
          <span className={LABEL}>{A.readingNo}</span>
          <div className="flex gap-2">
            <input
              autoFocus
              inputMode="numeric"
              value={readingNo}
              onChange={(e) => setReadingNo(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && readingNo && onAddReading(+readingNo)}
              placeholder={A.readingPlaceholder}
              className={INPUT}
            />
            {submitBtn(!readingNo, () => onAddReading(+readingNo))}
          </div>
        </div>
      )}

      {(mode === "plain" || mode === "other") && (
        <div className="flex flex-col gap-2">
          {mode === "other" && (
            <Segmented<ItemKind>
              value={otherKind}
              onChange={setOtherKind}
              options={OTHER_KINDS.map((k) => ({ value: k, label: VI.ws.kinds[k] }))}
            />
          )}
          <span className={LABEL}>{A.titleLabel}</span>
          <div className="flex gap-2">
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && title.trim() && onAddPlain(mode === "plain" ? "item" : otherKind, title.trim())}
              className={INPUT}
            />
            {submitBtn(!title.trim(), () => onAddPlain(mode === "plain" ? "item" : otherKind, title.trim()))}
          </div>
        </div>
      )}

      {error && <p className="text-[12.5px] text-[var(--warn-text)]">{error}</p>}
    </div>
  );
}
