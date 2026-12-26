import { useEffect, useState } from "react";
import { autoPalette, isPaletteAuto } from "../data/defaults";
import * as api from "../services/api";
import type { Program, ProgramPalette, SeasonInfo } from "../types";

/** dịp lễ đang áp dụng cho chương trình (tự nhận diện hoặc chọn tay) */
export function activeSeasonId(program: Program, info: SeasonInfo | null): string | null {
  const pick = program.season || "auto";
  if (pick === "none") return null;
  return info?.seasons.find((x) => x.id === (pick === "auto" ? info.detected?.id : pick))?.id || null;
}

/**
 * Nhận diện dịp lễ và tự đặt bảng màu. Chạy ở khung Chặng 2 (không ở riêng một tab) để vừa vào là đúng màu,
 * kể cả khi dựng slide mà chưa mở tab "Giao diện & ảnh nền".
 */
export function useAutoPalette(program: Program, pal: ProgramPalette & { accent: string; base: string }, onChangeProgram: (next: Program) => void) {
  const [seasonInfo, setSeasonInfo] = useState<SeasonInfo | null>(null);
  // server nhận diện theo ngày + chủ đề (library/mua-le.yaml); chỉ gọi lại khi các trường liên quan đổi
  const seasonKey = JSON.stringify([program.date, program.type, program.theme, program.title, program.keyVerseRef, program.items.map((i) => i.title)]);
  const first = seasonInfo === null;
  useEffect(() => {
    let alive = true;
    const t = setTimeout(
      () => {
        api
          .detectSeasons(program)
          .then((r) => alive && setSeasonInfo(r))
          .catch(() => alive && setSeasonInfo({ seasons: [], detected: null }));
      },
      first ? 0 : 400, // lần đầu nhận diện ngay; sau đó chờ người dùng gõ xong
    );
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasonKey]);

  const auto = isPaletteAuto(program);
  const pick = autoPalette(program, activeSeasonId(program, seasonInfo));
  const same = pick.accent.toUpperCase() === pal.accent.toUpperCase() && pick.base.toUpperCase() === pal.base.toUpperCase();
  // đợi nhận diện dịp xong để không nhảy màu hai lần
  useEffect(() => {
    if (!auto || !seasonInfo || same) return;
    onChangeProgram({ ...program, paletteAuto: true, palette: { ...pal, accent: pick.accent, base: pick.base } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, seasonInfo, pick.name]);
  return seasonInfo;
}
