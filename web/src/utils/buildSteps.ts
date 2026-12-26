import type { StepView } from "../components/StepList";
import { VI } from "../i18n/vi";

/** Tiến độ dựng slide, đọc từ các dòng "⏳ Bước n/4" mà build.js in ra (tính từ lần dựng gần nhất trong nhật ký). */
export function buildSteps(logText: string): StepView[] {
  const last = logText.slice(Math.max(0, logText.lastIndexOf("Chạy script: build.js")));
  // nhật ký còn là của lần dựng trước (đã xong) → lần này chưa bắt đầu
  const finished = last.includes("ĐÃ TẠO:");
  const n = finished ? 1 : Number([...last.matchAll(/⏳ Bước (\d)\/\d/g)].pop()?.[1] ?? 1);
  return VI.steps.build.map((label, i) => ({
    key: String(i),
    label,
    state: i + 1 < n ? "done" : i + 1 === n ? "active" : "pending",
  }));
}
