import type { ReactNode } from "react";
import { FRAMES, type FrameStyle } from "../data/defaults";
import type { PreviewSlide } from "../utils/slideModel";

const pct = (inch: number, total: number) => `${(inch / total) * 100}%`;
const W = 13.333;
const H = 7.5;

/** Phần hình của kiểu có khung: mảng màu, ảnh cắt trong hình khối, trang trí — cùng dữ liệu SVG với bản dựng (opening-frames.json). */
export function FrameArt({ id, bgUrl, uid = "" }: { id: string; bgUrl?: string; uid?: string }) {
  const f = FRAMES[id];
  const c = f.colors;
  const p = `${uid}${id}-`; // mã trong SVG phải khác nhau khi nhiều kiểu cùng nằm trên một trang
  const svg = (s?: string) =>
    (s || "")
      .replace(/\{(\w+)\}/g, (_, k: string) => c[k])
      .replace(/id='(\w+)'/g, `id='${p}$1'`)
      .replace(/url\(#(\w+)\)/g, `url(#${p}$1)`);
  const [x, y, w, h] = f.photo?.box ?? [0, 0, 1920, 1080];
  const full = !f.photo;
  const defs = `<linearGradient id='${p}ph' x1='0' y1='0' x2='.5' y2='1'><stop offset='0' stop-color='#F3D9A4'/><stop offset='.5' stop-color='#D98F4E'/><stop offset='1' stop-color='#${c.band || c.chip}'/></linearGradient>${
    f.photo?.mask ? `<mask id='${p}m' maskUnits='userSpaceOnUse' x='0' y='0' width='1920' height='1080'>${svg(f.photo.mask)}</mask>` : ""
  }${(f.veils || [])
    .map(
      (v, i) =>
        `<linearGradient id='${p}v${i}' x1='0' y1='0' x2='${v.dir === "x" ? 1 : 0}' y2='${v.dir === "y" ? 1 : 0}'>${v.stops
          .map(([o, k]) => `<stop offset='${o}' stop-color='#${c.paper}' stop-opacity='${k * 0.85}'/>`)
          .join("")}</linearGradient>`,
    )
    .join("")}`;
  const mask = f.photo?.mask ? `url(#${p}m)` : undefined;
  return (
    <svg viewBox="0 0 1920 1080" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs dangerouslySetInnerHTML={{ __html: defs }} />
      <rect width="1920" height="1080" fill={`#${c.paper}`} />
      {!(full && bgUrl) && <g dangerouslySetInnerHTML={{ __html: svg(f.under) }} />}
      {bgUrl ? (
        <g mask={mask}>
          <image href={bgUrl} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid slice" style={f.photo?.tint ? { filter: "sepia(.6)" } : undefined} />
        </g>
      ) : (
        !full && <rect x={x} y={y} width={w} height={h} fill={`url(#${p}ph)`} mask={mask} />
      )}
      {bgUrl && (f.veils || []).map((_, i) => <rect key={i} width="1920" height="1080" fill={`url(#${p}v${i})`} />)}
      <g dangerouslySetInnerHTML={{ __html: svg(f.over) }} />
    </svg>
  );
}

/** như titleCase của lõi: chữ viết tay không để toàn HOA */
export const titleCase = (t: string) => t.toLocaleLowerCase("vi").replace(/(^|[\s“"(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase("vi"));

const FAMILY: Record<string, string> = { Anton: "'Anton', sans-serif", Pacifico: "'Pacifico', cursive" };
export const family = (f: string) => FAMILY[f] ?? `'${f}', sans-serif`;

/** Khung xem trước slide mở đầu của các kiểu có khung — vị trí đúng như bản dựng, cỡ chữ và ngắt dòng gần đúng. */
export function OpeningFrame({ slide, id, splitTheme }: { slide: PreviewSlide; id: string; splitTheme: (s: string) => string[] }) {
  const f = FRAMES[id] as FrameStyle;
  const c = f.colors;
  const col = f.column;
  const hex = (k: string) => `#${c[k]}`;
  const people = [...(slide.metaLines || [])].reverse();
  const [, series, rest] = /^(.{3,}?:)\s+(.+)$/.exec(slide.title || "") ?? ["", "", slide.title || ""];
  const lines = splitTheme(rest);
  const size = (t: string, i: number) => {
    const narrow = (i ? f.fonts.theme2 : undefined) ?? f.fonts.theme;
    const k = narrow === "Anton" ? 5.6 : narrow === "Pacifico" ? 4.6 : 3.6;
    return `${Math.min(i ? 3 : 3.6, (col.w * k) / 2.3 / Math.max(5, t.length) * 1.9)}em`;
  };
  const at = (x: number, w: number, top: number, bottom?: number): React.CSSProperties => ({
    position: "absolute",
    left: pct(x, W),
    width: pct(w, W),
    top: pct(top, H),
    ...(bottom !== undefined ? { bottom: pct(H - bottom, H) } : {}),
  });
  const items = (a?: string) => (a === "center" ? "items-center" : a === "right" ? "items-end" : "items-start");
  const boxed = { color: hex("chipText"), border: `1.5px solid ${hex("chipText")}` };
  const filled = { color: hex("chipText"), background: hex("chip") };
  const eventStyle = col.event === "chip" || col.event === "chips" ? filled : col.event === "box" ? boxed : { color: hex("ink") };
  const event: ReactNode = (
    <>
      <p className={`text-[0.72em] font-bold ${col.event && col.event !== "plain" && col.event !== "underline" ? "px-2 py-0.5" : ""}`} style={eventStyle}>
        {slide.subtitle}
      </p>
      <p
        className={`mt-0.5 text-[0.56em] font-bold ${col.event === "chips" ? "px-2 py-0.5" : ""}`}
        style={col.event === "chips" ? filled : { color: hex("soft"), borderBottom: col.event === "underline" ? `1.5px solid ${hex("chip")}` : undefined }}
      >
        {slide.dateText}
      </p>
    </>
  );
  const verse = (kind: string | undefined, ink: string, soft: string) => (
    <>
      {slide.quote && (
        <p
          className={`mt-1.5 text-[0.62em] leading-[1.4] ${f.fonts.quoteItalic ? "italic" : ""} ${col.quoteBox ? "rounded-md border px-2 py-1" : ""}`}
          style={{ color: ink, fontFamily: family(f.fonts.text), borderColor: soft }}
        >
          “{slide.quote}”
        </p>
      )}
      <p
        className={`mt-1 text-[0.66em] font-bold ${kind === "pill" || kind === "outline" ? "rounded-md px-2 py-0.5" : ""}`}
        style={kind === "pill" ? filled : { color: soft, border: kind === "outline" ? `1px solid ${soft}` : undefined }}
      >
        {slide.footerRef}
      </p>
    </>
  );
  const pp = f.people;
  const label = pp.onBand ? hex("bandLabel") : hex("soft");
  const peopleTop = pp.stack ? (pp.y ?? 2.7) : 7.12 - people.length * 0.4;
  const bottom = Math.min(col.bottom ?? 7.2, pp.stack || pp.onBand ? 7.2 : peopleTop - 0.1);
  return (
    <div className="font-heading-modern absolute inset-0" style={{ color: hex("ink"), background: hex("paper") }}>
      <FrameArt id={id} bgUrl={slide.bgUrl} uid="lon-" />
      <p
        className="text-[0.5em] leading-[1.45] font-bold tracking-[0.1em] whitespace-nowrap uppercase"
        style={{ ...at(f.church.x, f.church.w, f.church.y + 0.03), textAlign: f.church.align, color: hex(f.church.color || "ink") }}
      >
        {/* hệ phái / chi hội mỗi thứ một dòng, như bản dựng */}
        {slide.kicker?.split(" · ").map((t) => <span key={t} className="block">{t}</span>)}
      </p>
      {f.eventAt && <div style={{ ...at(f.eventAt.x, f.eventAt.w, f.eventAt.y), textAlign: f.eventAt.align }}>{event}</div>}
      <div className={`flex flex-col justify-center ${items(col.align)}`} style={{ ...at(col.x, col.w, col.top, bottom), textAlign: col.align }}>
        {!f.eventAt && event}
        {series && <p className="mt-1 text-[0.8em] font-bold" style={{ color: hex("soft") }}>{series}</p>}
        <h2 className="mt-1 leading-[1.22]" style={{ transform: col.rotate ? `rotate(${col.rotate}deg)` : undefined }}>
          {lines.map((t, i) => {
            const font = (i ? f.fonts.theme2 : undefined) ?? f.fonts.theme;
            return (
              <span
                key={i}
                className="block whitespace-nowrap"
                style={{
                  color: hex(i ? "theme2" : "theme"),
                  fontFamily: family(font),
                  fontWeight: FAMILY[font] ? 400 : 700,
                  fontSize: size(t, i),
                  textTransform: f.fonts.scriptFirst && !i ? "none" : "uppercase",
                }}
              >
                {f.fonts.scriptFirst && !i && t === t.toLocaleUpperCase("vi") ? titleCase(t) : t}
              </span>
            );
          })}
        </h2>
        {col.verse !== false && verse(col.ref, hex("ink"), hex("soft"))}
      </div>
      {f.verseAt && (
        <div className="flex flex-col items-start justify-center" style={at(f.verseAt.x, f.verseAt.w, f.verseAt.top, f.verseAt.bottom)}>
          {verse("plain", hex("bandText"), hex("bandLabel"))}
        </div>
      )}
      <div style={{ ...at(pp.x, pp.w, peopleTop), textAlign: pp.align }}>
        {people.map((m) => {
          const [k, ...v] = m.split(": ");
          return (
            <p key={m} className={`text-[0.62em] leading-[1.7] font-bold ${pp.stack ? "mb-2" : "truncate"}`} style={pp.onBand ? { color: hex("bandText") } : undefined}>
              <span className={pp.stack ? "block uppercase" : ""} style={{ color: label }}>
                {k}
                {pp.stack ? "" : ": "}
              </span>
              {v.join(": ")}
            </p>
          );
        })}
      </div>
    </div>
  );
}
