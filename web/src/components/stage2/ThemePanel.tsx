import { BookmarkPlus, Check, ImageIcon, Library, Loader2, Upload, Wand2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { VI, fmt } from "../../i18n/vi";
import * as api from "../../services/api";
import { PALETTE_PRESETS, autoPalette, isPaletteAuto, suggestPalettes } from "../../data/defaults";
import type { Program, ProgramPalette, SeasonInfo, SlideDesign } from "../../types";
import { Segmented } from "./ItemRow";

interface Props {
  program: Program;
  pal: Required<Pick<ProgramPalette, "accent" | "base">> & ProgramPalette;
  onChangeProgram: (next: Program) => void;
  slotNames: string[];
  bgUrlMap: Record<string, string>;
  uploadingSlot: string | null;
  savedSlotNotice: { slot: string; ok: boolean; text: string } | null;
  onFile: (slot: string, file: File | undefined) => void;
  onLibrary: (slot: string) => void;
  onPrompt: (slot: string) => void;
  onSaveToLibrary: (slot: string) => void;
  onClear: (slot: string) => void;
  onAddSlot: () => void;
  onRemoveLastSlot: () => void;
}

const HEAD = "text-sm font-semibold";

export function ThemePanel({
  program,
  pal,
  onChangeProgram,
  slotNames,
  bgUrlMap,
  uploadingSlot,
  savedSlotNotice,
  onFile,
  onLibrary,
  onPrompt,
  onSaveToLibrary,
  onClear,
  onAddSlot,
  onRemoveLastSlot,
}: Props) {
  const W = VI.ws;
  const accent = `#${pal.accent}`;
  const base = `#${pal.base}`;
  // chọn tay → tắt chế độ tự động
  const setPal = (patch: Partial<ProgramPalette>) =>
    onChangeProgram({ ...program, paletteAuto: false, palette: { ...pal, ...patch } });

  // nút biểu tượng + chữ nhỏ bên dưới
  const isOn = (p: { accent: string; base: string }) =>
    p.accent.toUpperCase() === pal.accent.toUpperCase() && p.base.toUpperCase() === pal.base.toUpperCase();
  const swatch = (p: { accent: string; base: string }, size: number) => (
    <span
      className="grid shrink-0 place-items-center rounded-full border border-black/10"
      style={{ width: size, height: size, background: `#${p.base}` }}
    >
      <span className="rounded-full" style={{ width: size * 0.38, height: size * 0.38, background: `#${p.accent}` }} />
    </span>
  );
  const iconBtn =
    "flex min-w-[58px] shrink-0 flex-col items-center gap-0.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-1 pt-1.5 pb-1 text-[var(--gold-primary)] hover:border-[var(--gold-primary)]";
  const cap = "text-[10px] leading-tight font-medium text-[var(--text-body)]";

  // Dịp lễ: server nhận diện theo ngày + chủ đề (library/mua-le.yaml); chỉ gọi lại khi các trường liên quan đổi
  const [seasonInfo, setSeasonInfo] = useState<SeasonInfo | null>(null);
  const seasonKey = JSON.stringify([
    program.date,
    program.type,
    program.theme,
    program.title,
    program.keyVerseRef,
    program.items.map((i) => i.title),
  ]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api
        .detectSeasons(program)
        .then((r) => alive && setSeasonInfo(r))
        .catch(() => alive && setSeasonInfo({ seasons: [], detected: null }));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonKey]);
  const seasonPick = program.season || "auto";
  const activeSeason = seasonInfo?.seasons.find((x) => x.id === (seasonPick === "auto" ? seasonInfo.detected?.id : seasonPick));
  const seasonId = seasonPick === "none" ? null : activeSeason?.id || null;
  // bảng màu hợp chủ đề: dịp lễ đang dùng > từ khoá ở chủ đề / tiêu đề / tên mục > tháng
  const suggested = suggestPalettes(program, seasonId);
  const auto = isPaletteAuto(program);
  const autoPick = autoPalette(program, seasonId);
  // Tự động: đổi bảng màu theo gợi ý đứng đầu (đợi nhận diện dịp xong để không nhảy màu hai lần)
  useEffect(() => {
    if (!auto || !seasonInfo || isOn(autoPick)) return;
    onChangeProgram({ ...program, paletteAuto: true, palette: { ...pal, accent: autoPick.accent, base: autoPick.base } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, seasonInfo, autoPick.name]);
  const current = PALETTE_PRESETS.find((p) => isOn(p));
  const [customOpen, setCustomOpen] = useState(false);
  return (
    <div className="flex flex-col gap-5 p-4">
      {/* Phong cách */}
      <div className="flex flex-col gap-2">
        <span className={HEAD}>{W.styleTitle}</span>
        <Segmented<SlideDesign>
          value={program.design === "hien-dai" ? "hien-dai" : "co-dien"}
          onChange={(d) => onChangeProgram({ ...program, design: d })}
          options={(["co-dien", "hien-dai"] as const).map((d) => ({
            value: d,
            label: VI.stage1.styles[d].name,
          }))}
        />
      </div>

      {/* Ảnh nền: thả ảnh vào ô để thay; các thao tác hiện sẵn */}
      <div className="flex flex-col gap-2">
        <span className={HEAD}>{W.bgTitle}</span>
        {slotNames.map((slot, idx) => {
          const isMain = idx === 0;
          const imgUrl = bgUrlMap[slot];
          const busy = uploadingSlot === slot;
          const inputId = `bg-upload-${slot}`;
          const isLast = idx === slotNames.length - 1;
          const name = isMain ? W.mainSlot : fmt(W.extraSlot, { n: idx });
          return (
            <div
              key={slot}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                onFile(slot, e.dataTransfer.files?.[0]);
              }}
              className="flex flex-col gap-2 rounded-xl border border-[var(--border-warm)] bg-[var(--bg-white)] p-2"
            >
              <input
                id={inputId}
                type="file"
                accept="image/*,.heic,.heif"
                className="hidden"
                onChange={(e) => {
                  onFile(slot, e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="flex items-center gap-2.5">
                <label
                  htmlFor={inputId}
                  title={W.uploadImage}
                  className="grid aspect-video w-[104px] shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg"
                  style={{ background: base, border: imgUrl ? "none" : `1px dashed ${accent}` }}
                >
                  {busy ? (
                    <Loader2 className="h-5 w-5 animate-spin" style={{ color: accent }} />
                  ) : imgUrl ? (
                    <img src={imgUrl} alt={name} className="h-full w-full object-cover" />
                  ) : (
                    <ImageIcon className="h-5 w-5" style={{ color: accent }} strokeWidth={1.8} />
                  )}
                </label>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-semibold" title={isMain ? (program.openingHasText ? W.mainUseTextIn : W.mainUse) : W.extraUse}>
                      {name}
                    </span>
                    {!isMain && isLast && idx > 1 && !imgUrl && (
                      <button
                        type="button"
                        onClick={onRemoveLastSlot}
                        className="ml-auto text-[11.5px] text-[var(--text-muted)] hover:text-[var(--danger)]"
                      >
                        {W.removeSlot}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <label htmlFor={inputId} title={W.uploadImage} aria-label={W.uploadImage} className={`${iconBtn} cursor-pointer`}>
                      <Upload className="h-4 w-4" />
                      <span className={cap}>{W.bgBtn.upload}</span>
                    </label>
                    <button type="button" title={W.fromLibrary} aria-label={W.fromLibrary} onClick={() => onLibrary(slot)} className={iconBtn}>
                      <Library className="h-4 w-4" />
                      <span className={cap}>{W.bgBtn.library}</span>
                    </button>
                    <button type="button" title={W.aiPrompt} aria-label={W.aiPrompt} onClick={() => onPrompt(slot)} className={iconBtn}>
                      <Wand2 className="h-4 w-4" />
                      <span className={cap}>{W.bgBtn.prompt}</span>
                    </button>
                    {imgUrl && (
                      <>
                        {/* ảnh chính có chữ sẵn: không cho lưu làm nền chung */}
                        {!(isMain && program.openingHasText) && (
                          <button
                            type="button"
                            title={W.saveToLibrary}
                            aria-label={W.saveToLibrary}
                            disabled={busy}
                            onClick={() => onSaveToLibrary(slot)}
                            className={iconBtn}
                          >
                            {savedSlotNotice?.slot === slot && savedSlotNotice.ok ? (
                              <Check className="h-4 w-4 text-[var(--ok-text)]" />
                            ) : (
                              <BookmarkPlus className="h-4 w-4" />
                            )}
                            <span className={cap}>{W.bgBtn.save}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          title={W.clearImage}
                          aria-label={W.clearImage}
                          onClick={() => onClear(slot)}
                          className={`${iconBtn} text-[var(--danger)]`}
                        >
                          <X className="h-4 w-4" />
                          <span className={`${cap} text-[var(--danger)]`}>{W.bgBtn.clear}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
              {savedSlotNotice?.slot === slot && (
                <p className={`text-[12px] ${savedSlotNotice.ok ? "text-[var(--ok-text)]" : "text-[var(--warn-text)]"}`}>
                  {savedSlotNotice.text}
                </p>
              )}
              {isMain && (
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--text-body)]">
                  <input
                    type="checkbox"
                    checked={Boolean(program.openingHasText)}
                    onChange={(e) => onChangeProgram({ ...program, openingHasText: e.target.checked })}
                    className="m-0 h-4 w-4 shrink-0 accent-[var(--gold-primary)]"
                  />
                  {W.openingHasText}
                </label>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={onAddSlot}
          className="h-9 rounded-xl border border-dashed border-[#D9C6A2] text-[12.5px] font-semibold text-[var(--gold-primary)] hover:bg-[var(--bg-tint)]"
        >
          {W.addExtraSlot}
        </button>

      </div>

      {/* Bảng màu: một hàng ô màu chọn lọc; dấu chấm = hợp chủ đề */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className={HEAD}>{W.paletteTitle}</span>
          <button
            type="button"
            aria-pressed={auto}
            title={W.paletteAutoHint}
            onClick={() => onChangeProgram({ ...program, paletteAuto: !auto })}
            className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-semibold ${
              auto
                ? "border-[var(--gold-primary)] bg-[var(--bg-tint)] text-[var(--gold-ink)]"
                : "border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--text-muted)]"
            }`}
          >
            {auto && <Check size={12} />}
            {W.paletteAuto}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {PALETTE_PRESETS.map((p) => {
            const hit = suggested.some((x) => x.name === p.name);
            return (
              <button
                key={p.name}
                type="button"
                title={`${p.name} — ${p.hint}${hit ? ` · ${W.paletteFits}` : ""}`}
                aria-label={`${p.name} — ${p.hint}`}
                aria-pressed={isOn(p)}
                onClick={() => setPal({ accent: p.accent, base: p.base })}
                className="relative rounded-full"
                style={{ boxShadow: isOn(p) ? "0 0 0 2px var(--bg-paper), 0 0 0 4px var(--gold-primary)" : "none" }}
              >
                {swatch(p, 30)}
                {hit && (
                  <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-paper)] bg-[var(--gold-primary)]" />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="min-w-0 truncate text-[var(--text-body)]">
            {current ? (
              <>
                <b className="font-semibold">{current.name}</b>
                <span className="text-[var(--text-muted)]"> · {current.hint}</span>
              </>
            ) : (
              <span className="text-[var(--text-muted)]">{W.paletteCustom}</span>
            )}
          </span>
          <button
            type="button"
            onClick={() => setCustomOpen((v) => !v)}
            className="shrink-0 text-[11.5px] font-semibold text-[var(--gold-primary)] hover:underline"
          >
            {customOpen ? W.paletteCustomClose : W.paletteCustomOpen}
          </button>
        </div>
        {customOpen && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["accent", W.accent, accent],
                ["base", W.fallbackBg, base],
              ] as const
            ).map(([key, label, color]) => (
              <label
                key={key}
                title={`${label} ${color.toUpperCase()}`}
                className="relative flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] px-2 text-[12px] text-[var(--text-body)]"
              >
                <span className="h-4 w-4 rounded-[4px] border border-black/10" style={{ background: color }} />
                {label}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setPal({ [key]: e.target.value.slice(1).toUpperCase() })}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
