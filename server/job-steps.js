/**
 * Các bước của một phiên phân tích, để giao diện hiện đang làm tới đâu.
 * Mỗi bước: { id, ai, state: pending | active | done, note, startedAt, ms }. Tên bước nằm ở web (vi.ts), server chỉ gửi mã.
 */
function trackSteps(update, list) {
  const steps = list.map(({ id, ai = false }) => ({ id, ai, state: "pending", note: "", startedAt: null, ms: null }));
  const find = (id) => steps.find((s) => s.id === id);
  const finish = (s) => { s.state = "done"; s.ms = Date.now() - s.startedAt; };
  const push = (patch) => update({ ...patch, steps: steps.map((s) => ({ ...s })) });
  return {
    /** Bắt đầu (hoặc cập nhật ghi chú của) một bước; bước đang chạy trước đó coi như xong. */
    async start(id, { note, ai, ...patch } = {}) {
      const s = find(id);
      if (!s) return;
      for (const o of steps) if (o !== s && o.state === "active") finish(o);
      if (s.state !== "active") Object.assign(s, { state: "active", startedAt: Date.now(), ms: null, note: "" });
      if (note !== undefined) s.note = note;
      if (ai !== undefined) s.ai = ai;
      push(patch);
      // các script tra CSDL chạy đồng bộ, chặn vòng lặp sự kiện → nhường một nhịp để trình duyệt nhận được bước này
      await new Promise((r) => setImmediate(r));
    },
    done(id, note) {
      const s = find(id);
      if (!s) return;
      if (s.startedAt === null) s.startedAt = Date.now();
      finish(s);
      if (note !== undefined) s.note = note;
      push({});
    },
  };
}

/** "9/10 mục đã có lời": các Mục cần chiếu lời (bài hát, Kinh Thánh, đối đáp) và số Mục đã đủ. */
function contentNote(program) {
  const { doiDapNumber } = require("../.claude/skills/church-slides/scripts/headings");
  const need = (program.items || []).filter((i) => !i.titleOnly && (i.kind === "song" || i.kind === "scripture" || (i.kind === "reading" && doiDapNumber(i))));
  if (!need.length) return "Không có mục nào cần tra lời";
  const ok = need.filter((i) => i.pptx || Object.keys(i.lyrics?.sections || {}).length || i.verses?.length || i.lines?.length);
  return `${ok.length}/${need.length} mục đã có lời`;
}

module.exports = { trackSteps, contentNote };
