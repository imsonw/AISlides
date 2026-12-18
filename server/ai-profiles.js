/**
 * AI model profiles for Ollama so switching AI_MODEL=qwen2.5-coder:14b <-> gemma4:12b
 * adapts vision support, <thought> stripping, and context size automatically.
 */

const DEFAULT_AI_MODEL = (process.env.AI_MODEL || process.env.OLLAMA_MODEL || "gemma4:12b").trim();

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
];

function getAiProfile(modelName = DEFAULT_AI_MODEL) {
  const name = String(modelName || DEFAULT_AI_MODEL).trim();
  const matched = PROFILE_RULES.find((r) => r.match.test(name));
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
  DEFAULT_AI_MODEL,
  getAiProfile,
  stripThoughtTags,
};
