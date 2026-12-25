/**
 * AI model profiles: tự nhận năng lực (vision, <thought>, context) theo tên model,
 * cho cả Ollama local (AI_LOCAL_MODEL) và dịch vụ OpenAI-compatible (AI_CLOUD_MODEL).
 * Đổi model chỉ cần sửa .env, không sửa code.
 */

const DEFAULT_LOCAL_MODEL_NAME = "gemma4:12b";

function getLocalModel() {
  return (process.env.AI_LOCAL_MODEL || process.env.AI_MODEL || process.env.OLLAMA_MODEL || DEFAULT_LOCAL_MODEL_NAME).trim();
}

function getCloudModel() {
  return (process.env.AI_CLOUD_MODEL || process.env.AI_MODEL || "").trim();
}

const PROFILE_RULES = [
  {
    match: /^gemma4\b/i,
    profile: {
      family: "gemma4",
      supportsVision: true,
      stripThought: true,
      think: false,
      numCtx: 8192,
      temperature: 0.2,
    },
  },
  {
    match: /^qwen2\.5-coder\b/i,
    profile: {
      family: "qwen2.5-coder",
      supportsVision: false,
      stripThought: false,
      numCtx: 4096,
      temperature: 0.15,
    },
  },
  {
    match: /^(gemma3|qwen2\.5-?vl|llava|llama3\.2-vision|minicpm-v)\b/i,
    profile: {
      family: "vision-generic",
      supportsVision: true,
      stripThought: false,
      numCtx: 8192,
      temperature: 0.2,
    },
  },
  {
    match: /^gpt-6\b/i,
    profile: {
      family: "gpt-6",
      supportsVision: true,
      stripThought: false,
      numCtx: 128000,
      temperature: 0.2,
    },
  },
  {
    match: /^deepseek-v4/i,
    profile: {
      family: "deepseek-v4",
      supportsVision: true,
      stripThought: true,
      numCtx: 128000,
      temperature: 0.2,
    },
  },
  {
    match: /^(gpt-|o[1345]\b|claude|gemini|deepseek|qwen|mistral)/i,
    profile: {
      family: "cloud-generic",
      supportsVision: true,
      stripThought: false,
      numCtx: 128000,
      temperature: 0.2,
    },
  },
];

function getAiProfile(modelName) {
  const name = String(modelName || getLocalModel()).trim();
  // Router kiểu OpenRouter/TokenRouter đặt tên "nhà-cung-cấp/model" — bỏ tiền tố khi so profile.
  const bare = name.replace(/^[^/:]+\//, "");
  const matched = PROFILE_RULES.find((r) => r.match.test(bare));
  const base = matched
    ? matched.profile
    : {
        family: "generic",
        supportsVision: /vision|vl/i.test(name),
        stripThought: /deepseek-r1|qwq|thought/i.test(name),
        numCtx: 4096,
        temperature: 0.2,
      };

  const envVision = process.env.AI_SUPPORTS_VISION;
  const envThink = process.env.AI_THINK;
  const envCtx = parseInt(process.env.AI_NUM_CTX || process.env.OLLAMA_NUM_CTX || "", 10);
  const think = envThink !== undefined ? envThink === "1" || envThink === "true" : base.think;

  return {
    model: name,
    family: base.family,
    supportsVision: envVision !== undefined ? envVision === "1" || envVision === "true" : base.supportsVision,
    stripThought: base.stripThought,
    ...(think !== undefined ? { think } : {}),
    numCtx: Number.isFinite(envCtx) && envCtx > 0 ? envCtx : base.numCtx,
    temperature: base.temperature,
  };
}

function stripThoughtTags(raw) {
  const s = String(raw || "");
  return s
    .replace(/<thought>[\s\S]*?<\/thought>/gi, "")
    .replace(/<thought>[\s\S]*$/gi, "")
    .trim();
}

module.exports = {
  DEFAULT_AI_MODEL: getLocalModel(),
  DEFAULT_LOCAL_MODEL_NAME,
  getLocalModel,
  getCloudModel,
  getAiProfile,
  stripThoughtTags,
};
