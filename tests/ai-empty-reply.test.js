// AI cloud trả nội dung rỗng / 5xx nhất thời → gọi lại một lần; lỗi chắc chắn thì báo ngay, nói rõ lý do.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { ROOT } = require("./helpers");
const { chatCompletion } = require(path.join(ROOT, "server/ai-openai"));

const reply = (content, finish_reason = "stop", extra = {}) => new Response(JSON.stringify({ choices: [{ finish_reason, message: { content, ...extra } }] }));
async function call(replies) {
  const real = globalThis.fetch, warns = [];
  let n = 0;
  globalThis.fetch = async () => replies[n++]();
  try {
    const r = await chatCompletion({ baseUrl: "https://x/v1", apiKey: "bi-mat", model: "m", messages: [{ role: "user", content: "a" }], logger: { warn: (m) => warns.push(m) } }).then((text) => ({ text }), (e) => ({ error: e.message }));
    return { ...r, n, warns };
  } finally { globalThis.fetch = real; }
}

test("rỗng hoặc 5xx lần đầu → gọi lại và dùng câu trả lời sau", async () => {
  for (const first of [() => reply("", "stop", { reasoning_content: "nghĩ" }), () => reply(null), () => new Response("bad gateway", { status: 502 })]) {
    const r = await call([first, () => reply("{}")]);
    assert.deepStrictEqual([r.text, r.n, r.warns.length], ["{}", 2, 1]);
  }
});

test("rỗng cả hai lần → dừng, thông báo có lý do", async () => {
  const r = await call([() => reply(""), () => reply("", "stop", { reasoning_content: "nghĩ" })]);
  assert.strictEqual(r.n, 2);
  assert.match(r.error, /rỗng.*4 ký tự suy nghĩ.*thử lại/);
});

test("hết token hoặc sai khóa → không gọi lại", async () => {
  const len = await call([() => reply("", "length")]);
  assert.deepStrictEqual([len.n, /AI_MAX_TOKENS/.test(len.error)], [1, true]);
  assert.strictEqual((await call([() => new Response("no", { status: 401 })])).n, 1);
});
