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
  prog.design = ["co-dien", "hien-dai", "pha-cach"].includes(style)
    ? style
    : ["co-dien", "hien-dai", "pha-cach"].includes(prog.design)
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
    title: type === "truyen-giang" ? "CHƯƠNG TRÌNH THÁNH NHẠC VÀ CHIA SẺ NIỀM TIN" : "LỄ THỜ PHƯỢNG CHÚA",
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
 * Generates image prompt according to .claude/skills/church-slides/SKILL.md#L140-L155
 * and programs/2026-11-29_tho-phuong/image-prompt.md.
 */
function buildFallbackBackgroundPrompt({ program, slotIndex = 0, openingHasText = false }) {
  const theme = program?.theme || program?.title || "Worship service";
  const ref = program?.keyVerseRef || "";
  const isMain = slotIndex === 0;
  const refPart = ref ? ` (${ref})` : "";
  if (isMain && openingHasText) {
    return {
      ideaVi: `Ảnh bìa trang trọng cho chủ đề "${theme}"${refPart}, bố cục hài hòa có khoảng không gian đặt chữ tiêu đề rõ ràng.`,
      promptEn: [
        "Cinematic classical oil-painting style illustration, 16:9 landscape, high resolution.",
        `Theme: "${theme}"${refPart}. Reverent Christian worship poster artwork with symbolic light, gentle landscape and warm focal composition.`,
        "Color palette: deep navy or warm wood brown, amber, warm gold, soft cream. Soft light, reverent, warm, solemn, uncluttered.",
        "Harmonious clean negative space for title typography, balanced framing.",
        "Avoid: depicting the face of Jesus, gore, kitsch, oversaturated colors, busy details.",
      ].join("\n"),
      palette: { accent: "F2C46D", base: "14213D" },
    };
  }
  if (isMain) {
    return {
      ideaVi: `Bức tranh sơn dầu cổ điển cho chủ đề "${theme}"${refPart}: nhân vật/biểu tượng đặt ở 40% bên phải dưới ánh sáng ấm từ trên cao, vùng 55% bên trái dịu tối để chữ trắng dễ đọc.`,
      promptEn: [
        "Cinematic classical oil-painting style illustration, 16:9 landscape, high resolution.",
        `Theme: "${theme}"${refPart}. A reverent biblical figure or symbolic scene placed in the right 40% of the frame, seen from behind or in gentle profile, face not visible.`,
        "Distant soft misty hills and subtle warm light rays breaking through clouds from above, symbolizing God's grace.",
        "Color palette: deep wood brown, amber, warm gold, soft cream. Soft light, reverent, warm, solemn, uncluttered.",
        "The LEFT 55% of the frame is calm, low-detail and naturally darker (sky, mist, soft shadow) so overlaid text stays readable.",
        "Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image.",
        "Avoid: depicting the face of Jesus, gore, kitsch, oversaturated colors, busy details.",
      ].join("\n"),
      palette: { accent: "F2C46D", base: "14213D" },
    };
  }
  return {
    ideaVi: `Ảnh nền phụ #${slotIndex + 1} giữ nguyên nhân vật, bảng màu và phong cách sơn dầu của ảnh chính, chỉ đổi góc nhìn/khoảnh khắc cho các bài hát.`,
    promptEn: [
      "Cinematic classical oil-painting style illustration, 16:9 landscape, high resolution, same style, palette and character as the previous image.",
      `Theme: "${theme}"${refPart}. A calm new camera angle or quiet moment in the same setting, placed in the right 40% of the frame, seen from behind, face not visible.`,
      "Warm golden light streaming softly from above, cohesive atmosphere and color harmony.",
      "Color palette: deep wood brown, amber, warm gold, soft cream. Soft light, reverent, warm, solemn, uncluttered.",
      "The LEFT 55% of the frame is calm, low-detail and naturally darker (soft blurred sky or shadow) so overlaid text stays readable.",
      "Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image.",
      "Avoid: depicting the face of Jesus, gore, kitsch, oversaturated colors, busy details.",
    ].join("\n"),
    palette: { accent: "F2C46D", base: "14213D" },
  };
}

async function generateBackgroundPrompt({
  program,
  slotIndex = 0,
  openingHasText = false,
  refImageBase64 = null,
  logger,
}) {
  const theme = program?.theme || program?.title || "Worship service";
  const ref = program?.keyVerseRef || "";
  const isMain = slotIndex === 0;
  const fallbackPrompt = () => buildFallbackBackgroundPrompt({ program, slotIndex, openingHasText });

  const status = await getAiStatus();
  if (!status.ready) {
    logger?.info("AI chưa sẵn sàng — tạo prompt chuẩn theo mẫu SKILL.md.");
    return fallbackPrompt();
  }

  const skillSpec = `Bạn là họa sĩ chỉ đạo nghệ thuật cho slide Hội Thánh. Hãy viết ý tưởng và prompt tiếng Anh theo ĐÚNG quy chuẩn sau:
- Phong cách: "Cinematic classical oil-painting style illustration, 16:9 landscape, high resolution."
- Tránh tuyệt đối: "Avoid: depicting the face of Jesus, gore, kitsch, oversaturated colors, busy details."
${
  isMain && openingHasText
    ? `- Đây là ảnh chính ĐÃ CÓ CHỮ POSTER: thiết kế dạng poster trang trọng có khoảng không gian thoáng, hài hòa để đặt chữ tiêu đề/chủ đề (không bắt buộc "Absolutely no text").`
    : `- BẮT BUỘC đặt nhân vật/biểu tượng ở 40% bên PHẢI khung hình (nhìn từ phía sau/nghiêng, không thấy rõ mặt); vùng 55% bên TRÁI dịu tối, ít chi tiết ("The LEFT 55% of the frame is calm, low-detail and naturally darker... so overlaid text stays readable.").
- BẮT BUỘC có dòng: "Absolutely no text, letters, words, numbers, watermarks or logos anywhere in the image."`
}
${
  !isMain
    ? `- Đây là ảnh phụ #${slotIndex + 1} dùng xoay vòng cho bài hát: BẮT BUỘC kế thừa cùng nhân vật, phong cách, bảng màu của ảnh chính ("same style, palette and character as the previous image"), chỉ đổi góc nhìn / khoảnh khắc.`
    : ""
}
- Gợi ý màu nhấn palette.accent (6 ký tự hex không dấu #) hợp ảnh: nền ấm/vàng -> F2C46D, nền xanh lạnh -> E9C46A, nền đỏ/đất -> F6E7C1; palette.base là màu nền tối tương ứng.

Trả về JSON:
{
  "ideaVi": "2-3 câu mô tả ý tưởng bằng tiếng Việt",
  "promptEn": "Prompt tiếng Anh đầy đủ nhiều dòng sẵn sàng dán vào ChatGPT/Gemini",
  "palette": { "accent": "F2C46D", "base": "14213D" }
}`;

  const profile = status.profile || getAiProfile();
  const songs = (program?.items || [])
    .filter((i) => i.kind === "song")
    .map((i) => i.title)
    .slice(0, 6)
    .join(", ");

  try {
    const res = await callModelJsonValidated({
      messages: [
        { role: "system", content: skillSpec },
        {
          role: "user",
          content: `Chủ đề: "${theme}". Câu gốc: "${ref || "không rõ"}". Các bài hát: ${songs || "không có"}. Slot ảnh: ${slotIndex === 0 ? "Ảnh chính (background.png)" : `Ảnh phụ ${slotIndex + 1} (background-${slotIndex + 1}.png)`}.`,
        },
      ],
      images: !isMain && refImageBase64 && profile.supportsVision ? [refImageBase64] : undefined,
      validate: (obj) => {
        if (!obj || typeof obj.promptEn !== "string" || obj.promptEn.trim().length < 40) {
          throw new Error("promptEn quá ngắn hoặc thiếu.");
        }
        return {
          ideaVi: String(obj.ideaVi || fallbackPrompt().ideaVi).trim(),
          promptEn: String(obj.promptEn).trim(),
          palette: {
            accent: /^[0-9a-fA-F]{6}$/.test(obj.palette?.accent || "") ? obj.palette.accent.toUpperCase() : "F2C46D",
            base: /^[0-9a-fA-F]{6}$/.test(obj.palette?.base || "") ? obj.palette.base.toUpperCase() : "14213D",
          },
        };
      },
      logger,
    });
    return res;
  } catch (err) {
    logger?.warn(`AI tạo prompt lỗi (${err.message}), dùng mẫu chuẩn SKILL.md.`);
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
