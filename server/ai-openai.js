/**
 * Client cho mọi dịch vụ tương thích OpenAI Chat Completions
 * (base URL + model + API key). Dùng khi AI_PROVIDER=api hoặc có AI_API_KEY.
 *
 * Không bao giờ ghi khóa API vào log hay thông báo lỗi.
 */

const CHAT_PATH = "/chat/completions";
// Trần token trả lời. Không đặt thì router (vd. OpenRouter) giữ tiền cho mức tối đa của model
// và báo 402 khi tài khoản ít credit. Đổi bằng AI_MAX_TOKENS trong .env.
const DEFAULT_MAX_TOKENS = 16384;

// Thời gian chờ một lần gọi API. Model miễn phí/có suy luận có thể chậm. Đổi bằng AI_TIMEOUT_MS.
const DEFAULT_TIMEOUT_MS = 300000;

function resolveTimeoutMs(value) {
  const n = parseInt(value ?? process.env.AI_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_TIMEOUT_MS;
}

function isTimeoutError(err) {
  return err?.name === "TimeoutError" || err?.name === "AbortError";
}

function timeoutMessage(ms) {
  return `AI trả lời quá lâu (quá ${Math.round(ms / 1000)} giây) nên đã dừng. Thử lại, chọn model nhanh hơn, hoặc tăng AI_TIMEOUT_MS trong .env.`;
}

function resolveMaxTokens(value) {
  const n = parseInt(value ?? process.env.AI_MAX_TOKENS ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_TOKENS;
}

function joinUrl(baseUrl, suffix) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  return `${base}${suffix}`;
}

function stripDataUrlPrefix(image) {
  return String(image || "").replace(/^data:image\/[^;]+;base64,/i, "");
}

function buildMessages(messages, images) {
  const out = (messages || []).map((m) => ({ role: m.role, content: m.content }));
  if (Array.isArray(images) && images.length > 0) {
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].role !== "user") continue;
      const parts = [{ type: "text", text: String(out[i].content || "") }];
      for (const img of images) {
        parts.push({ type: "image_url", image_url: { url: `data:image/png;base64,${stripDataUrlPrefix(img)}` } });
      }
      out[i] = { role: "user", content: parts };
      break;
    }
  }
  return out;
}

function extractContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : String(part?.text || "")))
      .join("");
  }
  return "";
}

function describeHttpError(status, text) {
  const tail = String(text || "").replace(/\s+/g, " ").slice(0, 200);
  if (status === 401 || status === 403) {
    return "Khóa API không hợp lệ hoặc không đủ quyền. Kiểm tra AI_API_KEY trong .env.";
  }
  if (status === 404) {
    return `Không tìm thấy endpoint hoặc model (404). Kiểm tra AI_BASE_URL và AI_CLOUD_MODEL.${tail ? ` ${tail}` : ""}`;
  }
  if (status === 402) {
    return `Tài khoản dịch vụ AI không đủ credit (402). Nạp thêm credit hoặc giảm AI_MAX_TOKENS trong .env.${tail ? ` ${tail}` : ""}`;
  }
  if (status === 429) {
    return "Nhà cung cấp AI đang giới hạn tần suất (429). Thử lại sau ít phút.";
  }
  return `Lỗi API AI (${status})${tail ? `: ${tail}` : "."}`;
}

/** Vì sao nội dung trống — để thông báo và log nói được nguyên nhân. */
function describeEmpty(data) {
  const c = data?.choices?.[0];
  if (c?.finish_reason === "length") return "AI dùng hết số token cho phép trước khi kịp trả lời. Tăng AI_MAX_TOKENS trong .env.";
  if (c?.finish_reason === "content_filter") return "Nhà cung cấp AI đã chặn câu trả lời (content_filter).";
  const thought = String(c?.message?.reasoning_content || c?.message?.reasoning || "").length;
  return `AI trả về nội dung rỗng (finish_reason: ${c?.finish_reason || "không có"}${thought ? `, chỉ có ${thought} ký tự suy nghĩ` : ""}).`;
}

// Router hỏng tạm thời: phản hồi trống hoặc 5xx → gọi lại đúng một lần
const MAX_ATTEMPTS = 2;
class TransientError extends Error {}

async function chatCompletion(options) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestCompletion(options);
    } catch (err) {
      if (!(err instanceof TransientError)) throw err;
      if (attempt >= MAX_ATTEMPTS) throw new Error(`${err.message} Đã thử ${MAX_ATTEMPTS} lần — dịch vụ AI có thể đang trục trặc, hãy thử lại sau ít phút hoặc đổi model.`);
      options.logger?.warn(`${err.message} Đang gọi lại...`);
    }
  }
}

async function requestCompletion({
  baseUrl,
  apiKey,
  model,
  messages,
  images,
  formatJson = true,
  temperature,
  maxTokens,
  timeoutMs,
}) {
  if (!baseUrl) throw new Error("Thiếu AI_BASE_URL cho nhà cung cấp AI.");
  if (!apiKey) throw new Error("Thiếu AI_API_KEY cho nhà cung cấp AI.");
  if (!model) throw new Error("Thiếu AI_CLOUD_MODEL (hoặc AI_MODEL) cho nhà cung cấp AI.");

  const url = joinUrl(baseUrl, CHAT_PATH);
  const effectiveTimeoutMs = resolveTimeoutMs(timeoutMs);
  const signal = AbortSignal.timeout(effectiveTimeoutMs);
  // Hết giờ có thể xảy ra cả khi đang đọc nội dung (router gửi header 200 sớm rồi mới trả lời).
  const guard = async (promise) => {
    try {
      return await promise;
    } catch (err) {
      if (isTimeoutError(err)) throw new Error(timeoutMessage(effectiveTimeoutMs));
      throw err;
    }
  };
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  const payload = {
    model,
    messages: buildMessages(messages, images),
    stream: false,
    max_tokens: resolveMaxTokens(maxTokens),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(formatJson ? { response_format: { type: "json_object" } } : {}),
  };

  const doFetch = (body) =>
    guard(
      fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
      })
    );

  let res = await doFetch(payload);
  if (!res.ok) {
    let errText = await guard(res.text());
    // Một số dịch vụ không hỗ trợ response_format — thử lại 1 lần không kèm tham số này.
    if (formatJson && res.status === 400 && /response_format|json_object/i.test(errText)) {
      const { response_format: _omit, ...rest } = payload;
      res = await doFetch(rest);
      if (!res.ok) {
        errText = await guard(res.text());
        throw new Error(describeHttpError(res.status, errText));
      }
    } else {
      throw new (res.status >= 500 ? TransientError : Error)(describeHttpError(res.status, errText));
    }
  }

  const rawText = await guard(res.text());
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    const tail = rawText.replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`Nhà cung cấp AI trả về dữ liệu không phải JSON${tail ? `: ${tail}` : " (rỗng)."}`);
  }
  // Router đôi khi trả HTTP 200 nhưng nội dung là lỗi (nhà cung cấp phía sau hỏng giữa chừng).
  if (data?.error && !data?.choices) {
    const code = Number(data.error.code) || 0;
    throw new Error(describeHttpError(code || 502, JSON.stringify(data.error)));
  }
  const content = extractContent(data);
  if (!content.trim()) {
    // hết token / bị chặn thì gọi lại cũng vậy
    const permanent = ["length", "content_filter"].includes(data?.choices?.[0]?.finish_reason);
    throw new (permanent ? Error : TransientError)(describeEmpty(data));
  }
  return content;
}

module.exports = { buildMessages, extractContent, describeHttpError, chatCompletion };
