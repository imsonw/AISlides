/**
 * Client cho mọi dịch vụ tương thích OpenAI Chat Completions
 * (base URL + model + API key). Dùng khi AI_PROVIDER=api hoặc có AI_API_KEY.
 *
 * Không bao giờ ghi khóa API vào log hay thông báo lỗi.
 */

const CHAT_PATH = "/chat/completions";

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
  if (status === 429) {
    return "Nhà cung cấp AI đang giới hạn tần suất (429). Thử lại sau ít phút.";
  }
  return `Lỗi API AI (${status})${tail ? `: ${tail}` : "."}`;
}

async function chatCompletion({
  baseUrl,
  apiKey,
  model,
  messages,
  images,
  formatJson = true,
  temperature,
  timeoutMs = 180000,
}) {
  if (!baseUrl) throw new Error("Thiếu AI_BASE_URL cho nhà cung cấp AI.");
  if (!apiKey) throw new Error("Thiếu AI_API_KEY cho nhà cung cấp AI.");
  if (!model) throw new Error("Thiếu AI_CLOUD_MODEL (hoặc AI_MODEL) cho nhà cung cấp AI.");

  const url = joinUrl(baseUrl, CHAT_PATH);
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  const payload = {
    model,
    messages: buildMessages(messages, images),
    stream: false,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(formatJson ? { response_format: { type: "json_object" } } : {}),
  };

  const doFetch = (body) =>
    fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

  let res = await doFetch(payload);
  if (!res.ok) {
    let errText = await res.text();
    // Một số dịch vụ không hỗ trợ response_format — thử lại 1 lần không kèm tham số này.
    if (formatJson && res.status === 400 && /response_format|json_object/i.test(errText)) {
      const { response_format: _omit, ...rest } = payload;
      res = await doFetch(rest);
      if (!res.ok) {
        errText = await res.text();
        throw new Error(describeHttpError(res.status, errText));
      }
    } else {
      throw new Error(describeHttpError(res.status, errText));
    }
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("Nhà cung cấp AI trả về dữ liệu không phải JSON.");
  }
  const content = extractContent(data);
  if (!content) throw new Error("AI trả về nội dung rỗng.");
  return content;
}

module.exports = { buildMessages, extractContent, describeHttpError, chatCompletion };
