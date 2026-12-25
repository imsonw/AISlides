const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { spawnSync } = require("child_process");
const sharp = require("sharp");
const { ROOT } = require("./helpers");
const { getAiProfile, stripThoughtTags } = require(path.join(ROOT, "server/ai-profiles"));
const { extractJsonObject, validateProgramJson, getProviderConfig, getAiStatus } = require(path.join(ROOT, "server/ai-adapter"));
const { chatCompletion } = require(path.join(ROOT, "server/ai-openai"));
const { LogStore } = require(path.join(ROOT, "server/logger"));
const { listLibraryImages, recommendLibraryImages } = require(path.join(ROOT, "server/bg-library"));
const { parseProgramFallback, buildFallbackBackgroundPrompt } = require(path.join(ROOT, "server/ollama"));
const { normalizeImageToPng } = require(path.join(ROOT, "server/ocr-mac"));

test("ai-profiles nhận diện đúng năng lực qwen2.5-coder:14b và gemma4:12b", () => {
  const qwen = getAiProfile("qwen2.5-coder:14b");
  assert.strictEqual(qwen.supportsVision, false);
  assert.strictEqual(qwen.stripThought, false);
  assert.strictEqual(qwen.think, undefined);

  const gemma = getAiProfile("gemma4:12b");
  assert.strictEqual(gemma.supportsVision, true);
  assert.strictEqual(gemma.stripThought, true);
  assert.strictEqual(gemma.think, false);
});

test("ai-profiles bỏ tiền tố nhà cung cấp kiểu router (deepseek/..., openai/...)", () => {
  const ds = getAiProfile("deepseek/deepseek-v4.1-flash-1214-free");
  assert.strictEqual(ds.family, "deepseek-v4");
  assert.strictEqual(ds.model, "deepseek/deepseek-v4.1-flash-1214-free");
  assert.strictEqual(getAiProfile("openai/gpt-6.2").family, "gpt-6");
});

const AI_ENV_KEYS = [
  "AI_PROVIDER",
  "AI_API_KEY",
  "AI_BASE_URL",
  "AI_MODEL",
  "AI_LOCAL_MODEL",
  "AI_CLOUD_MODEL",
  "OLLAMA_MODEL",
];

async function withAiEnv(overrides, fn) {
  const saved = {};
  for (const key of AI_ENV_KEYS) saved[key] = process.env[key];
  for (const key of AI_ENV_KEYS) delete process.env[key];
  Object.assign(process.env, overrides);
  try {
    return await fn();
  } finally {
    for (const key of AI_ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

test("env.js đọc .env có export, comment và nháy đúng", () => {
  const { parseEnv } = require(path.join(ROOT, "server/env"));
  const parsed = parseEnv(
    [
      "# comment",
      "export AI_PROVIDER=api",
      'AI_API_KEY="sk-abc"   # key',
      "AI_X='a # b'",
      "AI_URL=https://llm.wokushop.com/v1",
      "AI_EMPTY=",
    ].join("\n")
  );
  assert.strictEqual(parsed.AI_PROVIDER, "api");
  assert.strictEqual(parsed.AI_API_KEY, "sk-abc");
  assert.strictEqual(parsed.AI_X, "a # b");
  assert.strictEqual(parsed.AI_URL, "https://llm.wokushop.com/v1");
  assert.strictEqual(parsed.AI_EMPTY, "");
});

test("chọn provider: không có AI_API_KEY thì chạy local", async () => {
  await withAiEnv({ AI_LOCAL_MODEL: "gemma4:12b" }, () => {
    const cfg = getProviderConfig();
    assert.strictEqual(cfg.provider, "local");
    assert.strictEqual(cfg.configured, true);
    assert.strictEqual(cfg.model, "gemma4:12b");
    assert.strictEqual(cfg.hasKey, false);
  });
});

test("chọn provider: có AI_API_KEY thì tự chuyển sang cloud", async () => {
  await withAiEnv(
    { AI_API_KEY: "sk-test", AI_BASE_URL: "https://llm.wokushop.com/v1/", AI_CLOUD_MODEL: "gpt-6.2-sol" },
    () => {
      const cfg = getProviderConfig();
      assert.strictEqual(cfg.provider, "api");
      assert.strictEqual(cfg.configured, true);
      assert.strictEqual(cfg.model, "gpt-6.2-sol");
      assert.strictEqual(cfg.baseUrl, "https://llm.wokushop.com/v1");
      assert.strictEqual(cfg.hasKey, true);
    }
  );
});

test("chọn provider: AI_PROVIDER=local ép Ollama dù vẫn còn khóa API", async () => {
  await withAiEnv({ AI_PROVIDER: "local", AI_API_KEY: "sk-test", AI_LOCAL_MODEL: "gemma4:12b" }, () => {
    const cfg = getProviderConfig();
    assert.strictEqual(cfg.provider, "local");
    assert.strictEqual(cfg.model, "gemma4:12b");
  });
});

test("chọn provider: AI_PROVIDER=api thiếu model hoặc thiếu khóa đều báo rõ lý do", async () => {
  await withAiEnv({ AI_PROVIDER: "api", AI_API_KEY: "sk-test" }, () => {
    const cfg = getProviderConfig();
    assert.strictEqual(cfg.provider, "api");
    assert.strictEqual(cfg.configured, false);
    assert.match(cfg.reason, /AI_CLOUD_MODEL/);
  });
  await withAiEnv({ AI_PROVIDER: "api", AI_CLOUD_MODEL: "gpt-6.2-sol" }, () => {
    const cfg = getProviderConfig();
    assert.strictEqual(cfg.configured, false);
    assert.match(cfg.reason, /AI_API_KEY/);
  });
});

test("getAiStatus provider cloud không gọi Ollama và không trả khóa API", async () => {
  const originalFetch = global.fetch;
  let called = 0;
  global.fetch = async () => {
    called += 1;
    throw new Error("không được gọi mạng khi provider cloud");
  };
  try {
    await withAiEnv({ AI_API_KEY: "sk-secret", AI_CLOUD_MODEL: "gpt-6.2-sol" }, async () => {
      const st = await getAiStatus();
      assert.strictEqual(st.provider, "api");
      assert.strictEqual(st.ready, true);
      assert.strictEqual(called, 0);
      assert.ok(!JSON.stringify(st).includes("sk-secret"));
    });
  } finally {
    global.fetch = originalFetch;
  }
});

test("ai-openai gửi Bearer token, ảnh thành image_url và yêu cầu JSON", async () => {
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const out = await chatCompletion({
      baseUrl: "https://llm.wokushop.com/v1/",
      apiKey: "sk-secret",
      model: "gpt-6.2-sol",
      messages: [
        { role: "system", content: "x" },
        { role: "user", content: "đọc ảnh" },
      ],
      images: ["data:image/png;base64,AAAB"],
      formatJson: true,
      temperature: 0.2,
    });
    assert.strictEqual(out, '{"ok":true}');
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0].url, "https://llm.wokushop.com/v1/chat/completions");
    assert.strictEqual(calls[0].init.headers.Authorization, "Bearer sk-secret");
    const body = JSON.parse(calls[0].init.body);
    assert.strictEqual(body.model, "gpt-6.2-sol");
    assert.strictEqual(body.response_format.type, "json_object");
    assert.ok(body.max_tokens > 0 && body.max_tokens <= 16384, "luôn gửi trần max_tokens");
    const userMsg = body.messages[body.messages.length - 1];
    assert.ok(Array.isArray(userMsg.content));
    assert.strictEqual(userMsg.content[1].type, "image_url");
    assert.strictEqual(userMsg.content[1].image_url.url, "data:image/png;base64,AAAB");
  } finally {
    global.fetch = originalFetch;
  }
});

test("ai-openai tự thử lại khi server không hỗ trợ response_format", async () => {
  let attempts = 0;
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    attempts += 1;
    const body = JSON.parse(init.body);
    if (attempts === 1) {
      assert.ok(body.response_format);
      return new Response("response_format is not supported", { status: 400 });
    }
    assert.strictEqual(body.response_format, undefined);
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
  };
  try {
    const out = await chatCompletion({
      baseUrl: "https://llm.wokushop.com/v1",
      apiKey: "sk-secret",
      model: "deepseek-v4.1-flash",
      messages: [{ role: "user", content: "xin chào" }],
      formatJson: true,
    });
    assert.strictEqual(out, '{"ok":true}');
    assert.strictEqual(attempts, 2);
  } finally {
    global.fetch = originalFetch;
  }
});

test("ai-openai dịch lỗi 401 thành thông báo tiếng Việt, không lộ khóa", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response("unauthorized", { status: 401 });
  try {
    await assert.rejects(
      () =>
        chatCompletion({
          baseUrl: "https://llm.wokushop.com/v1",
          apiKey: "sk-secret",
          model: "gpt-6.2-sol",
          messages: [{ role: "user", content: "xin chào" }],
          formatJson: true,
        }),
      (err) => {
        assert.match(err.message, /Khóa API/);
        assert.ok(!err.message.includes("sk-secret"));
        return true;
      }
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("stripThoughtTags và extractJsonObject lọc sạch thẻ <thought> của Gemma 4", () => {
  const raw = `<thought>Đang suy nghĩ về JSON...</thought>\n\`\`\`json\n{"type":"tho-phuong","items":[{"kind":"item","title":"Lời mời thờ phượng"}]}\n\`\`\``;
  assert.strictEqual(stripThoughtTags(raw).startsWith("```json"), true);
  const parsed = extractJsonObject(raw);
  const validated = validateProgramJson(parsed);
  assert.strictEqual(validated.type, "tho-phuong");
  assert.strictEqual(validated.items[0].title, "Lời mời thờ phượng");
});

test("LogStore ghi nhật ký ra bộ nhớ và file run.log", () => {
  const store = new LogStore();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "log-test-"));
  const logFile = path.join(tmpDir, "run.log");
  const logger = store.forJob("job123", logFile);
  logger.info("Dòng thông tin 1");
  logger.warn("Cảnh báo thử");
  const txt = store.getText("job123");
  assert.match(txt, /Dòng thông tin 1/);
  assert.match(txt, /\[WARN\] Cảnh báo thử/);
  assert.ok(fs.existsSync(logFile));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("bg-library quét được ảnh từ thư viện nhóm và programs/", async () => {
  const all = listLibraryImages();
  assert.ok(all.some((img) => img.source === "program" && img.relKey.includes("2026-11-29_tho-phuong")));
  const recs = await recommendLibraryImages({ theme: "Tạ ơn Chúa", slotIndex: 0, limit: 3 });
  assert.ok(recs.length >= 1);
  assert.ok(recs[0].reason);
  assert.ok(recs[0].suggestedPalette?.accent);
});

test("parseProgramFallback và buildFallbackBackgroundPrompt hoạt động chuẩn", () => {
  const yaml = require("js-yaml");
  const stdItems = yaml.load(fs.readFileSync(path.join(ROOT, "library/muc-chuan.yaml"), "utf8"));
  const prog = parseProgramFallback(
    "Chủ đề: Tạ ơn Chúa\n1. Lời mời thờ phượng - Hướng dẫn\n2. Thánh ca 52: Quanh Đêm Luôn Ngày\n3. Xác quyết niềm tin: Bài Tín Điều Các Sứ Đồ\n4. Đọc Kinh Thánh: Thi Thiên 77:11-15",
    "hien-dai",
    stdItems
  );
  assert.strictEqual(prog.design, "hien-dai");
  assert.strictEqual(prog.theme, "Tạ ơn Chúa");
  assert.strictEqual(prog.items[1].kind, "song");
  assert.strictEqual(prog.items[2].titleOnly, true);
  assert.strictEqual(prog.items[3].kind, "scripture");

  const p1 = buildFallbackBackgroundPrompt({ program: prog, slotIndex: 0, openingHasText: false });
  assert.match(p1.promptEn, /LEFT 55%/);
  assert.match(p1.promptEn, /Absolutely no text/);

  const pPoster = buildFallbackBackgroundPrompt({ program: prog, slotIndex: 0, openingHasText: true });
  // ảnh bìa vẫn KHÔNG vẽ chữ (AI vẽ chữ tiếng Việt sai dấu) — chỉ chừa chỗ trống cho tựa
  assert.match(pPoster.promptEn, /Absolutely no text/);
  assert.doesNotMatch(pPoster.promptEn, /LEFT 55%/);
  assert.match(p1.promptEn, /photograph/); // design hien-dai → ảnh chụp

  const p2 = buildFallbackBackgroundPrompt({ program: prog, slotIndex: 1, openingHasText: false });
  assert.match(p2.promptEn, /same style, palette and character/);
});

test("cú pháp tất cả file trong server/ đều hợp lệ", () => {
  const srvDir = path.join(ROOT, "server");
  for (const f of fs.readdirSync(srvDir).filter((x) => x.endsWith(".js"))) {
    const r = spawnSync("node", ["--check", path.join(srvDir, f)], { encoding: "utf8" });
    assert.strictEqual(r.status, 0, `${f}: ${r.stderr}`);
  }
});

test("normalizeImageToPng chuẩn hóa được ảnh PNG đầu vào", async () => {
  const buf = await sharp({ create: { width: 400, height: 200, channels: 3, background: { r: 20, g: 30, b: 60 } } })
    .jpeg()
    .toBuffer();
  const out = await normalizeImageToPng(buf, "test.jpg");
  assert.ok(Buffer.isBuffer(out.pngBuffer));
  assert.ok(out.base64.length > 50);
  const meta = await sharp(out.pngBuffer).metadata();
  assert.strictEqual(meta.format, "png");
});

test("server HTTP API trả về /api/health và /api/backgrounds/library đúng cấu trúc", async () => {
  const { server } = require(path.join(ROOT, "server/index"));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    const health = await healthRes.json();
    assert.strictEqual(health.mode, "local");
    assert.ok(health.ai?.model);

    const libRes = await fetch(`http://127.0.0.1:${port}/api/backgrounds/library`);
    assert.strictEqual(libRes.status, 200);
    const lib = await libRes.json();
    assert.ok(Array.isArray(lib.items));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("ai-openai báo hết giờ rõ ràng khi router gửi 200 sớm rồi chậm trả nội dung", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    status: 200,
    text: () => Promise.reject(Object.assign(new Error("aborted"), { name: "TimeoutError" })),
  });
  try {
    await assert.rejects(
      () =>
        chatCompletion({
          baseUrl: "https://openrouter.ai/api/v1",
          apiKey: "sk-secret",
          model: "nvidia/nemotron-3.5-super-vl:free",
          messages: [{ role: "user", content: "x" }],
          timeoutMs: 1000,
        }),
      (err) => {
        assert.match(err.message, /quá lâu/);
        assert.match(err.message, /AI_TIMEOUT_MS/);
        return true;
      }
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test("ai-openai chấp nhận khoảng trắng giữ kết nối trước JSON và báo lỗi nằm trong body 200", async () => {
  const originalFetch = global.fetch;
  let body = '\n   \n{"choices":[{"message":{"content":"{\\"ok\\":true}"}}]}';
  global.fetch = async () => new Response(body, { status: 200 });
  const call = () =>
    chatCompletion({
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: "sk-secret",
      model: "x/y",
      messages: [{ role: "user", content: "x" }],
    });
  try {
    assert.strictEqual(await call(), '{"ok":true}');
    body = '\n  \n{"error":{"code":429,"message":"rate limited upstream"}}';
    await assert.rejects(call, /429/);
  } finally {
    global.fetch = originalFetch;
  }
});
