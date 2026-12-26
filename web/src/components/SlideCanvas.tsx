import type { CSSProperties } from "react";
import type { ProgramPalette } from "../types";
import type { PreviewSlide } from "../utils/slideModel";
import { DEFAULT_PALETTE, openingColors, openingHeading } from "../data/defaults";
import { followPalette } from "../utils/followPalette";
import { CreativeOpening, ThemeStrip } from "./CreativeOpening";

interface Props {
  slide: PreviewSlide;
  palette?: ProgramPalette;
  compact?: boolean;
}

// cỡ chữ thông báo trong khung xem, theo build.js: 1 ý/slide → lớn nhất mà vẫn trọn slide (60 → 40pt)
function announcementEm(items: { label?: string; body: string }[]): number {
  if (items.length > 1) return items.length === 2 ? 1.6 : 1.35;
  const len = (items[0]?.label?.length || 0) + (items[0]?.body.length || 0);
  return len > 200 ? 1.4 : len > 150 ? 1.55 : len > 100 ? 1.75 : 2;
}

export function SlideCanvas({ slide, palette, compact = false }: Props) {
  // sáng tạo: mọi slide theo màu giấy, màu chữ, font tựa của slide mở đầu (ảnh mở đầu có chữ sẵn thì không có kiểu để theo)
  const look = slide.followStyle;
  const P = { ...DEFAULT_PALETTE, ...(palette || {}), ...(look ? followPalette(openingColors(look)) : {}) };
  const accent = `#${P.accent}`;
  const base = `#${P.base}`;
  const ivory = `#${P.ivory}`;
  const text = `#${P.text}`;
  const muted = `#${P.muted}`;
  const response = `#${P.response}`;

  const headingFont = look
    ? "opening-heading"
    : slide.design === "hien-dai" ? "font-heading-modern" : "font-heading-classic";

  const scale = compact ? "text-[10px]" : "text-base";
  // mọi slide tựa (mục, Kinh Thánh, thánh ca) dùng chung một kiểu nền:
  // co-dien = mờ nhẹ + tối nhẹ sau chữ ở giữa; hien-dai = tối/mờ nhẹ dần bên trái, rõ bên phải
  const isTitleKind = slide.kind === "title" || slide.kind === "song-title" || slide.kind === "scripture-title";

  if (slide.kind === "theme" || (slide.kind === "opening" && slide.openingStyle && !slide.openingHasText)) {
    return (
      <div className={`relative aspect-video w-full overflow-hidden rounded-lg border border-black/15 shadow-lg select-none ${scale}`}>
        {slide.kind === "theme" ? <ThemeStrip slide={slide} style={slide.followStyle} palette={P} /> : <CreativeOpening slide={slide} style={slide.openingStyle!} />}
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-lg border border-black/15 shadow-lg select-none ${scale}`}
      style={{ backgroundColor: base, color: text, ...(look ? { "--opening-heading": `"${openingHeading(look)}"` } : {}) } as CSSProperties}
    >
      {/* Background image + scrim */}
      {slide.kind === "opening" && slide.openingHasText && slide.bgUrl ? (
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${slide.bgUrl})` }}
        />
      ) : slide.bgUrl && slide.splitImage ? (
        <>
          <div
            className="absolute inset-y-0 right-0 w-[56%] bg-cover bg-center"
            style={{ backgroundImage: `url(${slide.bgUrl})` }}
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${base} 40%, ${base}b3 52%, ${base}00 100%)`,
            }}
          />
        </>
      ) : slide.bgUrl ? (
        <>
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `url(${slide.bgUrl})`,
              // như build: mở đầu thấy trọn ảnh; MỌI slide tựa mờ nhẹ cùng một kiểu; slide lời mờ mạnh
              filter:
                slide.bgSlot === "content"
                  ? "blur(6px)"
                  : slide.bgSlot === "opening"
                    ? "none"
                    : isTitleKind
                      ? slide.design === "hien-dai"
                        ? "none" // hien-dai: chỉ mờ nửa trái (lớp phủ bên dưới)
                        : "blur(1px)"
                      : "blur(2px)",
              transform: "scale(1.06)",
            }}
          />
          {slide.design === "hien-dai" && (slide.bgSlot === "opening" || isTitleKind) && (
            // nửa trái mờ, rõ đều dần sang phải — như leftFade trong build (solid 50%, clearAt 95%)
            <div
              className="absolute inset-0"
              style={{
                backdropFilter: "blur(5px)",
                WebkitBackdropFilter: "blur(5px)",
                maskImage: "linear-gradient(90deg, #000 50%, transparent 95%)",
                WebkitMaskImage: "linear-gradient(90deg, #000 50%, transparent 95%)",
              }}
            />
          )}
          <div
            className="absolute inset-0"
            style={{
              background:
                look
                  ? isTitleKind
                    ? slide.design === "hien-dai"
                      ? `linear-gradient(90deg, ${base}e0 0%, ${base}e0 50%, ${base}00 95%)`
                      : `linear-gradient(180deg, ${base}48 0%, ${base}d0 24%, ${base}d0 76%, ${base}48 100%)`
                    : slide.bgSlot === "content"
                      ? `${base}db`
                      : `${base}c4`
                  : slide.bgSlot === "opening" || isTitleKind
                  ? slide.design === "hien-dai"
                    ? `linear-gradient(90deg, #00000080 0%, #00000080 50%, #00000000 95%)`
                    : `radial-gradient(ellipse 55% 62% at 50% 50%, #00000066 0%, #0000004d 55%, #00000000 100%)`
                  : slide.bgSlot === "content"
                    ? `${base}b8`
                    : `${base}96`,
            }}
          />
        </>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(circle at 80% 25%, ${accent}20 0%, ${base} 68%)`,
          }}
        />
      )}

      {/* Content */}
      <div
        className="relative z-10 flex h-full w-full flex-col justify-between p-[6%]"
        style={{
          // chữ đặt thẳng trên ảnh rõ (co-dien) → bóng đổ đậm, như shadowStrong trong build
          textShadow: !look && slide.design !== "hien-dai" && slide.bgUrl ? "0 2px 10px rgba(0,0,0,0.8)" : undefined,
        }}
      >
        {slide.kind === "opening" && !slide.openingHasText && (
          <div
            className={`flex h-full flex-col justify-between ${
              slide.design === "hien-dai"
                ? "max-w-[66%] items-start text-left"
                : "items-center text-center"
            }`}
          >
            <div>
              {slide.kicker && (
                <p
                  className={`${headingFont} text-[0.75em] font-semibold tracking-[0.16em] uppercase`}
                  style={{ color: accent }}
                >
                  {slide.kicker}
                </p>
              )}
              {slide.subtitle && (
                <p
                  className={`${headingFont} mt-1 text-[1.1em] font-bold`}
                  style={{ color: ivory }}
                >
                  {slide.subtitle}
                </p>
              )}
            </div>

            <div>
              <h2
                className={`${headingFont} text-[2.5em] leading-[1.08] font-bold`}
                style={{ color: accent }}
              >
                {slide.title}
              </h2>
              {slide.footerRef && (
                <p className="mt-2 text-[0.95em] italic" style={{ color: ivory }}>
                  {slide.footerRef}
                </p>
              )}
            </div>

            <div className="space-y-0.5 text-[0.78em]" style={{ color: muted }}>
              {slide.dateText && <p className="font-medium">{slide.dateText}</p>}
              {(slide.metaLines || []).map((m, idx) => (
                <p key={idx}>{m}</p>
              ))}
            </div>
          </div>
        )}

        {(slide.kind === "title" ||
          slide.kind === "song-title" ||
          slide.kind === "scripture-title") && (
          <div
            className={`flex h-full flex-col justify-center ${
              slide.splitImage || slide.design === "hien-dai"
                ? "max-w-[60%] items-start text-left"
                : "items-center text-center"
            }`}
          >
            {slide.design === "hien-dai" && (
              <div
                className="mb-3 h-1 w-14 rounded-full"
                style={{ backgroundColor: accent }}
              />
            )}
            {slide.design === "co-dien" && !slide.splitImage && (
              <div className="mb-2 flex items-center gap-2" style={{ color: accent }}>
                <span className="h-px w-8 bg-current opacity-60" />
                <span className="text-[0.9em]">✝</span>
                <span className="h-px w-8 bg-current opacity-60" />
              </div>
            )}
            {slide.kicker && (
              <p
                className={`mb-2 text-[0.95em] tracking-[0.14em] uppercase ${headingFont} font-bold`}
                style={{ color: accent }}
              >
                {slide.kicker}
              </p>
            )}
            <h2
              className={`${headingFont} text-[2.25em] leading-[1.12] font-bold`}
              style={{ color: ivory }}
            >
              {slide.title}
            </h2>
            {(slide.person || slide.subtitle) && (
              <p className="mt-3 text-[1em]" style={{ color: muted }}>
                {slide.person || slide.subtitle}
              </p>
            )}
          </div>
        )}

        {(slide.kind === "song-lyrics" ||
          slide.kind === "scripture-verse" ||
          slide.kind === "reading") && (
          <div className="flex h-full flex-col">
            {slide.header && (
              <div
                className={`mb-2 ${
                  slide.design === "hien-dai" ? "text-left" : "text-center"
                }`}
              >
                <span
                  className={`${headingFont} text-[0.78em] font-semibold tracking-[0.12em] uppercase`}
                  style={{ color: accent }}
                >
                  {slide.header}
                </span>
              </div>
            )}
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
              {(slide.runs || []).map((r, i) => (
                <p
                  key={i}
                  className={`text-[1.45em] leading-[1.28] ${r.italic ? "italic" : ""} ${
                    r.bold ? "font-bold" : "font-medium"
                  }`}
                  style={{ color: r.accent ? response : text }}
                >
                  {r.verseNum ? (
                    <sup className="mr-1.5 font-bold" style={{ color: accent }}>
                      {r.verseNum}
                    </sup>
                  ) : null}
                  {r.text}
                </p>
              ))}
            </div>
          </div>
        )}

        {slide.kind === "announcements" && (
          <div className="flex h-full flex-col">
            {slide.header && (
              <p
                className={`${headingFont} mb-4 text-[0.9em] font-bold tracking-wider uppercase ${
                  slide.design === "co-dien" ? "text-center" : "text-left"
                }`}
                style={{ color: accent }}
              >
                {slide.header}
              </p>
            )}
            {/* như build.js: 1 thông báo/slide → chữ lớn (55–60pt); các ý ngắn gộp chung thì nhỏ dần */}
            <div
              className="flex flex-1 flex-col justify-center gap-[0.6em] text-left"
              style={{ fontSize: `${announcementEm(slide.bulletItems || [])}em` }}
            >
              {(slide.bulletItems || []).map((b, i) => (
                <div key={i} className="flex items-start gap-[0.45em]">
                  <span
                    className="mt-[0.42em] h-[0.32em] w-[0.32em] shrink-0 rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                  <div className="leading-snug">
                    {b.label && (
                      <p className="font-bold" style={{ color: accent }}>
                        {b.label}
                      </p>
                    )}
                    <p>{b.body}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {slide.kind === "sermon-title" && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            {slide.kicker && (
              <p
                className={`${headingFont} mb-2 text-[0.9em] font-bold tracking-[0.16em] uppercase`}
                style={{ color: accent }}
              >
                {slide.kicker}
              </p>
            )}
            <h2
              className={`${headingFont} text-[2.2em] leading-tight font-bold`}
              style={{ color: accent }}
            >
              {slide.title}
            </h2>
            {slide.subtitle && (
              <p className={`${headingFont} mt-2 text-[1.1em] italic`} style={{ color: ivory }}>
                {slide.subtitle}
              </p>
            )}
            {slide.runs && (
              <p className="mt-4 max-w-[85%] text-[0.98em] italic" style={{ color: text }}>
                {slide.runs.map((r) => r.text).join(" ")}
              </p>
            )}
            {slide.footerRef && (
              <p className="mt-1 text-[0.85em] font-semibold" style={{ color: accent }}>
                ({slide.footerRef})
              </p>
            )}
            {slide.person && (
              <p className="mt-4 text-[0.95em]" style={{ color: muted }}>
                {slide.person}
              </p>
            )}
          </div>
        )}

        {slide.kind === "sermon-point" && (
          <div className="flex h-full flex-col items-center justify-between text-center">
            <p className="text-[0.75em]" style={{ color: muted }}>
              {slide.header}
            </p>
            <div>
              {slide.kicker && (
                <p className={`${headingFont} mb-2 text-[2em] font-bold`} style={{ color: accent }}>
                  {slide.kicker}
                </p>
              )}
              <p className="text-[1.6em] leading-snug font-bold">{slide.title}</p>
            </div>
            <p className={`${headingFont} text-[1em] italic`} style={{ color: accent }}>
              {slide.footerRef || ""}
            </p>
          </div>
        )}

        {slide.kind === "closing" && (
          <div className="flex h-full flex-col items-center justify-between text-center">
            <div />
            <div>
              <h2 className={`${headingFont} text-[2.4em] font-bold`} style={{ color: accent }}>
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  className={`${headingFont} mx-auto mt-3 max-w-[85%] text-[1.15em] whitespace-pre-line italic`}
                  style={{ color: ivory }}
                >
                  {slide.subtitle}
                </p>
              )}
            </div>
            <p
              className={`${headingFont} text-[0.72em] tracking-widest uppercase`}
              style={{ color: muted }}
            >
              {slide.kicker}
            </p>
          </div>
        )}

        {slide.kind === "pdf-bullets" && (
          <div className="flex h-full flex-col">
            <div className={`mb-3 border-b border-white/15 pb-2 ${slide.design === "co-dien" ? "text-center" : "text-left"}`}>
              <h3 className={`${headingFont} text-[1.45em] font-bold`} style={{ color: accent }}>
                {slide.title}
              </h3>
            </div>
            <div className="flex flex-1 flex-col justify-center gap-3 text-left">
              {(slide.bulletItems || []).map((b, i) => (
                <div key={i} className="flex items-start gap-3">
                  <span
                    className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                  <p className="text-[1.1em] leading-snug">{b.body}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {slide.kind === "pdf-quote" && (
          <div className="flex h-full flex-col items-center justify-between text-center">
            <p className={`${headingFont} text-[0.85em] font-bold tracking-widest uppercase`} style={{ color: accent }}>
              {slide.header}
            </p>
            <p className={`${headingFont} max-w-[88%] text-[1.55em] leading-snug italic`} style={{ color: ivory }}>
              “{slide.title}”
            </p>
            <p className="text-[0.85em]" style={{ color: muted }}>
              {slide.footerRef ? `— ${slide.footerRef}` : ""}
            </p>
          </div>
        )}

        {slide.kind === "missing" && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="rounded-xl border-2 border-dashed border-amber-400/70 bg-amber-950/50 px-6 py-4">
              <p className="text-[1.4em] font-bold text-amber-300">⚠️ {slide.title}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
