import { FRAMES, PAINTED_STYLES, openingColors, openingHeading } from "../data/defaults";
import type { OpeningStyle, ProgramPalette } from "../types";
import type { PreviewSlide } from "../utils/slideModel";
import { followPalette } from "../utils/followPalette";
import { FrameArt, OpeningFrame, family, titleCase } from "./OpeningFrame";

/** Chủ đề kiểu áp phích: dòng đầu ngắn và lớn hơn (bản dựng thật đo chữ và chia dòng kỹ hơn). */
function splitTheme(theme: string): string[] {
  const words = theme.split(/\s+/).filter(Boolean);
  if (words.length < 3) return [theme];
  let cut = Math.max(1, Math.floor(words.length * 0.45));
  // không để dòng kết thúc bằng từ nối ("ĐẶC TÍNH VÀ / KỸ NĂNG…")
  if (cut > 1 && /^(và|của|là|trong|cho|với|từ|đến|những|các|được|để)$/i.test(words[cut - 1])) cut--;
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
}

/** Khung xem trước slide mở đầu của phong cách "Sáng tạo" — gần đúng với opening-creative.js của lõi. */
export function CreativeOpening({ slide, style }: { slide: PreviewSlide; style: OpeningStyle }) {
  if (style in FRAMES) return <OpeningFrame slide={slide} id={style} splitTheme={splitTheme} />;
  const st = PAINTED_STYLES[style as keyof typeof PAINTED_STYLES];
  const c = st.colors;
  const centred = st.layout === "centre";
  const left = st.layout === "airy";
  const night = st.layout === "night";
  const poster = st.layout === "poster";
  const lines = splitTheme(slide.title || "");
  const size = (t: string, max: number) => `${Math.min(max, (centred ? 38 : 36) / Math.max(6, t.length))}em`;
  const veil = centred
    ? `radial-gradient(ellipse 60% 85% at 50% 50%, ${c.paper}d9 60%, ${c.paper}00 100%)`
    : `linear-gradient(90deg, ${c.paper}cc 48%, ${c.paper}00 74%)`;
  const event = (
    <>
      <p className="text-[0.85em] font-bold tracking-[0.1em]" style={{ color: c.ink }}>
        {slide.subtitle}
      </p>
      <p className="font-heading-classic text-[0.72em] italic" style={{ color: c.soft }}>
        {slide.dateText}
      </p>
    </>
  );
  return (
    <div className="font-heading-modern absolute inset-0" style={{ backgroundColor: c.paper, color: c.ink }}>
      {slide.bgUrl && (
        <>
          <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${slide.bgUrl})` }} />
          <div className="absolute inset-0" style={{ background: veil }} />
        </>
      )}
      <div
        className={`absolute top-[5%] flex flex-col justify-between ${poster ? "bottom-[17%]" : "bottom-[4%]"} ${
          centred ? "inset-x-[21%] text-center" : left ? "left-[5.5%] w-[52%] text-left" : "left-[4%] w-[52%] text-center"
        }`}
      >
        <p className={`text-[0.62em] font-bold tracking-[0.12em] uppercase ${night ? "text-left" : ""}`}>{slide.kicker}</p>
        <div>
          {!night && event}
          <h2 className="font-heading-classic mt-1 leading-[1.18] font-bold">
            {lines.map((t, i) => (
              <span key={i} className="block" style={{ color: i ? c.theme2 : c.theme, fontSize: size(t, i ? 3 : 4) }}>
                {t}
              </span>
            ))}
          </h2>
          {slide.quote && <p className="font-heading-classic mt-1.5 text-[0.72em] leading-[1.4]">“{slide.quote}”</p>}
          <p className="font-heading-classic mt-1 text-[0.75em] font-bold" style={{ color: c.soft }}>
            {slide.footerRef}
          </p>
        </div>
        {!poster && <People slide={slide} label={night ? c.theme2 : c.soft} />}
      </div>
      {night && <div className="absolute top-[5%] right-[4%] w-[40%] text-center">{event}</div>}
      {poster && (
        <div
          className="absolute inset-x-0 bottom-0 flex h-[15%] items-center justify-center text-center"
          style={{ backgroundColor: c.band, color: c.bandText, borderTop: `2px solid ${c.bandLabel}` }}
        >
          <People slide={slide} label={c.bandLabel || c.soft} />
        </div>
      )}
    </div>
  );
}

/** Slide chủ đề: chủ đề + câu gốc trong dải trên cùng, phần dưới là nền mở đầu làm nhạt (như drawOpening với data.strip). */
export function ThemeStrip({ slide, style, palette }: { slide: PreviewSlide; style?: OpeningStyle; palette: Required<ProgramPalette> }) {
  // Cổ điển / Hiện đại: màu theo bảng màu chương trình (plainStyle của lõi)
  const colors = style
    ? openingColors(style)
    : { paper: palette.base, ink: palette.text, theme: palette.accent, theme2: palette.ivory, soft: palette.muted };
  const hex = (k: string) => `#${(colors[k] || "").replace("#", "")}`;
  const paper = hex("paper");
  const fonts = style && style in FRAMES ? FRAMES[style].fonts : null;
  const heading = fonts?.theme ?? (style ? openingHeading(style) : slide.design === "hien-dai" ? "Montserrat" : "Playfair Display");
  const [, series, rest] = /^(.{3,}?:)\s+(.+)$/.exec(slide.title || "") ?? ["", "", slide.title || ""];
  const right = slide.quote || slide.footerRef;
  return (
    <div className="font-heading-modern absolute inset-0" style={{ backgroundColor: paper, color: hex("ink") }}>
      {/* hình chìm như bản dựng, để đặt nội dung bài giảng lên không bị rối */}
      <div className="absolute inset-0" style={{ filter: "blur(0.06em)" }}>
        {style && style in FRAMES ? (
          <FrameArt id={style} bgUrl={slide.bgUrl} uid="chu-de-" />
        ) : (
          slide.bgUrl && <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${slide.bgUrl})` }} />
        )}
      </div>
      <div
        className="absolute inset-0"
        style={{ background: `linear-gradient(180deg, ${paper}e8 20%, ${paper}e0 36%)` }}
      />
      <div className="absolute inset-x-[3.4%] top-[3%] flex items-center gap-[2%]">
        <h2 className={`${right ? "w-[28%]" : "w-full"} shrink-0 leading-[1.22]`}>
          {series && (
            <span className="block text-[0.45em] font-bold" style={{ color: hex("soft") }}>
              {series}
            </span>
          )}
          {splitTheme(rest).map((t, i) => {
            const font = (i ? fonts?.theme2 : undefined) ?? heading;
            const script = fonts?.scriptFirst && !i;
            return (
              <span
                key={i}
                className="block"
                style={{
                  color: hex(i ? "theme2" : "theme"),
                  fontFamily: family(font),
                  fontWeight: font === "Anton" || font === "Pacifico" ? 400 : 700,
                  fontSize: `${Math.min(i ? 0.85 : 1, 14 / Math.max(6, t.length))}em`,
                }}
              >
                {script ? titleCase(t) : t}
              </span>
            );
          })}
        </h2>
        {right && (
          <>
            <span className="w-[0.3%] self-stretch" style={{ backgroundColor: style ? `#${followPalette(colors).accent}` : hex("theme") }} />
            <div className="flex-1 text-center">
              {slide.quote && (
                <p className={`text-[0.6em] leading-[1.35] ${fonts?.quoteItalic ? "italic" : ""}`} style={{ fontFamily: family(fonts?.text ?? (style ? "Playfair Display" : "Be Vietnam Pro")) }}>
                  “{slide.quote}”
                </p>
              )}
              {slide.footerRef && (
                <p className="text-[0.45em] font-bold" style={{ color: hex("soft") }}>
                  ({slide.footerRef})
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function People({ slide, label }: { slide: PreviewSlide; label: string }) {
  return (
    <div className="flex w-full gap-3">
      {[...(slide.metaLines || [])].reverse().map((m) => {
        const [k, ...v] = m.split(": ");
        return (
          <div key={m} className="flex-1">
            <p className="text-[0.5em] font-bold tracking-[0.12em] uppercase" style={{ color: label }}>
              {k}
            </p>
            <p className="font-heading-classic text-[0.8em] font-bold">{v.join(": ")}</p>
          </div>
        );
      })}
    </div>
  );
}
