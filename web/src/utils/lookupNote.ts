/**
 * Đọc báo cáo của lookup-db.js (khi tra một mục Kinh Thánh) thành lời báo ngắn + các tham chiếu đề xuất.
 * lookup-db.js ghi gợi ý trong ngoặc kép: `… — Gợi ý: "Giăng 3:16" | "Giăng 3:1"`,
 * hoặc khi mặc định sách thứ nhất: `[MẶC ĐỊNH: … nếu là sách thứ hai thì đổi thành "II Cô-rinh-tô 12:1"]`.
 */
export interface LookupNote {
  text: string;
  /** tham chiếu đề xuất, bấm để tra lại */
  fixes: string[];
}

const REF_RE = /\d+\s*:\s*\d/;

export function scriptureNoteFromReport(report: string | null | undefined): LookupNote | null {
  const line = (report || "").split("\n").find((l) => /^⚠️\s*Kinh Thánh\b/.test(l.trim()));
  if (!line) return null;
  const body = line.trim().replace(/^⚠️\s*/, "");
  // tra được nhưng có lưu ý ("→ … [lưu ý; lưu ý]") hoặc tra không được ("Kinh Thánh X: lý do — Gợi ý: …")
  const bracket = /\[(.+)\]\s*$/.exec(body);
  let text = bracket ? bracket[1] : body.replace(/^Kinh Thánh .+?:\s(?=\S)/, "");
  const fixes = [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]).filter((r) => REF_RE.test(r));
  text = text.replace(/\s*—\s*Gợi ý:.*$/, "").replace(/^MẶC ĐỊNH:\s*/, "");
  return { text, fixes: [...new Set(fixes)] };
}
