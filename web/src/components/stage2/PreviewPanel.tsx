import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { VI, fmt } from "../../i18n/vi";
import type { Program, ProgramPalette } from "../../types";
import type { PreviewSlide } from "../../utils/slideModel";
import { SlideCanvas } from "../SlideCanvas";
import { DEFAULT_PALETTE } from "../../data/defaults";

export interface SlideGroup {
  itemIdx: number;
  first: number;
  count: number;
  missing: boolean;
}

/** Gom các slide liền nhau của cùng một Mục (−1 là slide mở đầu; slide chủ đề có ô riêng). */
export function groupSlides(slides: PreviewSlide[]): SlideGroup[] {
  const groups: SlideGroup[] = [];
  slides.forEach((s, i) => {
    const key = s.itemIdx ?? -1;
    const last = groups[groups.length - 1];
    if (last && last.itemIdx === key && s.kind !== "theme") {
      last.count += 1;
      last.missing ||= Boolean(s.isMissing);
    } else {
      groups.push({ itemIdx: key, first: i, count: 1, missing: Boolean(s.isMissing) });
    }
  });
  return groups;
}

const THUMB_W = 128;
const THUMB_SCALE = 0.2;

function MiniSlide({ slide, palette }: { slide: PreviewSlide; palette?: ProgramPalette }) {
  return (
    <span
      className="pointer-events-none block overflow-hidden rounded-[7px]"
      style={{ width: THUMB_W, height: (THUMB_W * 9) / 16 }}
    >
      <span
        className="block"
        style={{ width: THUMB_W / THUMB_SCALE, transform: `scale(${THUMB_SCALE})`, transformOrigin: "top left" }}
      >
        <SlideCanvas slide={slide} palette={palette} />
      </span>
    </span>
  );
}

interface Props {
  program: Program;
  slides: PreviewSlide[];
  groups: SlideGroup[];
  activeIdx: number;
  onSelect: (slideIdx: number) => void;
}

export function PreviewPanel({ program, slides, groups, activeIdx, onSelect }: Props) {
  const W = VI.ws;
  const [touchX, setTouchX] = useState<number | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const active = slides[activeIdx];

  // Cuộn ngang dải hình nhỏ tới Mục đang xem, không cuộn cả trang.
  useEffect(() => {
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>('[data-active="true"]');
    if (!strip || !el) return;
    const left = el.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + el.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: left - strip.clientWidth / 2 + el.offsetWidth / 2, behavior: "smooth" });
    }
  }, [activeIdx]);
  if (!active) return null;

  const activeItem = active.itemIdx !== undefined && active.itemIdx >= 0 ? program.items[active.itemIdx] : null;
  const label = activeItem
    ? `${fmt(W.itemLabel, { n: activeItem.n ?? (active.itemIdx ?? 0) + 1 })} · ${activeItem.title}`
    : active.kind === "theme" ? W.themeSlide : W.openingSlide;

  const go = (d: -1 | 1) => onSelect(Math.min(slides.length - 1, Math.max(0, activeIdx + d)));

  const navBtn =
    "grid h-11 w-24 place-items-center rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-white)] text-[var(--text-body)] hover:border-[var(--gold-primary)] hover:text-[var(--gold-primary)] disabled:opacity-40 sm:w-32";

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-warm)] bg-[var(--bg-paper)] p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold">{W.previewTitle}</span>
        <span className="min-w-0 truncate text-[13px] text-[var(--text-muted)]">{label}</span>
      </div>

      <div
        onTouchStart={(e) => setTouchX(e.changedTouches[0]?.clientX ?? null)}
        onTouchEnd={(e) => {
          if (touchX === null) return;
          const dx = (e.changedTouches[0]?.clientX ?? 0) - touchX;
          if (dx < -40) go(1);
          if (dx > 40) go(-1);
          setTouchX(null);
        }}
      >
        <SlideCanvas slide={active} palette={program.palette} />
      </div>

      {/* chuyển slide ngay dưới khung xem: nút lớn, dễ bấm */}
      <div className="flex items-center gap-2">
        <button type="button" aria-label={W.prevSlide} disabled={activeIdx <= 0} onClick={() => go(-1)} className={navBtn}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="flex-1 text-center text-[13px] font-medium tabular-nums text-[var(--text-muted)]">
          {fmt(W.slideOf, { i: activeIdx + 1, n: slides.length })}
        </span>
        <button
          type="button"
          aria-label={W.nextSlide}
          disabled={activeIdx >= slides.length - 1}
          onClick={() => go(1)}
          className={navBtn}
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="rounded-[10px] bg-[var(--bg-tint)] px-3 py-2.5 text-[12.5px] text-[var(--text-body)]">
        <strong className="font-semibold text-[var(--text-muted)]">{W.notes}</strong> {active.notes}
      </div>

      <div ref={stripRef} className="flex gap-2.5 overflow-x-auto px-0.5 pt-1 pb-1.5">
        {groups.map((g) => {
          const it = g.itemIdx >= 0 ? program.items[g.itemIdx] : null;
          const on = activeIdx >= g.first && activeIdx < g.first + g.count;
          const name = it ? fmt(W.itemLabel, { n: it.n ?? g.itemIdx + 1 }) : slides[g.first].kind === "theme" ? W.themeThumb : W.openingThumb;
          const text = (g.missing ? W.missingPrefix : "") + name;
          return (
            <button
              key={`${g.itemIdx}-${g.first}`}
              type="button"
              aria-label={text}
              title={it?.title}
              data-active={on}
              onClick={() => onSelect(g.first)}
              className="flex w-32 shrink-0 flex-col gap-[5px] text-left"
            >
              <span
                className="relative block rounded-[7px]"
                style={{ boxShadow: `0 0 0 2px ${on ? `#${program.palette?.accent || DEFAULT_PALETTE.accent}` : "transparent"}` }}
              >
                <MiniSlide slide={slides[g.first]} palette={program.palette} />
                {g.count > 1 && (
                  <span className="absolute right-1 bottom-1 rounded bg-[#F4EEE2] px-1 text-[10px] font-bold text-[#2A2118]">
                    ×{g.count}
                  </span>
                )}
              </span>
              <span
                className={`truncate text-[11.5px] font-medium ${
                  g.missing ? "text-[var(--warn-text)]" : on ? "text-[var(--text-ink)]" : "text-[var(--text-muted)]"
                }`}
              >
                {text}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
