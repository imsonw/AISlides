/**
 * Local Ollama pipelines via unified ai-adapter.js & ai-profiles.js:
 * - Program parsing (text / PDF / image) -> exact program.json schema
 * - Image prompt generation (matching .claude/skills/church-slides/SKILL.md)
 * - Background library ranking & vision tagging
 * - Legacy PDF -> SlideDeck map-reduce pipeline
 */
const {
  OLLAMA_URL,
  getActiveModel,
  getAiStatus,
  callModelJsonValidated,
  validateProgramJson,
} = require("./ai-adapter");
const { applyVerbatimAnnouncements } = require("./announcements");
const { alignWithSource } = require("./program-source");
const { applyKeyVerse } = require("./key-verse");
const { getAiProfile } = require("./ai-profiles");
const { resolveSeason } = require("./seasons");
const { DESIGNS, baseDesignOf } = require("../.claude/skills/church-slides/scripts/opening-styles");
const { imageStyleOf, assembleBackgroundPrompt, fallbackFields, slotRole, pickVariation, compositionFor } = require("./image-prompt");

const OLLAMA_MODEL = getActiveModel();
const NUM_CTX = parseInt(process.env.OLLAMA_NUM_CTX || "4096", 10);
const MAX_CHUNK_CHARS = parseInt(process.env.PDF_CHUNK_CHARS || "6500", 10);

async function checkOllamaStatus() {
  const st = await getAiStatus();
  return {
    provider: st.provider,
    configured: st.configured,
    ready: st.ready,
    reason: st.reason,
    running: st.running,
    hasModel: st.hasModel,
    model: st.model,
    models: st.models,
    profile: st.profile,
  };
}

function normVi(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐÐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Normalizes parsed program items against library/muc-chuan.yaml rules.
 */
/**
 * Mục có `songsOnly: true` trong muc-chuan.yaml (vd "Giới thiệu và tôn vinh Chúa"): không dựng slide tựa,
 * chỉ giữ các bài hát con ngay dưới nó. Số Mục chuyển sang bài hát đầu tiên để số không bị hụt.
 * Không có bài hát nào ngay sau thì giữ mục (tờ chưa ghi bài, người dùng tự thêm sau).
 */
function dropSongsOnlyTitles(items, standardItems = []) {
  const rules = (standardItems || []).filter((r) => r.songsOnly);
  if (!rules.length) return items;
  const isSongsOnly = (it) => {
    if (it.kind && it.kind !== "item") return false;
    const nt = normVi(it.title);
    return rules.some((r) => [r.name, ...(r.aliases || [])].some((c) => nt.startsWith(normVi(c))));
  };
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const next = items[i + 1];
    if (isSongsOnly(it) && next?.kind === "song") {
      if (it.n != null && next.n == null) items[i + 1] = { ...next, n: it.n };
      continue;
    }
    out.push(it);
  }
  return out;
}

function normalizeProgramAgainstRules(rawProg, standardItems = [], style = "co-dien") {
  const prog = validateProgramJson(rawProg);
  prog.design = DESIGNS.includes(style)
    ? style
    : DESIGNS.includes(prog.design)
      ? prog.design
      : "co-dien";

  if (!prog.palette || !prog.palette.accent) {
    prog.palette =
      prog.type === "truyen-giang"
        ? { accent: "F2C46D", base: "1E1B3A" }
        : { accent: "E9C46A", base: "14213D" };
  }

  prog.items = prog.items.map((it) => {
    const out = { ...it };
    const nt = normVi(out.title);

    for (const rule of standardItems || []) {
      const candidates = [rule.name, ...(rule.aliases || [])];
      const hit = candidates.find((c) => nt.startsWith(normVi(c)));
      if (hit) {
        if (!out.kind || out.kind === "item") out.kind = rule.kind;
        // Quy tắc "chỉ slide tựa" (vd Chúc phước) thắng loại "closing" AI đoán.
        if (rule.kind === "item" && out.kind === "closing") {
          out.kind = "item";
          delete out.content;
        }
        // Quy tắc "chỉ slide tựa" của bài hát (vd Chúc Cho Đấng Ngồi Trên Ngôi): không tra/chiếu lời
        if (rule.titleOnly && out.kind === rule.kind) out.titleOnly = true;
        if (rule.content && !rule.content.includes("{so}") && !out.content) {
          out.content = rule.content;
        }
        if (rule.content === "tin-dieu-cac-su-do") {
          out.kind = "reading";
          out.content = "tin-dieu-cac-su-do";
          if (!out.subtitle) out.subtitle = "Bài Tín Điều Các Sứ Đồ";
          if (out.titleOnly === undefined) out.titleOnly = true;
        }
        break;
      }
    }

    const ddMatch = /(?:doi dap|doi-dap).*?(\d+)/i.exec(normVi(out.title) + " " + normVi(out.content || ""));
    if (out.kind === "reading" && ddMatch) {
      out.content = `kinh-thanh-doi-dap-${ddMatch[1]}`;
    }

    if (out.kind === "scripture") {
      if (!out.version) out.version = "Bản Truyền Thống 1925";
      if (!out.ref && out.title) {
        const m = /^(?:Đọc\s+Kinh\s+Thánh\s*[:–-]\s*)?(.+)$/i.exec(out.title);
        if (m && /\d+\s*:\s*\d+/.test(m[1])) {
          out.ref = m[1].trim();
          out.title = "Đọc Kinh Thánh";
        }
      }
    }

    if (out.kind === "song" && !out.number && out.label) {
      const m = /(\d+)/.exec(out.label);
      if (m) out.number = m[1].padStart(3, "0");
    }

    if (out.kind === "sermon") {
      if (!out.kicker) {
        out.kicker = prog.type === "truyen-giang" ? "Giảng Tin Lành" : "Giảng lời Chúa";
      }
      if (!out.title && prog.theme) out.title = prog.theme;
    }

    if (out.kind === "announcements" && !Array.isArray(out.announcements)) {
      out.announcements = [];
    }

    if (out.kind === "song" && out.lyrics && !out._keepLyrics) {
      delete out.lyrics;
    }
    if (out.kind === "scripture" && out.verses && !out._keepVerses) {
      delete out.verses;
    }
    delete out._keepLyrics;
    delete out._keepVerses;

    return out;
  });

  prog.items = dropSongsOnlyTitles(prog.items, standardItems);

  if (!prog.theme) {
    const sermon = prog.items.find((i) => i.kind === "sermon");
    if (sermon && sermon.title && !/^(Giảng lời Chúa|Giảng luận|Giảng Tin Lành)$/i.test(sermon.title)) {
      prog.theme = sermon.title;
    }
  }
  if (!prog.keyVerseRef) {
    const sc = prog.items.find((i) => i.kind === "scripture" && i.ref);
    if (sc) prog.keyVerseRef = sc.ref;
  }

  return prog;
}

/**
 * Deterministic fallback parser when Ollama is offline or unavailable.
 */
function parseProgramFallback(rawText, style = "co-dien", standardItems = []) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const type = /truyền\s*giảng|thánh\s*nhạc/i.test(rawText) ? "truyen-giang" : "tho-phuong";
  const prog = {
    type,
    date: new Date().toISOString().slice(0, 10),
    title: type === "truyen-giang" ? "Chương trình Thánh nhạc & Chia sẻ niềm tin" : "LỄ THỜ PHƯỢNG CHÚA",
    theme: "",
    keyVerseRef: "",
    speakerLabel: type === "truyen-giang" ? "Diễn giả" : "Giảng lời Chúa",
    speaker: "",
    host: "",
    design: style,
    items: [],
  };

  for (const line of lines) {
    if (/^Tiêu đề\s*:/i.test(line)) {
      prog.title = line.replace(/^Tiêu đề\s*:\s*/i, "").trim();
      continue;
    }
    if (/^Chủ đề\s*:/i.test(line)) {
      prog.theme = line.replace(/^Chủ đề\s*:\s*/i, "").trim();
      continue;
    }
    if (/^Câu gốc\s*:/i.test(line)) {
      prog.keyVerseRef = line.replace(/^Câu gốc\s*:\s*/i, "").trim();
      continue;
    }
    if (/^(Diễn giả|Giảng lời Chúa|Giảng luận)\s*:/i.test(line) && !/^\d+[.)]/.test(line)) {
      prog.speaker = line.replace(/^[^:]+:\s*/, "").trim();
      continue;
    }
    if (/^Hướng dẫn\s*:/i.test(line) && !/^\d+[.)]/.test(line)) {
      prog.host = line.replace(/^[^:]+:\s*/, "").trim();
      continue;
    }
    if (/^Ngày\s*:/i.test(line)) {
      const m = /(\d{4}-\d{2}-\d{2})/.exec(line);
      if (m) prog.date = m[1];
      continue;
    }

    let n;
    let body = line;
    const nm = /^(\d+)[.)]\s+(.+)$/.exec(line);
    if (nm) {
      n = parseInt(nm[1], 10);
      body = nm[2].trim();
    }

    let titleOnly = false;
    if (/\((?:hát theo sách|đọc thuộc lòng|chỉ slide tựa)\)/i.test(body)) {
      titleOnly = true;
      body = body.replace(/\((?:hát theo sách|đọc thuộc lòng|chỉ slide tựa)\)/gi, "").trim();
    }

    let person;
    const pm = /^(.+?)\s+[-–]\s+([^–-]+)$/.exec(body);
    if (pm && !/^Thánh ca\s+\d+\s+[-–]/i.test(body)) {
      body = pm[1].trim();
      person = pm[2].trim();
    }

    const songM = /^(Thánh ca(?:\s+\d+)?|TVCHH(?:\s+\d+)?|Đơn ca|Song ca|Tam ca|Tứ ca|Tốp ca|Hợp ca|Ca khúc|Hát kêu gọi|Tôn vinh Chúa)\s*[:–-]\s*(.+)$/i.exec(body);
    if (songM) {
      const label = songM[1].trim();
      const numM = /(\d+)/.exec(label);
      prog.items.push({
        ...(n ? { n } : {}),
        kind: "song",
        label,
        title: songM[2].trim(),
        ...(numM ? { number: numM[1].padStart(3, "0") } : {}),
        ...(person && !/^(Hội Thánh|Hội chúng|Hướng dẫn)$/i.test(person) ? { performer: person } : {}),
        ...(person ? { person } : {}),
        ...(titleOnly ? { titleOnly: true } : {}),
      });
      continue;
    }

    const ddM = /^Kinh Thánh đối đáp(?:\s+số)?\s*(\d+)(?:\s*[:–-]\s*(.+))?$/i.exec(body);
    if (ddM) {
      prog.items.push({
        ...(n ? { n } : {}),
        kind: "reading",
        title: `Kinh Thánh đối đáp số ${ddM[1]}`,
        ...(ddM[2] ? { subtitle: ddM[2].trim() } : {}),
        content: `kinh-thanh-doi-dap-${ddM[1]}`,
        person: person || "Hội Thánh",
        ...(titleOnly ? { titleOnly: true } : {}),
      });
      continue;
    }

    const scM = /^(?:Đọc\s+)?Kinh Thánh\s*[:–-]\s*(.+)$/i.exec(body);
    if (scM) {
      prog.items.push({
        ...(n ? { n } : {}),
        kind: "scripture",
        title: "Đọc Kinh Thánh",
        ref: scM[1].trim(),
        version: "Bản Truyền Thống 1925",
        ...(person ? { person } : {}),
        ...(titleOnly ? { titleOnly: true } : {}),
      });
      continue;
    }

    const srM = /^(Giảng lời Chúa|Giảng luận|Giảng Tin Lành|Chia sẻ lời Chúa|Chia sẻ niềm tin)(?:\s*[:–-]\s*(.+))?$/i.exec(body);
    if (srM) {
      prog.items.push({
        ...(n ? { n } : {}),
        kind: "sermon",
        title: srM[2]?.trim() || prog.theme || srM[1].trim(),
        kicker: type === "truyen-giang" ? "Giảng Tin Lành" : "Giảng lời Chúa",
        ...(person ? { person } : {}),
      });
      continue;
    }

    prog.items.push({
      ...(n ? { n } : {}),
      kind: "item",
      title: body.split(/:/)[0].trim(),
      ...(person ? { person } : {}),
      ...(titleOnly ? { titleOnly: true } : {}),
    });
  }

  if (prog.items.length === 0) {
    throw new Error("Không trích xuất được mục nào từ nội dung chương trình đã nhập.");
  }
  return normalizeProgramAgainstRules(prog, standardItems, style);
}

/**
 * Parses worship/evangelism program text or image into strict program.json using active AI model.
 */
async function parseProgramWithAi({ text, imageBase64, style = "co-dien", standardItems = [], doiDapTitle, logger }) {
  // Sau AI: chép nguyên văn thông báo, rồi căn số Mục / gộp tựa đối đáp theo đúng tờ chương trình.
  // aiKeyVerseRef: câu gốc AI đọc được (trước khi normalize tự điền phần đọc vào keyVerseRef).
  const finish = (prog, aiKeyVerseRef) =>
    applyKeyVerse(
      alignWithSource(applyVerbatimAnnouncements(prog, text, logger), text, { doiDapTitle, logger }),
      text,
      { aiKeyVerseRef, logger }
    );
  const status = await getAiStatus();
  const profile = status.profile || getAiProfile();

  if (!status.ready) {
    logger?.warn(
      `AI chưa sẵn sàng (${status.provider === "api" ? status.reason || "cấu hình cloud chưa đủ" : `model ${status.model} chưa có trong Ollama`}) — dùng bộ phân tách cục bộ theo muc-chuan.yaml.`
    );
    if (!text || !text.trim()) {
      throw new Error(
        status.provider === "api"
          ? `AI cloud chưa sẵn sàng (${status.reason || "kiểm tra AI_API_KEY / AI_CLOUD_MODEL"}). Hãy sửa .env hoặc dán văn bản chương trình.`
          : `Model ${status.model} chưa chạy ở Ollama (localhost:11434) nên không thể đọc trực tiếp ảnh. Hãy bật Ollama hoặc dán văn bản chương trình.`
      );
    }
    return finish(parseProgramFallback(text, style, standardItems));
  }

  const rulesSummary = (standardItems || [])
    .map((r) => {
      const al = r.aliases?.length ? ` (hoặc: ${r.aliases.join(", ")})` : "";
      const ct = r.content ? `, content="${r.content}"` : "";
      return `- "${r.name}"${al} -> kind="${r.kind}"${ct}`;
    })
    .join("\n");

  const systemPrompt = `Bạn là trợ lý dựng chương trình trình chiếu Hội Thánh Tin Lành Việt Nam.
Hãy đọc văn bản (hoặc ảnh) chương trình lễ và trả về JSON đúng schema program.json.

QUY TẮC BẮT BUỘC:
1. Chỉ trả về DUY NHẤT một JSON object hợp lệ.
2. KHÔNG BAO GIỜ tự bịa hay điền lời bài hát (lyrics) hoặc câu Kinh Thánh (verses) từ trí nhớ. Hệ thống CSDL sẽ tự tra sau.
3. Nếu là chương trình truyền giảng (type="truyen-giang"), bỏ các ghi chú nội bộ dành cho tín hữu (giờ cầu nguyện trước lễ, lời nhắc nội bộ...).
4. Nhận diện kind & content theo muc-chuan.yaml:
${rulesSummary}
5. Quy tắc từng kind:
   - "song": có label (vd "Thánh ca 52", "Đơn ca", "Tốp ca"), title, number (nếu có số Thánh ca, vd "052"), performer (nếu là tiết mục đặc biệt), person, titleOnly: true nếu ghi "(hát theo sách)" hoặc "(đọc thuộc lòng)".
   - "scripture": title="Đọc Kinh Thánh", ref (vd "Thi Thiên 77:11-15"), version="Bản Truyền Thống 1925" (hoặc bản ghi trong tờ).
     Câu gốc (ghi "câu gốc: ..." ở BẤT KỲ đâu trên tờ: cạnh phần đọc, dưới chủ đề, đầu/cuối trang) -> đưa vào "keyVerseRef" của chương trình, KHÔNG gộp vào ref.
     Ví dụ: "Giăng 1:1-18; câu gốc: Giăng 1:14" -> ref="Giăng 1:1-18", keyVerseRef="Giăng 1:14". Không chép lời câu gốc.
   - "reading": Kinh Thánh đối đáp -> title="Kinh Thánh đối đáp số <số>", content="kinh-thanh-doi-dap-<số>", subtitle=tựa bài đối đáp. Tín điều -> content="tin-dieu-cac-su-do", subtitle="Bài Tín Điều Các Sứ Đồ", titleOnly: true.
     Tựa bài đối đáp là dòng KHÔNG đánh số ngay dưới dòng "Kinh Thánh đối đáp số N". Dòng đó thuộc cùng mục, KHÔNG phải mục mới.
     Ví dụ: "8. Kinh Thánh đối đáp số 21" rồi "Tình Yêu Thương Của Đức Chúa Trời" -> MỘT mục: { "n": 8, "kind": "reading", "title": "Kinh Thánh đối đáp số 21", "subtitle": "Tình Yêu Thương Của Đức Chúa Trời", "content": "kinh-thanh-doi-dap-21" }.
   - "sermon": title=tựa bài giảng, kicker=("Giảng lời Chúa" hoặc "Giảng Tin Lành"), ref (nếu có), person.
   - "announcements": announcements: string[] — chép NGUYÊN VĂN từng ý thông báo / cảm tạ / cầu thay trong bản tin, đủ mọi ý, không rút gọn, không viết lại (không có thì []).
   - "closing": slide kết có lời (chỉ khi tờ chương trình ghi rõ nội dung chiếu). "Chúc phước" là "item" (chỉ 1 slide tựa).
   - "item": mục thông thường (1 slide tựa).
   - Mục "Giới thiệu và tôn vinh Chúa": vẫn trả về như in trên tờ, nhưng PHẢI liệt kê đủ từng bài hát ghi dưới nó thành mục "song" riêng (hệ thống tự bỏ slide tựa của mục này).
6. "n" là số in trên tờ chương trình, giữ nguyên, KHÔNG tự đánh lại 1, 2, 3... Dòng không có số in (bài hát nằm dưới "Giới thiệu và tôn vinh Chúa", "LỄ CHUNG"...) thì bỏ "n". Một dòng có số in chỉ tạo một mục; các dòng không số ngay dưới nó (tựa bài, tên người, câu Kinh Thánh) là chi tiết của mục đó, trừ khi là bài hát riêng (có "Thánh ca N" hoặc tên bài hát).

Schema JSON:
{
  "type": "tho-phuong" | "truyen-giang",
  "date": "YYYY-MM-DD",
  "title": "LỄ THỜ PHƯỢNG CHÚA",
  "theme": "Chủ đề bài giảng",
  "keyVerseRef": "Tham chiếu câu gốc (vd Giăng 1:14) — chỉ khi tờ ghi 'câu gốc', không thì để trống",
  "speakerLabel": "Giảng lời Chúa" | "Diễn giả",
  "speaker": "Tên diễn giả",
  "host": "Tên người hướng dẫn",
  "design": "${style}",
  "items": [
    { "n": 1, "kind": "item|song|scripture|reading|sermon|announcements|closing", "title": "...", "person": "..." }
  ]
}`;

  const userContent = imageBase64 && profile.supportsVision
    ? `Hãy đọc ảnh tờ Chương trình đính kèm${text ? ` và ghi chú văn bản:\n${text}` : ""}. Phong cách thiết kế: ${style}.`
    : `Hãy phân tích bản Chương trình sau thành JSON program.json (phong cách: ${style}, ngày mặc định nếu thiếu: ${new Date().toISOString().slice(0, 10)}):\n\n${text}`;

  const raw = await callModelJsonValidated({
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    images: imageBase64 && profile.supportsVision ? [imageBase64] : undefined,
    validate: validateProgramJson,
    numCtx: Math.max(profile.numCtx, 6144),
    logger,
  });

  return finish(normalizeProgramAgainstRules(raw, standardItems, style), raw?.keyVerseRef);
}

/**
 * Prompt vẽ ảnh nền (SKILL.md "Prompt ảnh nền"): theo phong cách slide, bảng màu đang chọn và dịp lễ
 * (library/mua-le.yaml). AI chỉ điền ý tưởng; khung prompt do server/image-prompt.js ghép.
 */
function backgroundPromptContext({ program = {}, slotIndex = 0, openingHasText = false }) {
  const season = resolveSeason(program);
  const style = imageStyleOf(program);
  const role = slotRole(slotIndex);
  // bảng màu của prompt = bảng màu slide đang chọn (bảng màu theo dịp hiện ở mục "Hợp chủ đề")
  const palette = {
    accent: /^[0-9a-fA-F]{6}$/.test(program.palette?.accent || "") ? program.palette.accent.toUpperCase() : "F2C46D",
    base: /^[0-9a-fA-F]{6}$/.test(program.palette?.base || "") ? program.palette.base.toUpperCase() : "14213D",
  };
  return { season, style, role, palette, coverOnly: slotIndex === 0 && openingHasText };
}

function fallbackIdeaVi({ program, season, style, role, coverOnly }) {
  const theme = program.theme || program.title || "chương trình";
  const parts = [`${style.ideaVi.charAt(0).toUpperCase() + style.ideaVi.slice(1)} cho chủ đề "${theme}"`];
  if (season) parts.push(`mang không khí ${season.name}`);
  const centered = baseDesignOf(program) !== "hien-dai";
  parts.push(
    style.spaceVi
      ? `${role.vi}; ${style.spaceVi}`
      : coverOnly
      ? centered ? "bố cục cân đối, chừa khoảng trống ở giữa để đặt tựa" : "bố cục cân đối, chừa khoảng trống để đặt tựa"
      : centered
        ? `${role.vi}; tông sáng, ấm, tươi vui; vùng giữa thoáng, ít chi tiết để chữ căn giữa dễ đọc, nhân vật/chi tiết ở phía dưới hoặc sát hai mép`
        : `${role.vi}; nhân vật ở bên phải, bên trái dịu tối để chữ dễ đọc`
  );
  return parts.join(", ") + ".";
}

function buildFallbackBackgroundPrompt({ program = {}, slotIndex = 0, openingHasText = false, variant = 0, recentScenes = [] }) {
  const ctx = backgroundPromptContext({ program, slotIndex, openingHasText });
  const fields = fallbackFields({ program, slotIndex, season: ctx.season, variant, recentScenes });
  return {
    ideaVi: fallbackIdeaVi({ program, ...ctx }),
    promptEn: assembleBackgroundPrompt({ program, slotIndex, openingHasText, season: ctx.season, fields }),
    palette: ctx.palette,
    season: ctx.season ? { id: ctx.season.id, name: ctx.season.name } : null,
    sceneEn: fields.sceneBase,
  };
}

async function generateBackgroundPrompt({
  program = {},
  slotIndex = 0,
  openingHasText = false,
  refImageBase64 = null,
  variant = 0,
  recentScenes = [],
  logger,
}) {
  const isMain = slotIndex === 0;
  const ctx = backgroundPromptContext({ program, slotIndex, openingHasText });
  const fallbackPrompt = () => buildFallbackBackgroundPrompt({ program, slotIndex, openingHasText, variant, recentScenes });
  // hướng gợi ý luân phiên (góc máy, ánh sáng, cảnh mẫu) để mỗi chương trình / mỗi lần "Tạo lại" một hướng khác
  const vr = pickVariation({ program, season: ctx.season, variant, recentScenes });

  const status = await getAiStatus();
  if (!status.ready) {
    logger?.info("AI chưa sẵn sàng — ghép prompt theo khung chuẩn.");
    return fallbackPrompt();
  }

  const { season, style, role } = ctx;
  const systemPrompt = `Bạn là đạo diễn nghệ thuật vẽ ảnh nền slide cho Hội Thánh Tin Lành. Nhiệm vụ: nghĩ ra Ý TƯỞNG hình ảnh; khung prompt (chất liệu, bố cục, bảng màu, các dòng cấm) do hệ thống tự ghép — KHÔNG viết lại các phần đó.

Chất liệu ảnh đã chọn: ${style.medium}.
Ô ảnh: ${role.en}${isMain ? "" : " — giữ CÙNG nhân vật, trang phục, bối cảnh với ảnh chính, chỉ đổi góc nhìn/khoảnh khắc"}.
${season ? `Dịp: ${season.nameEn}. Có thể dùng các hình ảnh: ${(season.motifs || []).join("; ")}. Tránh: ${(season.avoid || []).join(", ")}.` : "Không có dịp lễ đặc biệt."}
Hướng gợi ý lần này (theo nếu hợp, đổi nếu không hợp đoạn Kinh Thánh): góc máy "${vr.view}"; ánh sáng "${vr.light}"${vr.scene ? `; một cảnh tham khảo: "${vr.scene}"` : ""}.${recentScenes.length ? `\nCảnh các chương trình gần đây — KHÔNG lặp lại hoặc vẽ na ná:\n${recentScenes.slice(0, 6).map((x) => `- ${x}`).join("\n")}` : ""}

Quy tắc:
- Cảnh lấy từ đoạn Kinh Thánh / chủ đề / câu gốc: nhân vật, nơi chốn, đồ vật, biểu tượng CỤ THỂ của chính đoạn đó, không chung chung. Tránh hình sáo mòn lặp lại tuần nào cũng có (tia sáng xuyên mây, đồi sương mù) trừ khi đoạn Kinh Thánh nói đến.
- Có thể chọn cảnh không có người (chỉ đồ vật/phong cảnh) nếu hợp hơn.
- Người trong ảnh nhìn từ phía sau hoặc nghiêng, không thấy rõ mặt; không bao giờ vẽ mặt Chúa Giê-xu.
- Không có chữ, biển hiệu, sách mở có chữ trong cảnh.
- Không nói về vị trí trái/phải hay bảng màu (hệ thống tự thêm).
- Viết tiếng Anh ngắn gọn, giàu hình ảnh. ideaVi viết tiếng Việt.

Trả về JSON:
{
  "ideaVi": "2-3 câu tiếng Việt mô tả ý tưởng",
  "themeEn": "chủ đề dịch sang tiếng Anh, kèm ý chính của câu gốc nếu có",
  "scene": "1-2 câu: cảnh chính và nhân vật/biểu tượng",
  "background": "1 câu: hậu cảnh, biểu tượng phụ mờ ảo",
  "light": "1 câu: ánh sáng và ý nghĩa của nó",
  "mood": ["2-4 tính từ tiếng Anh"],
  "noteEn": "yêu cầu thêm của người dùng dịch sang tiếng Anh, hoặc chuỗi rỗng"
}`;

  const items = program.items || [];
  const songs = items.filter((i) => i.kind === "song").map((i) => i.title).filter(Boolean).slice(0, 8).join(", ");
  const sermon = items.find((i) => i.kind === "sermon");
  const reading = items.find((i) => i.kind === "scripture" && i.ref);
  const keyVerseText = reading?.keyVerse?.text || sermon?.keyVerseText || "";
  const userMsg = [
    `Chủ đề: "${program.theme || program.title || "không rõ"}".`,
    `Câu gốc: ${program.keyVerseRef || "không rõ"}${keyVerseText ? ` — "${keyVerseText}"` : ""}.`,
    reading ? `Đoạn Kinh Thánh đọc: ${reading.ref}.` : "",
    sermon?.title ? `Tựa bài giảng: "${sermon.title}".` : "",
    `Các bài hát: ${songs || "không có"}.`,
    program.imageNote ? `Yêu cầu thêm của người dùng: "${program.imageNote}".` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const profile = status.profile || getAiProfile();
  const str = (v, max = 400) => String(v || "").trim().replace(/\s+/g, " ").slice(0, max);
  try {
    const fields = await callModelJsonValidated({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userMsg },
      ],
      images: !isMain && refImageBase64 && profile.supportsVision ? [refImageBase64] : undefined,
      temperature: 0.8, // ý tưởng ảnh cần đa dạng (các lệnh khác giữ nhiệt độ thấp của hồ sơ AI)
      validate: (obj) => {
        if (!obj || str(obj.scene).length < 15) throw new Error("thiếu scene.");
        return {
          ideaVi: str(obj.ideaVi, 600),
          themeEn: str(obj.themeEn, 200),
          scene: str(obj.scene),
          background: str(obj.background),
          light: str(obj.light),
          mood: (Array.isArray(obj.mood) ? obj.mood : []).map((m) => str(m, 30)).filter(Boolean).slice(0, 4),
          noteEn: program.imageNote ? str(obj.noteEn) || String(program.imageNote) : "",
        };
      },
      logger,
    });
    const full = { ...fields, view: vr.view, composition: compositionFor(fields.scene, vr.compositionSeed, baseDesignOf(program)) };
    return {
      ideaVi: fields.ideaVi || fallbackIdeaVi({ program, ...ctx }),
      promptEn: assembleBackgroundPrompt({ program, slotIndex, openingHasText, season, fields: full }),
      palette: ctx.palette,
      season: season ? { id: season.id, name: season.name } : null,
      sceneEn: fields.scene,
    };
  } catch (err) {
    logger?.warn(`AI tạo ý tưởng ảnh lỗi (${err.message}), ghép prompt theo khung chuẩn.`);
    return fallbackPrompt();
  }
}

async function recommendLibraryWithAi(allImages, { theme = "", slotIndex = 0, limit = 6 }, logger) {
  const status = await getAiStatus();
  if (!status.ready) return null;

  const summary = allImages.slice(0, 40).map((img) => ({
    relKey: img.relKey,
    category: img.category,
    mood: img.mood,
    sourceTheme: img.sourceTheme,
    tags: img.tags,
    palette: img.palette,
  }));

  const parsed = await callModelJsonValidated({
    messages: [
      {
        role: "system",
        content: `Bạn chọn ảnh nền phù hợp nhất cho chương trình Hội Thánh từ danh sách metadata sau.
Trả về JSON:
{
  "picks": [
    { "relKey": "...", "reason": "1 câu tiếng Việt ngắn gọn giải thích vì sao hợp chủ đề", "palette": { "accent": "F2C46D", "base": "14213D" } }
  ]
}
Chọn tối đa ${limit} ảnh, chỉ dùng đúng relKey có trong danh sách.`,
      },
      {
        role: "user",
        content: `Chủ đề: "${theme || "Thờ phượng Chúa"}", ô ảnh: ${slotIndex === 0 ? "Ảnh chủ đề chính" : `Ảnh phụ #${slotIndex + 1}`}.\nDanh sách:\n${JSON.stringify(summary)}`,
      },
    ],
    validate: (obj) => {
      if (!obj || !Array.isArray(obj.picks)) throw new Error("Thiếu mảng picks.");
      return obj.picks;
    },
    logger,
  });

  return parsed;
}

async function tagImageWithVision(imageBase64, theme = "", logger) {
  const status = await getAiStatus();
  const profile = status.profile || getAiProfile();
  if (!status.ready || !profile.supportsVision) return null;

  return callModelJsonValidated({
    messages: [
      {
        role: "system",
        content: `Phân tích ảnh nền trình chiếu Hội Thánh và trả về JSON:
{
  "tags": ["từ khóa 1", "từ khóa 2", "từ khóa 3"],
  "mood": "mô tả ngắn không khí/bối cảnh bằng tiếng Việt",
  "side": "left" | "right" | "center",
  "palette": { "accent": "6 hex", "base": "6 hex" }
}
Trong đó "side" là phía dịu tối/trống dễ đặt chữ nhất.`,
      },
      {
        role: "user",
        content: `Hãy gắn thẻ ảnh này${theme ? ` (chủ đề: ${theme})` : ""}.`,
      },
    ],
    images: [imageBase64],
    validate: (obj) => {
      if (!obj || typeof obj !== "object") throw new Error("Kết quả gắn thẻ không hợp lệ.");
      return {
        tags: Array.isArray(obj.tags) ? obj.tags.map(String).slice(0, 6) : [],
        mood: String(obj.mood || "").trim(),
        side: ["left", "right", "center"].includes(obj.side) ? obj.side : "left",
        palette: {
          accent: /^[0-9a-fA-F]{6}$/.test(obj.palette?.accent || "") ? obj.palette.accent.toUpperCase() : "F2C46D",
          base: /^[0-9a-fA-F]{6}$/.test(obj.palette?.base || "") ? obj.palette.base.toUpperCase() : "14213D",
        },
      };
    },
    logger,
  });
}

// ---------- Legacy PDF -> SlideDeck pipeline (kept for existing tests & compatibility) ----------
function chunkPages(pages, maxChars = MAX_CHUNK_CHARS) {
  const chunks = [];
  let buf = [];
  let len = 0;

  for (const p of pages) {
    const block = `[Trang ${p.page}]\n${p.text}`.trim();
    if (!block) continue;

    if (block.length > maxChars) {
      if (buf.length) {
        chunks.push(buf.join("\n\n"));
        buf = [];
        len = 0;
      }
      for (let i = 0; i < block.length; i += maxChars) {
        chunks.push(block.slice(i, i + maxChars));
      }
      continue;
    }

    if (len + block.length > maxChars && buf.length > 0) {
      chunks.push(buf.join("\n\n"));
      buf = [block];
      len = block.length;
    } else {
      buf.push(block);
      len += block.length + 2;
    }
  }
  if (buf.length) chunks.push(buf.join("\n\n"));
  return chunks;
}

function normalizeSlideDeck(raw, fallbackTitle = "Bài trình chiếu từ PDF") {
  const title = String(raw?.title || fallbackTitle).trim() || fallbackTitle;
  const subtitle = String(raw?.subtitle || "").trim();
  const rawSlides = Array.isArray(raw?.slides) ? raw.slides : [];
  const slides = [];

  for (const s of rawSlides) {
    if (!s || typeof s !== "object") continue;
    const layout = ["section", "bullets", "quote"].includes(s.layout) ? s.layout : "bullets";
    const sTitle = String(s.title || "").trim();
    if (layout === "section") {
      if (!sTitle) continue;
      slides.push({
        layout: "section",
        title: sTitle,
        subtitle: String(s.subtitle || "").trim(),
        notes: String(s.notes || "").trim(),
      });
    } else if (layout === "quote") {
      const quote = String(s.quote || s.title || "").trim();
      if (!quote) continue;
      slides.push({
        layout: "quote",
        title: sTitle || "Trích dẫn nổi bật",
        quote,
        source: String(s.source || s.subtitle || "").trim(),
        notes: String(s.notes || "").trim(),
      });
    } else {
      const bullets = Array.isArray(s.bullets)
        ? s.bullets.map((b) => String(b || "").trim()).filter(Boolean).slice(0, 6)
        : [];
      if (!sTitle && bullets.length === 0) continue;
      slides.push({
        layout: "bullets",
        title: sTitle || "Nội dung chính",
        bullets,
        notes: String(s.notes || "").trim(),
      });
    }
  }

  if (slides.length === 0) {
    throw new Error("AI không tạo được slide nào từ nội dung PDF.");
  }

  return { title, subtitle, slides };
}

async function summarizePdfToDeck(pages, options = {}, onProgress = () => {}) {
  const status = await checkOllamaStatus();
  if (!status.ready) {
    const detail =
      status.provider === "api"
        ? `AI cloud chưa được cấu hình đầy đủ${status.reason ? `: ${status.reason}` : ""}.`
        : `Không kết nối được Ollama tại ${OLLAMA_URL} hoặc thiếu model ${status.model}. Hãy bật Ollama hoặc chạy: ollama pull ${status.model}`;
    throw new Error(detail);
  }

  const detailLevel = options.detailLevel === "detailed" ? "detailed" : "concise";
  const targetSlides = detailLevel === "detailed" ? "12 đến 20" : "8 đến 12";
  const fileTitle = options.fileTitle || "Tài liệu PDF";
  const chunks = chunkPages(pages);

  if (chunks.length === 0) {
    throw new Error("Không có nội dung văn bản để xử lý.");
  }

  const schemaDesc = `JSON phải có đúng cấu trúc:
{
  "title": "Tiêu đề ngắn gọn của bộ slide",
  "subtitle": "Tóm tắt 1 câu về tài liệu",
  "slides": [
    { "layout": "section", "title": "Tên phần", "subtitle": "Mô tả ngắn", "notes": "Ghi chú người thuyết trình" },
    { "layout": "bullets", "title": "Tiêu đề slide súc tích", "bullets": ["Ý 1 ngắn gọn <= 18 từ", "Ý 2"], "notes": "Diễn giải thêm" },
    { "layout": "quote", "title": "Điểm nhấn", "quote": "Câu trích dẫn quan trọng", "source": "Nguồn/Trang", "notes": "" }
  ]
}`;

  if (chunks.length === 1) {
    onProgress({
      stage: "summarizing",
      currentChunk: 1,
      totalChunks: 1,
      message: "AI đang biên tập dàn ý Bộ slide...",
    });

    const raw = await callModelJsonValidated({
      messages: [
        {
          role: "system",
          content: `Bạn là chuyên gia biên tập slide thuyết trình tiếng Việt. Hãy đọc văn bản từ PDF và cấu trúc thành ${targetSlides} slide rõ ràng, súc tích, không bịa số liệu ngoài tài liệu. Chỉ trả về JSON hợp lệ.\n${schemaDesc}`,
        },
        {
          role: "user",
          content: `Tên tài liệu: ${fileTitle}\n\nNội dung:\n${chunks[0]}`,
        },
      ],
      numCtx: NUM_CTX,
    });

    return normalizeSlideDeck(raw, fileTitle);
  }

  const summaries = [];
  for (let i = 0; i < chunks.length; i++) {
    onProgress({
      stage: "summarizing",
      currentChunk: i + 1,
      totalChunks: chunks.length,
      message: `AI đang đọc và tóm tắt phần ${i + 1}/${chunks.length}...`,
    });

    const part = await callModelJsonValidated({
      messages: [
        {
          role: "system",
          content:
            'Bạn là trợ lý tóm tắt tài liệu tiếng Việt. Hãy trích xuất các chủ đề chính, ý cốt lõi và câu trích dẫn quan trọng của đoạn văn bản thành JSON: { "topic": "...", "keyPoints": ["..."], "quotes": ["..."] }. Chỉ dùng thông tin có trong văn bản.',
        },
        {
          role: "user",
          content: `Phần ${i + 1}/${chunks.length} của "${fileTitle}":\n\n${chunks[i]}`,
        },
      ],
      numCtx: NUM_CTX,
    });

    summaries.push({ part: i + 1, ...part });
  }

  onProgress({
    stage: "summarizing",
    currentChunk: chunks.length,
    totalChunks: chunks.length,
    message: "AI đang tổng hợp và sắp xếp dàn ý Bộ slide hoàn chỉnh...",
  });

  const mergedRaw = await callModelJsonValidated({
    messages: [
      {
        role: "system",
        content: `Bạn là chuyên gia biên tập slide thuyết trình tiếng Việt. Từ các bản tóm tắt theo từng phần, hãy tổng hợp thành ${targetSlides} slide mạch lạc, không trùng lặp. Chỉ trả về JSON hợp lệ.\n${schemaDesc}`,
      },
      {
        role: "user",
        content: `Tài liệu: ${fileTitle}\n\nCác phần đã tóm tắt:\n${JSON.stringify(summaries, null, 2)}`,
      },
    ],
    numCtx: Math.max(NUM_CTX, 8192),
  });

  return normalizeSlideDeck(mergedRaw, fileTitle);
}

module.exports = {
  OLLAMA_URL,
  OLLAMA_MODEL,
  checkOllamaStatus,
  chunkPages,
  summarizePdfToDeck,
  normalizeSlideDeck,
  normalizeProgramAgainstRules,
  dropSongsOnlyTitles,
  parseProgramFallback,
  parseProgramWithAi,
  buildFallbackBackgroundPrompt,
  generateBackgroundPrompt,
  recommendLibraryWithAi,
  tagImageWithVision,
};
