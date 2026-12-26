/**
 * Vẽ ảnh bằng dịch vụ tương thích OpenAI Images (POST <base>/images/generations): OpenAI, OpenRouter, router riêng…
 * Chỉ bật khi có AI_IMAGE_MODEL trong .env (mỗi ảnh tốn tiền). Không ghi khóa API vào log hay lỗi.
 */
const DEFAULT_TIMEOUT_MS = 300000; // vẽ một ảnh có thể mất 30 giây đến vài phút

function getImageConfig(env = process.env) {
  const s = (k) => String(env[k] || "").trim();
  const model = s("AI_IMAGE_MODEL");
  const baseUrl = (s("AI_IMAGE_BASE_URL") || s("AI_BASE_URL")).replace(/\/+$/, "");
  const apiKey = s("AI_IMAGE_API_KEY") || s("AI_API_KEY");
  const reason = !model ? "chưa đặt AI_IMAGE_MODEL" : !baseUrl ? "thiếu AI_IMAGE_BASE_URL" : !apiKey ? "thiếu AI_IMAGE_API_KEY" : "";
  return { model, baseUrl, apiKey, quality: s("AI_IMAGE_QUALITY"), timeoutMs: parseInt(s("AI_IMAGE_TIMEOUT_MS"), 10) || DEFAULT_TIMEOUT_MS, configured: !reason, reason };
}

/** Vẽ một ảnh ngang, trả về Buffer. */
async function generateImage({ prompt, config = getImageConfig(), fetchFn = fetch }) {
  if (!config.configured) throw new Error(`Chưa bật AI vẽ ảnh (${config.reason}).`);
  const signal = AbortSignal.timeout(config.timeoutMs);
  const call = (size) =>
    fetchFn(`${config.baseUrl}/images/generations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({ model: config.model, prompt, n: 1, ...(size ? { size } : {}), ...(config.quality ? { quality: config.quality } : {}) }),
      signal,
    });
  try {
    // 16:9 trước; model chỉ nhận cỡ cố định thì 3:2; không nhận tham số size thì bỏ
    let res;
    for (const size of ["1536x864", "1536x1024", ""]) {
      res = await call(size);
      if (res.ok || ![400, 422].includes(res.status)) break;
      const text = await res.text();
      if (!/size|resolution|dimension|aspect/i.test(text)) throw new Error(`Lỗi API vẽ ảnh (${res.status}): ${text.replace(/\s+/g, " ").slice(0, 200)}`);
      res = { ok: false, status: res.status, text: async () => text };
    }
    if (!res.ok) throw new Error(`Lỗi API vẽ ảnh (${res.status}): ${(await res.text()).replace(/\s+/g, " ").slice(0, 200)}`);
    const item = (await res.json())?.data?.[0];
    if (item?.b64_json) return Buffer.from(item.b64_json, "base64");
    if (/^https:\/\//.test(item?.url || "")) {
      const img = await fetchFn(item.url, { signal });
      if (!img.ok) throw new Error(`Không tải được ảnh vừa vẽ (${img.status}).`);
      return Buffer.from(await img.arrayBuffer());
    }
    throw new Error("API vẽ ảnh không trả về ảnh.");
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") throw new Error(`AI vẽ ảnh quá lâu (quá ${Math.round(config.timeoutMs / 1000)} giây).`);
    throw err;
  }
}

module.exports = { getImageConfig, generateImage };
