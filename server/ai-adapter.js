/**
 * Unified AI Adapter: chọn nhà cung cấp theo cấu hình trong .env.
 * - AI_PROVIDER=local|ollama   -> Ollama trên máy (AI_LOCAL_MODEL / OLLAMA_URL)
 * - AI_PROVIDER=api|openai     -> dịch vụ OpenAI-compatible (AI_BASE_URL / AI_CLOUD_MODEL / AI_API_KEY)
 * - Không đặt AI_PROVIDER      -> tự động: có AI_API_KEY thì cloud, không có thì local
 * Profile vision/think/context do ai-profiles.js quyết định theo tên model.
 */
const { getLocalModel, getCloudModel, getAiProfile, stripThoughtTags } = require("./ai-profiles");
const { chatCompletion } = require("./ai-openai");

const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const DEFAULT_CLOUD_BASE_URL = "https://llm.wokushop.com/v1";

function normalizeProvider(value) {
  const s = String(value || "").trim().toLowerCase();
  if (s === "local" || s === "ollama") return "local";
  if (s === "api" || s === "openai" || s === "cloud") return "api";
  return "";
}

function stripTrailingSlash(url) {
  return String(url || "").trim().replace(/\/+$/, "");
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return String(url || "").replace(/^https?:\/\//, "").split("/")[0];
  }
}

/**
 * Cấu hình provider đang dùng. Không bao giờ trả khóa API ra ngoài qua getAiStatus().
 */
function getProviderConfig() {
  const forced = normalizeProvider(process.env.AI_PROVIDER);
  const apiKey = String(process.env.AI_API_KEY || "").trim();
  const provider = forced || (apiKey ? "api" : "local");

  if (provider === "api") {
    const baseUrl = stripTrailingSlash(process.env.AI_BASE_URL || DEFAULT_CLOUD_BASE_URL);
    const model = getCloudModel();
    let reason = "";
    if (!baseUrl) reason = "Thiếu AI_BASE_URL trong .env";
    else if (!apiKey) reason = "Thiếu AI_API_KEY trong .env";
    else if (!model) reason = "Thiếu AI_CLOUD_MODEL (hoặc AI_MODEL) trong .env";
    return {
      provider,
      baseUrl,
      model,
      apiKey,
      hasKey: Boolean(apiKey),
      configured: !reason,
      reason,
      forced: Boolean(forced),
    };
  }

  const model = getLocalModel();
  const reason = model ? "" : "Thiếu AI_LOCAL_MODEL trong .env";
  return {
    provider: "local",
    baseUrl: OLLAMA_URL,
    model,
    apiKey: "",
    hasKey: false,
    configured: !reason,
    reason,
    forced: Boolean(forced),
  };
}

function getActiveModel() {
  return getProviderConfig().model;
}

async function getAiStatus() {
  const cfg = getProviderConfig();
  const profile = getAiProfile(cfg.model);
  const base = {
    provider: cfg.provider,
    configured: cfg.configured,
    ready: cfg.configured,
    running: cfg.configured,
    hasModel: cfg.configured,
    hasKey: cfg.hasKey,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    profile,
    models: [],
    ...(cfg.reason ? { reason: cfg.reason } : {}),
  };

  if (cfg.provider === "api") return base;

  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, {
      signal: AbortSignal.timeout(1800),
    });
    if (!res.ok) return { ...base, running: false, hasModel: false, ready: false };
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name || m.model || "");
    const baseName = cfg.model.split(":")[0];
    const hasModel = models.some((m) => m === cfg.model || m.startsWith(baseName));
    return { ...base, running: true, hasModel, ready: hasModel, models };
  } catch {
    return { ...base, running: false, hasModel: false, ready: false };
  }
}

function extractJsonObject(raw) {
  const cleaned = stripThoughtTags(raw);
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  try {
    return JSON.parse(candidate);
  } catch {
    const first = candidate.indexOf("{");
    const last = candidate.lastIndexOf("}");
    if (first >= 0 && last > first) {
      return JSON.parse(candidate.slice(first, last + 1));
    }
    throw new Error("AI trả về JSON không hợp lệ.");
  }
}

async function callModelChat({ messages, images, formatJson = true, numCtx, temperature, think, logger }) {
  const cfg = getProviderConfig();
  const profile = getAiProfile(cfg.model);
  const finalMessages = messages.map((m) => ({ ...m }));

  if (cfg.provider === "api") {
    if (!cfg.configured) {
      throw new Error(`AI cloud chưa được cấu hình: ${cfg.reason}.`);
    }
    const useVision = Array.isArray(images) && images.length > 0 && profile.supportsVision;
    logger?.info(
      `Gọi AI cloud ${cfg.model} tại ${hostOf(cfg.baseUrl)} (vision=${useVision ? "yes" : "no"})...`
    );
    const content = await chatCompletion({
      baseUrl: cfg.baseUrl,
      apiKey: cfg.apiKey,
      model: cfg.model,
      messages: finalMessages,
      images: useVision ? images : undefined,
      formatJson,
      temperature: temperature ?? profile.temperature,
      logger,
    });
    return profile.stripThought ? stripThoughtTags(content) : content.trim();
  }

  if (Array.isArray(images) && images.length > 0 && profile.supportsVision) {
    const cleanImgs = images.map((img) => String(img).replace(/^data:image\/[^;]+;base64,/i, ""));
    for (let i = finalMessages.length - 1; i >= 0; i--) {
      if (finalMessages[i].role === "user") {
        finalMessages[i] = { ...finalMessages[i], images: cleanImgs };
        break;
      }
    }
  }

  const effectiveThink = think !== undefined ? think : profile.think;
  logger?.info(`Gọi model ${cfg.model} (vision=${profile.supportsVision}, ctx=${numCtx || profile.numCtx})...`);
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: cfg.model,
      messages: finalMessages,
      stream: false,
      ...(effectiveThink !== undefined ? { think: effectiveThink } : {}),
      ...(formatJson ? { format: "json" } : {}),
      options: {
        num_ctx: numCtx || profile.numCtx,
        temperature: temperature ?? profile.temperature,
      },
    }),
    signal: AbortSignal.timeout(180000),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Lỗi Ollama (${res.status}): ${txt.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = String(data.message?.content || "");
  return profile.stripThought ? stripThoughtTags(content) : content.trim();
}

async function callModelJsonValidated({ messages, images, validate, numCtx, temperature, logger }) {
  const raw = await callModelChat({ messages, images, formatJson: true, numCtx, temperature, logger });
  try {
    const parsed = extractJsonObject(raw);
    return validate ? validate(parsed) : parsed;
  } catch (firstErr) {
    logger?.warn(`JSON lần 1 chưa đạt (${firstErr.message}) — đang tự sửa 1 lượt...`);
    const repairMessages = [
      ...messages,
      { role: "assistant", content: raw },
      {
        role: "user",
        content: `Kết quả JSON vừa rồi bị lỗi: ${firstErr.message}. Hãy trả về duy nhất JSON hợp lệ đúng cấu trúc đã yêu cầu, không giải thích thêm.`,
      },
    ];
    const repaired = await callModelChat({
      messages: repairMessages,
      formatJson: true,
      numCtx,
      temperature: 0.1,
      logger,
    });
    const parsed2 = extractJsonObject(repaired);
    return validate ? validate(parsed2) : parsed2;
  }
}

const VALID_KINDS = new Set(["item", "song", "scripture", "reading", "sermon", "announcements", "closing"]);

function validateProgramJson(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Root program.json phải là object.");
  }
  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    throw new Error("Thiếu danh sách items trong program.json.");
  }
  const type = raw.type === "truyen-giang" ? "truyen-giang" : "tho-phuong";
  const items = raw.items
    .filter((it) => it && typeof it === "object" && String(it.title || "").trim())
    .map((it) => ({
      ...it,
      kind: VALID_KINDS.has(it.kind) ? it.kind : "item",
      title: String(it.title).trim(),
    }));
  if (items.length === 0) {
    throw new Error("Không có mục hợp lệ nào trong items.");
  }
  return {
    type,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || "")) ? raw.date : new Date().toISOString().slice(0, 10),
    title: String(raw.title || "").trim() || (type === "truyen-giang" ? "Chương trình Thánh nhạc & Chia sẻ niềm tin" : "LỄ THỜ PHƯỢNG CHÚA"),
    theme: String(raw.theme || "").trim(),
    keyVerseRef: String(raw.keyVerseRef || "").trim(),
    speakerLabel: String(raw.speakerLabel || (type === "truyen-giang" ? "Diễn giả" : "Giảng lời Chúa")).trim(),
    speaker: String(raw.speaker || "").trim(),
    host: String(raw.host || "").trim(),
    ...(raw.design ? { design: raw.design } : {}),
    ...(raw.palette ? { palette: raw.palette } : {}),
    ...(raw.openingHasText ? { openingHasText: true } : {}),
    items,
  };
}

module.exports = {
  OLLAMA_URL,
  DEFAULT_CLOUD_BASE_URL,
  getProviderConfig,
  getActiveModel,
  getAiStatus,
  extractJsonObject,
  callModelChat,
  callModelJsonValidated,
  validateProgramJson,
};
