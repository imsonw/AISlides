/**
 * Tự lo slide mở đầu cho chương trình mới (phong cách "sáng tạo"):
 *   có AI vẽ ảnh  → chọn kiểu hợp chủ đề → viết prompt theo kiểu → vẽ → background.png
 *   không có / vẽ hỏng → ảnh hợp nhất trong thư viện → chọn kiểu hợp chủ đề và dùng được với ảnh có sẵn
 * AI chọn kiểu; không có AI thì theo dịp lễ và từ khoá. Mọi lỗi ở đây chỉ ghi log, không làm hỏng việc lên khung chương trình.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { OPENING_STYLES, CREATIVE } = require("../.claude/skills/church-slides/scripts/opening-styles");
const { getAiStatus, callModelJsonValidated } = require("./ai-adapter");
const { resolveSeason } = require("./seasons");
const { generateBackgroundPrompt, recommendLibraryWithAi } = require("./ollama");
const { listLibraryImages, uniqueImages, fallbackRecommend, resolveLibraryFile } = require("./bg-library");
const { getImageConfig, generateImage } = require("./ai-image");

const fold = (s) =>
  ` ${String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

const weekOf = (p) => Math.floor(Date.parse(p.date) / (7 * 864e5)) || 0;
const sermonOf = (p) => (p.items || []).find((i) => i.kind === "sermon");
const readingOf = (p) => (p.items || []).find((i) => i.kind === "scripture" && i.ref);

/** Không có AI: dịp lễ + từ khoá của kiểu, tránh kiểu vừa dùng; ngang điểm thì luân phiên theo tuần. */
function chooseStyleByRules(program, { ids, season, recent = [] }) {
  const hay = fold([program.theme, program.title, sermonOf(program)?.title, readingOf(program)?.keyVerse?.text].filter(Boolean).join(" "));
  const week = weekOf(program);
  const scored = ids.map((id, i) => {
    const m = OPENING_STYLES[id].match || {};
    const hits = (m.keywords || []).filter((k) => hay.includes(fold(k)));
    const fits = Boolean(season && (m.seasons || []).includes(season.id));
    const near = recent.indexOf(id); // 0 = tuần vừa rồi
    return { id, hits, fits, score: hits.length * 3 + (fits ? 4 : 0) - (near >= 0 ? 4 - near : 0), turn: (i - week % ids.length + ids.length) % ids.length };
  });
  const best = scored.sort((a, b) => b.score - a.score || a.turn - b.turn)[0];
  const why = best.fits ? `hợp dịp ${season.name}` : best.hits.length ? `chủ đề nhắc đến "${best.hits[0]}"` : "luân phiên để các tuần không giống nhau";
  return { id: best.id, reason: `Chọn theo chủ đề: ${why}.`, by: "rules" };
}

async function chooseStyle(program, { ids, season, recent = [], image = null, logger, ask = callModelJsonValidated, status }) {
  const st = status || (await getAiStatus());
  if (st.ready) {
    try {
      const reading = readingOf(program);
      return await ask({
        messages: [
          {
            role: "system",
            content: `Bạn là giám đốc mỹ thuật của Hội Thánh Tin Lành. Chọn MỘT kiểu slide mở đầu hợp nhất với chủ đề, câu gốc và dịp lễ.
Các kiểu:
${ids.map((id) => `- ${id}: ${OPENING_STYLES[id].match.suits}`).join("\n")}
Nguyên tắc: ý nghĩa và cảm xúc của chủ đề là chính; đừng chọn kiểu rực rỡ cho chủ đề thương khó, đừng chọn kiểu u tối cho chủ đề vui mừng.${recent.length ? `\nVừa dùng các tuần gần đây (tránh nếu có kiểu khác hợp tương đương): ${recent.join(", ")}.` : ""}
Trả về JSON: { "id": "<một mã ở trên>", "reason": "1 câu tiếng Việt ngắn: vì sao hợp chủ đề" }`,
          },
          {
            role: "user",
            content: [
              `Chủ đề: "${program.theme || program.title || "không rõ"}".`,
              program.keyVerseRef ? `Câu gốc: ${program.keyVerseRef}${reading?.keyVerse?.text ? ` — "${reading.keyVerse.text}"` : ""}.` : "",
              sermonOf(program)?.title ? `Bài giảng: "${sermonOf(program).title}".` : "",
              season ? `Dịp: ${season.name}.` : "",
              image ? `Ảnh sẽ dùng: ${[image.sourceTheme, image.mood].filter(Boolean).join("; ") || image.name}.` : "",
            ].filter(Boolean).join("\n"),
          },
        ],
        validate: (o) => {
          const id = String(o?.id || "").trim();
          if (!ids.includes(id)) throw new Error(`id phải là một trong: ${ids.join(", ")}`);
          return { id, reason: String(o.reason || "").trim().replace(/\s+/g, " ").slice(0, 200), by: "ai" };
        },
        logger,
      });
    } catch (err) {
      logger?.warn(`AI chưa chọn được kiểu mở đầu (${err.message}) — chọn theo quy tắc.`);
    }
  }
  return chooseStyleByRules(program, { ids, season, recent });
}

/** Ảnh thư viện hợp chủ đề nhất: AI chọn, không có thì theo từ khoá. null nếu thư viện trống. */
async function pickLibraryImage(program, { season, logger, images, rank = recommendLibraryWithAi }) {
  const all = images || (await uniqueImages(listLibraryImages()));
  if (!all.length) return null;
  const theme = [program.theme || program.title, season?.name].filter(Boolean).join(" · ");
  // xếp theo từ khoá trước để ảnh liên quan luôn nằm trong danh sách gửi cho AI (tối đa 40 ảnh)
  const ranked = fallbackRecommend(all, theme, all.length);
  try {
    const picks = await rank(ranked, { theme, slotIndex: 0, limit: 1 }, logger);
    const hit = (picks || []).map((p) => all.find((x) => x.relKey === p?.relKey)).find(Boolean);
    if (hit) return hit;
  } catch (err) {
    logger?.warn(`AI chưa chọn được ảnh thư viện (${err.message}) — chọn theo từ khoá.`);
  }
  // nhiều ảnh ngang điểm (thường là không ảnh nào khớp) → luân phiên theo tuần
  const ties = ranked.filter((x) => x.score === ranked[0].score);
  return ties[weekOf(program) % ties.length];
}

const toSlide = (input) => sharp(input).rotate().resize(1920, 1080, { fit: "cover" }).png().toBuffer();

/** Kiểu mở đầu của các chương trình khác gần nhất (mới nhất trước). */
function recentStyles(programsDir, currentDir, limit = 3) {
  const out = [];
  for (const name of fs.existsSync(programsDir) ? fs.readdirSync(programsDir) : []) {
    const f = path.join(programsDir, name, "program.json");
    if (path.dirname(f) === path.resolve(currentDir)) continue;
    try {
      const p = JSON.parse(fs.readFileSync(f, "utf8"));
      if (p.design === CREATIVE && p.openingStyle) out.push({ id: p.openingStyle, at: fs.statSync(f).mtimeMs });
    } catch {
      /* thư mục không phải chương trình */
    }
  }
  return [...new Set(out.sort((a, b) => b.at - a.at).map((x) => x.id))].slice(0, limit);
}

/**
 * Chọn kiểu + ảnh cho chương trình ở progDir, ghi openingStyle / openingAuto vào program.json và background.png.
 * onStep(id, { note, ai }) báo tiến độ; id = "style" (chọn kiểu) | "image" (ảnh nền). deps để test thay AI.
 */
async function autoOpening(progDir, { programsDir = path.dirname(progDir), recentScenes = [], onStep, logger, deps = {} } = {}) {
  const file = path.join(progDir, "program.json");
  let program = JSON.parse(fs.readFileSync(file, "utf8"));
  if (program.design !== CREATIVE || program.openingStyle) return null;
  const { chooseStyleFn = chooseStyle, draw = generateImage, imageConfig = getImageConfig(), promptFn = generateBackgroundPrompt, pick = pickLibraryImage } = deps;
  const season = resolveSeason(program);
  const recent = recentStyles(programsDir, progDir);
  const target = path.join(progDir, "background.png");
  const hasOwn = fs.readdirSync(progDir).some((f) => /^background\.(png|jpe?g|webp)$/i.test(f));
  const all = Object.keys(OPENING_STYLES);
  let style = null, source = hasOwn ? "own" : "none", image = null, sceneEn = "";

  if (!hasOwn && imageConfig.configured) {
    try {
      await onStep?.("style", { ai: true, note: "Đọc chủ đề, câu gốc và dịp lễ" });
      style = await chooseStyleFn(program, { ids: all, season, recent, logger });
      await onStep?.("style", { note: style.reason });
      await onStep?.("image", { ai: true, note: "Đang viết mô tả bức ảnh theo chủ đề" });
      const prompt = await promptFn({ program: { ...program, openingStyle: style.id }, slotIndex: 0, recentScenes, logger });
      await onStep?.("image", { note: "Đang vẽ, thường mất 30 giây đến 2 phút" });
      logger?.info(`Vẽ ảnh nền bằng ${imageConfig.model} (kiểu ${style.id})...`);
      fs.writeFileSync(target, await toSlide(await draw({ prompt: prompt.promptEn, config: imageConfig })));
      source = "ai";
      sceneEn = prompt.sceneEn || "";
    } catch (err) {
      logger?.info(`AI chưa vẽ được ảnh, dùng tạm ảnh thư viện; bạn có thể tự thêm ảnh ở bước sau. (Chi tiết: ${err.message})`);
      style = null; // chọn lại: kiểu phải hợp với ảnh có sẵn
    }
  } else if (!hasOwn) logger?.info(`AI vẽ ảnh chưa bật (${imageConfig.reason}) → dùng ảnh trong thư viện.`);

  if (source === "none") {
    await onStep?.("image", { ai: false, note: imageConfig.configured ? "Đang chọn tạm một ảnh trong thư viện" : "" });
    try {
      image = await pick(program, { season, logger });
      const src = image && resolveLibraryFile(image.relKey);
      if (src) {
        fs.writeFileSync(target, await toSlide(src));
        source = "library";
        await onStep?.("image", { note: "Dùng tạm ảnh thư viện, bạn có thể tự thêm ảnh ở bước sau" });
        logger?.info(`Ảnh nền từ thư viện: ${image.relKey}`);
      } else image = null;
    } catch (err) {
      image = null;
      logger?.warn(`Chưa lấy được ảnh thư viện: ${err.message}`);
    }
  }
  if (!style) {
    // ảnh có sẵn → chỉ các kiểu cắt ảnh vào khung, hợp với mọi loại ảnh; chưa có ảnh nào → mọi kiểu (có nền vẽ sẵn)
    const ids = source === "none" ? all : all.filter((id) => OPENING_STYLES[id].match.anyPhoto);
    await onStep?.("style", { note: source === "library" ? "Chọn kiểu hợp với ảnh" : "" });
    style = await chooseStyleFn(program, { ids, season, recent, image, logger });
  }
  program = { ...program, openingStyle: style.id, openingAuto: { by: style.by, reason: style.reason, image: source } };
  fs.writeFileSync(file, JSON.stringify(program, null, 2) + "\n", "utf8");
  logger?.info(`Kiểu mở đầu: ${style.id} — ${style.reason}`);
  return { style, source, image: image?.relKey || null, sceneEn };
}

module.exports = { autoOpening, chooseStyle, chooseStyleByRules, pickLibraryImage, recentStyles };
