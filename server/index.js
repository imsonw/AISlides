#!/usr/bin/env node
/**
 * Local Node.js API & static server for AutoSlides.
 * Wraps existing core scripts in .claude/skills/church-slides/scripts/,
 * reads data/tccd.db in read-only mode, and serves web/dist when built.
 *
 * Cấu hình AI đọc từ .env ở gốc repo (xem .env.example): local Ollama hoặc API key.
 */
const { loadEnvFile } = require("./env");
loadEnvFile();

const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn, spawnSync, execFileSync } = require("child_process");
const yaml = require("js-yaml");
const { loadSeasonConfig, detectSeason } = require("./seasons");
const { SequentialQueue } = require("./queue");
const { MAX_PDF_BYTES, MAX_PDF_PAGES, extractPdfPages } = require("./pdf-extract");
const {
  checkOllamaStatus,
  summarizePdfToDeck,
  normalizeSlideDeck,
  parseProgramWithAi,
  generateBackgroundPrompt,
  recommendLibraryWithAi,
  tagImageWithVision,
} = require("./ollama");
const { getAiStatus, getProviderConfig } = require("./ai-adapter");
const { extractTextWithAppleVision, normalizeImageToPng } = require("./ocr-mac");
const {
  listLibraryImages,
  resolveLibraryFile,
  saveUploadedToLibrary,
  recommendLibraryImages,
  fallbackRecommend,
  uniqueImages,
} = require("./bg-library");
const { logStore } = require("./logger");
const { renderPdfDeckToPptx } = require("./render-pdf-deck");
const { rankSongs, CAT_DOI_DAP } = require("./song-search");
const { fillKeyVerseText } = require("./key-verse");
const dbClean = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/db-clean"));
const dbNorm = dbClean.norm;
const { autoOpening } = require("./opening-auto");
const { getImageConfig } = require("./ai-image");
const { trackSteps, contentNote } = require("./job-steps");
const { DESIGNS, CREATIVE } = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/opening-styles"));
const noiDungHeadings = require(path.join(__dirname, "../.claude/skills/church-slides/scripts/headings"));

/**
 * make-noi-dung.js không ghi đè noi-dung.md đã có, nên mục thêm sau (Thêm mục trên web) chưa có tiêu đề để
 * lookup-db.js điền. Bổ sung tiêu đề còn thiếu vào cuối file — định dạng lấy từ headings.js (nguồn duy nhất).
 */
function appendMissingNoiDungHeadings(dir, logger) {
  const mdPath = path.join(dir, "noi-dung.md");
  if (!fs.existsSync(mdPath)) return;
  const prog = JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8"));
  let md = fs.readFileSync(mdPath, "utf8");
  const added = [];
  for (const it of prog.items || []) {
    if (it.titleOnly) continue;
    const needs =
      (it.kind === "song" && !it.lyrics && !it.pptx) ||
      (it.kind === "scripture" && !(it.verses && it.verses.length)) ||
      (noiDungHeadings.doiDapNumber(it) && !(it.lines && it.lines.length));
    if (!needs) continue;
    const prefix = noiDungHeadings.prefixFor(it);
    const heading = noiDungHeadings.headingFor(it);
    if (!prefix || !heading || md.split("\n").some((l) => l === prefix || l.startsWith(prefix + " ("))) continue;
    md = md.replace(/\s*$/, "\n\n") + heading + "\n\n";
    added.push(heading);
  }
  if (added.length) {
    fs.writeFileSync(mdPath, md, "utf8");
    logger?.info?.(`Thêm tiêu đề còn thiếu vào noi-dung.md: ${added.join(" | ")}`);
  }
}

const ROOT = path.resolve(__dirname, "..");
const SCRIPTS = path.join(ROOT, ".claude/skills/church-slides/scripts");
const PROGRAMS_DIR = path.join(ROOT, "programs");
const DB_PATH = path.join(ROOT, "data/tccd.db");
const WEB_DIST = path.join(ROOT, "web/dist");
const TMP_JOBS_DIR = path.join(__dirname, ".tmp-jobs");
const PORT = parseInt(process.env.PORT || "4173", 10);
const ACCESS_CODE = (process.env.AUTOSLIDES_ACCESS_CODE || "").trim();
const REFERENCE_PROGRAM = "2026-11-29_tho-phuong";

// Shared sequential queue (concurrency = 1) matching OLLAMA_NUM_PARALLEL=1 for Mac mini M4 16GB
const aiQueue = new SequentialQueue({
  maxJobs: 40,
  ttlMs: 12 * 60 * 60 * 1000,
  onCleanup: (job) => {
    const dir = path.join(TMP_JOBS_DIR, job.id);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  },
});

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
};

function hasBinary(cmd) {
  const r = spawnSync("which", [cmd], { encoding: "utf8" });
  return r.status === 0 && Boolean(r.stdout.trim());
}

function hasKeynote() {
  if (process.platform !== "darwin") return false;
  return fs.existsSync("/Applications/Keynote.app") || fs.existsSync("/System/Applications/Keynote.app");
}

function safeId(id) {
  if (!id || !/^[a-zA-Z0-9._-]+$/.test(id) || id.includes("..")) return null;
  return id;
}

function progPath(id) {
  const clean = safeId(id);
  if (!clean) return null;
  const full = path.resolve(PROGRAMS_DIR, clean);
  if (!full.startsWith(PROGRAMS_DIR + path.sep)) return null;
  return full;
}

function logChannelForProgram(id) {
  return id.startsWith("_web-") ? id.slice(5) : id;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
  });
  res.end(body);
}

function readRawBuffer(req, maxBytes = MAX_PDF_BYTES + 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error("Dữ liệu gửi lên vượt quá giới hạn cho phép."));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function isAuthorized(req, urlObj) {
  if (!ACCESS_CODE) return true;
  const headerCode = String(req.headers["x-access-code"] || "").trim();
  const queryCode = String(urlObj.searchParams.get("code") || "").trim();
  return headerCode === ACCESS_CODE || queryCode === ACCESS_CODE;
}

function sendFile(res, filePath, downloadName) {
  if (!fs.existsSync(filePath)) return sendJson(res, 404, { error: "Không tìm thấy tệp." });
  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Access-Control-Allow-Origin": "*",
  };
  if (downloadName) {
    headers["Content-Disposition"] = `attachment; filename="${encodeURIComponent(downloadName)}"`;
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

function readBody(req, maxBytes = 40 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error("Dữ liệu gửi lên vượt quá giới hạn cho phép."));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function readJsonBody(req) {
  const raw = await readBody(req);
  return raw.trim() ? JSON.parse(raw) : {};
}

function runNodeScript(scriptName, args = [], logger = null) {
  logger?.info(`Chạy script: ${scriptName} ${args.map((a) => path.basename(a)).join(" ")}`);
  const r = spawnSync("node", [path.join(SCRIPTS, scriptName), ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const output = ((r.stdout || "") + "\n" + (r.stderr || "")).trim();
  if (output) {
    for (const line of output.split("\n")) {
      if (line.trim()) logger?.info(`  ${line}`);
    }
  }
  return {
    code: r.status ?? 1,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
    output,
  };
}

/** Như runNodeScript nhưng không chặn server: từng dòng ra nhật ký ngay khi script in, để giao diện hiện đang dựng tới bước nào. */
function runNodeScriptLive(scriptName, args, logger) {
  logger.info(`Chạy script: ${scriptName} ${args.map((a) => path.basename(a)).join(" ")}`);
  return new Promise((resolve) => {
    const child = spawn("node", [path.join(SCRIPTS, scriptName), ...args], { cwd: ROOT });
    const out = { stdout: "", stderr: "" };
    for (const k of ["stdout", "stderr"]) {
      let rest = "";
      child[k].setEncoding("utf8");
      child[k].on("data", (d) => {
        out[k] += d;
        const lines = (rest + d).split("\n");
        rest = lines.pop();
        for (const l of lines) if (l.trim()) logger.info(`  ${l}`);
      });
      child[k].on("end", () => rest.trim() && logger.info(`  ${rest}`));
    }
    child.on("error", (err) => resolve({ code: 1, ...out, output: err.message }));
    child.on("close", (code) => resolve({ code: code ?? 1, ...out, output: `${out.stdout}\n${out.stderr}`.trim() }));
  });
}
// hai lần dựng cùng một chương trình không được ghi chồng lên nhau → xếp hàng theo chương trình
const buildChains = new Map();
function buildQueued(id, args, logger) {
  const run = (buildChains.get(id) || Promise.resolve()).then(() => runNodeScriptLive("build.js", args, logger));
  buildChains.set(id, run);
  void run.finally(() => buildChains.get(id) === run && buildChains.delete(id));
  return run;
}

function queryDb(sql) {
  if (!fs.existsSync(DB_PATH)) return [];
  const out = execFileSync("sqlite3", ["-readonly", "-json", DB_PATH, sql], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return out.trim() ? JSON.parse(out) : [];
}

// ---- Lịch sử cảnh ảnh nền: tránh các tuần liên tiếp ra cùng một cảnh ----
// Mỗi chương trình ghi cảnh ảnh chính vừa tạo prompt vào anh-prompt.json; lần tạo sau (chương trình khác) đọc lại.
const PROMPT_HISTORY_FILE = "anh-prompt.json";
function recordPromptScene(dir, scene) {
  if (!scene || !fs.existsSync(dir)) return;
  try {
    fs.writeFileSync(path.join(dir, PROMPT_HISTORY_FILE), JSON.stringify({ scene, at: new Date().toISOString() }, null, 2) + "\n");
  } catch {
    /* không ghi được lịch sử thì thôi */
  }
}
/** Cảnh ảnh chính của tối đa 6 chương trình khác gần nhất (mới nhất trước). */
function recentPromptScenes(currentDir, limit = 6) {
  const out = [];
  try {
    for (const name of fs.readdirSync(PROGRAMS_DIR)) {
      const dir = path.join(PROGRAMS_DIR, name);
      if (currentDir && path.resolve(dir) === path.resolve(currentDir)) continue;
      const f = path.join(dir, PROMPT_HISTORY_FILE);
      if (!fs.existsSync(f)) continue;
      try {
        const h = JSON.parse(fs.readFileSync(f, "utf8"));
        if (h.scene) out.push(h);
      } catch {
        /* bỏ file hỏng */
      }
    }
  } catch {
    return [];
  }
  return out
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, limit)
    .map((h) => h.scene);
}

// Tựa bài Kinh Thánh đối đáp số n từ CSDL (để gộp dòng tựa AI tách thành mục riêng).
function doiDapTitle(n) {
  try {
    return songIndex().find((s) => s.cat === CAT_DOI_DAP && s.So === n)?.Ten || null;
  } catch {
    return null;
  }
}

// Nhập noi-dung.md vào program.json (lõi), rồi điền chữ câu gốc từ các câu vừa nhập.
function importNoiDung(dir, logger) {
  const r = runNodeScript("import-noi-dung.js", [dir], logger);
  fillKeyVerseFile(dir, logger);
  markDbSources(dir);
  return r;
}
/**
 * Gắn nguồn cho Mục vừa nhập từ noi-dung.md: khối có dòng <!-- csdl:… --> (lookup-db.js ghi khi điền từ CSDL) → "db".
 * Chỉ gắn cho Mục chưa có nguồn: Mục người dùng đã dán/sửa trên web mang sẵn _source "manual" thì giữ nguyên.
 * Không có dấu csdl → để trống, web hiểu là dán tay. Tìm khối theo headings.js (nguồn duy nhất của định dạng tiêu đề).
 */
function markDbSources(dir) {
  const f = path.join(dir, "program.json");
  const mdFile = path.join(dir, "noi-dung.md");
  try {
    const prog = JSON.parse(fs.readFileSync(f, "utf8"));
    const lines = fs.readFileSync(mdFile, "utf8").split("\n");
    const fromDb = (prefix) => {
      const at = lines.findIndex((l) => l.trim() === prefix || l.trim().startsWith(prefix + " ("));
      if (at < 0) return false;
      for (let k = at + 1; k < lines.length && !lines[k].startsWith("## "); k++) {
        if (/^<!--\s*csdl:/.test(lines[k].trim())) return true;
      }
      return false;
    };
    let changed = false;
    for (const it of prog.items || []) {
      const filled =
        (it.kind === "song" && it.lyrics) ||
        (it.kind === "scripture" && it.verses?.length) ||
        (it.kind === "reading" && it.lines?.length);
      if (!filled || it._source) continue;
      const prefix = noiDungHeadings.prefixFor(it);
      if (prefix && fromDb(prefix)) {
        it._source = "db";
        changed = true;
      }
    }
    if (changed) fs.writeFileSync(f, JSON.stringify(prog, null, 2) + "\n", "utf8");
  } catch {
    /* thiếu noi-dung.md / program.json lỗi: để nguyên */
  }
}
function fillKeyVerseFile(dir, logger) {
  const f = path.join(dir, "program.json");
  try {
    const prog = JSON.parse(fs.readFileSync(f, "utf8"));
    if (fillKeyVerseText(prog)) {
      fs.writeFileSync(f, JSON.stringify(prog, null, 2) + "\n", "utf8");
      for (const it of prog.items) if (it.keyVerse?.text) logger?.info?.(`Câu gốc ${it.keyVerse.ref}: lấy chữ từ phần đọc ${it.ref}.`);
    }
  } catch {
    /* program.json lỗi thì để import báo */
  }
}

function escSql(s) {
  return String(s).replace(/'/g, "''");
}

function listProgramBgFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const re = /^background(?:-(\d+))?\.(png|jpe?g|webp)$/i;
  const order = (name) => {
    const m = re.exec(name);
    return m && m[1] ? parseInt(m[1], 10) : 1;
  };
  return fs
    .readdirSync(dir)
    .filter((f) => re.test(f))
    .sort((a, b) => order(a) - order(b));
}

function listPrograms() {
  if (!fs.existsSync(PROGRAMS_DIR)) return [];
  const entries = fs.readdirSync(PROGRAMS_DIR, { withFileTypes: true });
  const list = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith("_") || e.name.startsWith(".")) continue;
    const dir = path.join(PROGRAMS_DIR, e.name);
    const pj = path.join(dir, "program.json");
    if (!fs.existsSync(pj)) continue;
    try {
      const prog = JSON.parse(fs.readFileSync(pj, "utf8"));
      const bgFiles = listProgramBgFiles(dir);
      const outDir = path.join(dir, "output");
      const hasPptx = fs.existsSync(path.join(outDir, `${e.name}.pptx`));
      const hasZip = fs.existsSync(path.join(outDir, `${e.name}.zip`));
      list.push({
        id: e.name,
        isReference: e.name === REFERENCE_PROGRAM,
        type: prog.type || "tho-phuong",
        date: prog.date || "",
        title: prog.title || "",
        theme: prog.theme || "",
        speaker: prog.speaker || "",
        host: prog.host || "",
        design: prog.design || "co-dien",
        itemCount: (prog.items || []).length,
        bgFiles,
        hasPptx,
        hasZip,
      });
    } catch {
      // skip malformed program
    }
  }
  return list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

function getProgramDetail(id) {
  const dir = progPath(id);
  if (!dir || !fs.existsSync(path.join(dir, "program.json"))) return null;
  const program = JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8"));
  const mdPath = path.join(dir, "noi-dung.md");
  const noiDungMd = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, "utf8") : "";
  const outDirName = id === REFERENCE_PROGRAM && fs.existsSync(path.join(dir, "output-web")) ? "output-web" : "output";
  const outDir = path.join(dir, outDirName);
  const thieuPath = path.join(outDir, "thieu.txt");
  const missingReport = fs.existsSync(thieuPath) ? fs.readFileSync(thieuPath, "utf8") : "";
  const bgFiles = listProgramBgFiles(dir);
  const previewDir = path.join(dir, "output/_preview");
  const previewImages = fs.existsSync(previewDir)
    ? fs
        .readdirSync(previewDir)
        .filter((f) => /\.png$/i.test(f))
        .sort()
    : [];
  const pptxFile = fs.existsSync(path.join(outDir, `${id}.pptx`)) ? `${outDirName}/${id}.pptx` : null;
  const zipFile = fs.existsSync(path.join(outDir, `${id}.zip`)) ? `${outDirName}/${id}.zip` : null;
  const runLogPath = path.join(dir, "run.log");
  const runLog = fs.existsSync(runLogPath) ? fs.readFileSync(runLogPath, "utf8") : "";
  return {
    id,
    isReference: id === REFERENCE_PROGRAM,
    program,
    noiDungMd,
    bgFiles,
    missingReport,
    pptxFile,
    zipFile,
    previewImages,
    runLog,
  };
}


function makeUniqueProgramId(date, type) {
  const base = `${date || new Date().toISOString().slice(0, 10)}_${type || "tho-phuong"}`.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!fs.existsSync(path.join(PROGRAMS_DIR, base))) return base;
  let i = 2;
  while (fs.existsSync(path.join(PROGRAMS_DIR, `${base}-${i}`))) i++;
  return `${base}-${i}`;
}

// Chỉ mục bài hát tiếng Việt (tựa + lời đã chuẩn hóa), nạp lại khi file CSDL đổi.
let songIndexCache = null;
function songIndex() {
  const mtime = fs.statSync(DB_PATH).mtimeMs;
  if (songIndexCache && songIndexCache.mtime === mtime) return songIndexCache.rows;
  const cats = Object.fromEntries(
    queryDb("SELECT ID, Ten FROM TC_TheLoai WHERE ID_TC_NgonNgu=1").map((r) => [r.ID, r.Ten])
  );
  const rows = queryDb("SELECT ID, So, Ten, ID_TC_TheLoai AS cat, Loi FROM TC_ThanhCa WHERE ID_TC_NgonNgu=1").map((r) => ({
    ID: r.ID,
    So: r.So,
    Ten: String(r.Ten || "").replace(/\s+/g, " ").trim(),
    cat: r.cat,
    catName: cats[r.cat] || `Thể loại ${r.cat}`,
    n: dbNorm(r.Ten),
    loi: dbNorm(r.Loi),
  }));
  songIndexCache = { mtime, rows };
  return rows;
}

function searchDb(type, q) {
  if (!fs.existsSync(DB_PATH)) return { error: "Thiếu file CSDL data/tccd.db", results: [] };
  const query = String(q || "").trim();
  if (type === "song") {
    const hits = rankSongs(songIndex(), query, 30);
    if (!hits.length) return { results: [] };
    const loi = Object.fromEntries(
      queryDb(`SELECT ID, Loi FROM TC_ThanhCa WHERE ID IN (${hits.map((h) => Number(h.ID)).join(",")})`).map((r) => [r.ID, r.Loi])
    );
    return {
      results: hits.map((h) => ({
        ID: h.ID,
        So: h.So,
        Ten: h.Ten,
        cat: h.cat,
        TheLoai: h.catName,
        match: h.match,
        Lines: dbClean.songLines(loi[h.ID] || ""),
      })),
    };
  }
  if (type === "doidap") {
    const num = /^\d+$/.test(query) ? parseInt(query, 10) : null;
    const key = dbNorm(query);
    const rows = songIndex()
      .filter((s) => s.cat === CAT_DOI_DAP && (num !== null ? s.So === num : !key || s.n.includes(key)))
      .sort((x, y) => x.So - y.So)
      .slice(0, 30)
      .map((s) => ({ ID: s.ID, So: s.So, Ten: s.Ten }));
    return { results: rows };
  }
  if (type === "bible-books") {
    // gợi ý tên sách khi gõ "Đọc Kinh Thánh: …" (tên theo Bản Truyền Thống 1925, kèm số đoạn)
    const rows = queryDb(
      "SELECT s.TenSach, s.SoThuTu AS so, MAX(CAST(c.Doan AS INTEGER)) AS chapters FROM KT_Sach s JOIN KT_Cau c ON c.ID_KT_Sach=s.ID WHERE s.ID_KT_BanDich=1 GROUP BY s.ID ORDER BY s.SoThuTu"
    );
    return { results: rows };
  }
  if (type === "bible-chapter") {
    // gợi ý số câu khi gõ "Giăng 3:" — q = "<Tên sách>|<đoạn>", lời Bản Truyền Thống 1925 đã làm sạch (chỉ để xem trước)
    const [book, chap] = query.split("|");
    const ch = parseInt(chap, 10);
    if (!book || !(ch > 0)) return { results: [] };
    const rows = queryDb(
      `SELECT c.SoCau AS n, c.NoiDung AS text FROM KT_Cau c JOIN KT_Sach s ON s.ID=c.ID_KT_Sach WHERE s.ID_KT_BanDich=1 AND s.TenSach='${book.replace(/'/g, "''")}' AND CAST(c.Doan AS INTEGER)=${ch} ORDER BY CAST(c.SoCau AS INTEGER)`
    );
    return { results: rows.map((r) => ({ n: parseInt(r.n, 10), text: dbClean.stripMarkup(r.text) })).filter((r) => r.n > 0) };
  }
  if (type === "bible-versions") {
    const rows = queryDb("SELECT ID, Ma, Ten FROM KT_BanDich ORDER BY ID ASC");
    return { results: rows };
  }
  return { results: [] };
}

function decodeBase64Data(raw) {
  const s = String(raw || "").trim();
  const m = /^data:[^;]+;base64,(.+)$/i.exec(s);
  return Buffer.from(m ? m[1] : s, "base64");
}

function handleLogRequest(channelId, req, res, urlObj) {
  const wantStream =
    urlObj.searchParams.get("stream") === "1" ||
    String(req.headers.accept || "").includes("text/event-stream");
  if (wantStream) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    const unsub = logStore.subscribe(channelId, res);
    req.on("close", unsub);
    return;
  }
  return sendJson(res, 200, {
    entries: logStore.getEntries(channelId),
    text: logStore.getText(channelId),
  });
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (pathname === "/api/health" && req.method === "GET") {
    const cfg = yaml.load(fs.readFileSync(path.join(ROOT, "config/hoi-thanh.yaml"), "utf8"));
    const standardItems = yaml.load(fs.readFileSync(path.join(ROOT, "library/muc-chuan.yaml"), "utf8"));
    const ai = await getAiStatus();
    return sendJson(res, 200, {
      mode: "local",
      requiresAccessCode: Boolean(ACCESS_CODE),
      limits: {
        maxPdfMb: Math.round(MAX_PDF_BYTES / (1024 * 1024)),
        maxPdfPages: MAX_PDF_PAGES,
      },
      checks: {
        db: fs.existsSync(DB_PATH),
        ffmpeg: hasBinary("ffmpeg"),
        keynote: hasKeynote(),
        claude: hasBinary("claude"),
        sqlite3: hasBinary("sqlite3"),
        ai: ai.ready,
        ollama: ai.provider === "local" && ai.ready,
      },
      ollama: ai,
      ai,
      config: cfg,
      standardItems,
    });
  }

  if (pathname === "/api/auth/verify" && req.method === "POST") {
    if (!ACCESS_CODE) return sendJson(res, 200, { ok: true });
    const body = await readJsonBody(req);
    const ok = String(body.code || "").trim() === ACCESS_CODE;
    return sendJson(res, ok ? 200 : 401, { ok, error: ok ? undefined : "Mã truy cập nhóm không đúng." });
  }

  if (!isAuthorized(req, urlObj)) {
    return sendJson(res, 401, { error: "Cần nhập mã truy cập nhóm để sử dụng tính năng này." });
  }

  // ---- Stage 1 -> Stage 2: Program intake job (Text / PDF / Image -> AI -> program.json -> CSDL) ----
  if (pathname === "/api/program-jobs" && req.method === "POST") {
    const body = await readJsonBody(req);
    const inputType = ["text", "pdf", "image"].includes(body.inputType) ? body.inputType : "text";
    const design = DESIGNS.includes(body.design) ? body.design : CREATIVE;
    const fileName = String(body.fileName || "");
    const rawText = String(body.text || "").trim();
    const rawB64 = String(body.base64 || "").trim();

    if (inputType === "text" && !rawText) {
      return sendJson(res, 400, { error: "Vui lòng dán nội dung Chương trình." });
    }
    if ((inputType === "pdf" || inputType === "image") && !rawB64) {
      return sendJson(res, 400, { error: "Chưa nhận được tệp tải lên." });
    }

    const standardItems = yaml.load(fs.readFileSync(path.join(ROOT, "library/muc-chuan.yaml"), "utf8"));

    const job = aiQueue.enqueue({ inputType, design, fileName }, async (update, jobId) => {
      const programId = `_web-${jobId}`;
      const progDir = path.join(PROGRAMS_DIR, programId);
      fs.mkdirSync(progDir, { recursive: true });
      const logger = logStore.forJob(jobId, path.join(progDir, "run.log"));
      const ai = await getAiStatus();
      const drawing = getImageConfig().configured;
      // AI vẽ thì chọn kiểu trước (ảnh vẽ theo kiểu); lấy ảnh thư viện thì chọn kiểu sau, theo ảnh
      const opening = [{ id: "style", ai: ai.ready }, { id: "image", ai: drawing }];
      const steps = trackSteps(update, [
        ...(inputType === "text" ? [] : [{ id: "read" }]),
        { id: "analyze", ai: ai.ready },
        { id: "lookup" },
        ...(design === CREATIVE ? (drawing ? opening : opening.reverse()) : []),
      ]);
      logger.info(`Bắt đầu phiên ${programId} (đầu vào: ${inputType}, style: ${design})`);

      try {
        let extractedText = rawText;
        let imageBase64 = null;

        if (inputType === "pdf") {
          await steps.start("read", { status: "extracting", stage: "extracting", message: "Đang đọc và trích xuất chữ từ file PDF..." });
          logger.info(`Trích xuất PDF: ${fileName || "chuong-trinh.pdf"}`);
          const pdfBuffer = decodeBase64Data(rawB64);
          const extracted = await extractPdfPages(pdfBuffer);
          extractedText = extracted.pages.map((p) => p.text).join("\n\n");
          steps.done("read", `${extracted.numPages} trang PDF`);
          logger.info(`Đã đọc ${extracted.numPages} trang PDF (${extracted.totalChars} ký tự).`);
        } else if (inputType === "image") {
          const aiStatus = ai;
          const imgBuffer = decodeBase64Data(rawB64);
          const normImg = await normalizeImageToPng(imgBuffer, fileName || "photo.png");
          logger.info(`Đã chuẩn hóa ảnh (${fileName || "ảnh chụp"}) -> PNG (${Math.round(normImg.pngBuffer.length / 1024)} KB)`);

          if (aiStatus.profile?.supportsVision && aiStatus.ready) {
            await steps.start("read", { note: "AI đọc thẳng từ ảnh", status: "extracting", stage: "extracting", message: `Chuẩn bị gửi ảnh thẳng cho ${aiStatus.model}...` });
            imageBase64 = normImg.base64;
          } else {
            await steps.start("read", { note: "Nhận diện chữ trên ảnh", status: "extracting", stage: "extracting", message: "Đang nhận diện chữ trên ảnh bằng Apple Vision OCR..." });
            logger.info("Model hiện tại không có Vision — chạy Apple Vision OCR...");
            extractedText = await extractTextWithAppleVision(normImg.pngBuffer, "page.png");
            logger.info(`Apple Vision OCR đọc được ${extractedText.length} ký tự.`);
            if (rawText) extractedText = `${rawText}\n\n${extractedText}`;
          }
        }

        await steps.start("analyze", { status: "analyzing", stage: "analyzing", message: "Đang phân tích & lên khung Chương trình chuẩn..." });
        const program = await parseProgramWithAi({
          text: extractedText,
          imageBase64,
          style: design,
          standardItems,
          doiDapTitle,
          logger,
        });
        fs.writeFileSync(path.join(progDir, "program.json"), JSON.stringify(program, null, 2) + "\n", "utf8");
        logger.info(`Đã xuất program.json (${program.items.length} mục, chủ đề: "${program.theme || "(trống)"}").`);

        steps.done("analyze", `${program.items.length} mục${program.theme ? ` · Chủ đề: ${program.theme}` : ""}`);
        await steps.start("lookup", { status: "lookup", stage: "lookup", message: "Đang tra CSDL bài hát & Kinh Thánh..." });
        runNodeScript("make-noi-dung.js", [progDir], logger);

        let lookupRes = null;
        let importRes = null;
        if (fs.existsSync(DB_PATH)) {
          lookupRes = runNodeScript("lookup-db.js", [progDir], logger);
          if (lookupRes.code === 0 || lookupRes.code === 3) {
            importRes = importNoiDung(progDir, logger);
          }
        } else {
          logger.warn("Chưa có data/tccd.db — bỏ qua tự tra CSDL, bạn có thể dán lời thủ công.");
          importRes = importNoiDung(progDir, logger);
        }

        steps.done("lookup", contentNote(JSON.parse(fs.readFileSync(path.join(progDir, "program.json"), "utf8"))));

        // kiểu slide mở đầu + ảnh nền tự chọn; lỗi ở đây không chặn việc soạn chương trình
        try {
          const auto = await autoOpening(progDir, {
            recentScenes: recentPromptScenes(progDir),
            onStep: (id, patch) => steps.start(id, patch),
            logger,
          });
          if (auto) {
            steps.done("style", auto.style.reason);
            steps.done("image", { ai: "AI đã vẽ ảnh theo chủ đề", library: "Dùng tạm ảnh thư viện, bạn có thể tự thêm ảnh ở bước sau", own: "Dùng ảnh có sẵn" }[auto.source] || "Chưa có ảnh, bạn có thể tự thêm ở bước sau");
          }
          if (auto?.sceneEn) recordPromptScene(progDir, auto.sceneEn);
        } catch (err) {
          logger.warn(`Chưa tự chọn được slide mở đầu: ${err.message}`);
        }

        const detail = getProgramDetail(programId);
        logger.info("Hoàn tất Chặng 1: sẵn sàng xác nhận khung Chương trình.");
        return {
          programId,
          detail,
          lookupReport: lookupRes?.output || "",
          importReport: importRes?.output || "",
        };
      } catch (err) {
        logger.error(err.message || "Lỗi xử lý Chương trình.");
        throw err;
      }
    });

    return sendJson(res, 202, { job });
  }

  const progJobEventsMatch = /^\/api\/program-jobs\/([a-f0-9]+)\/events$/.exec(pathname);
  if (progJobEventsMatch && req.method === "GET") {
    const jobId = progJobEventsMatch[1];
    if (!aiQueue.get(jobId)) return sendJson(res, 404, { error: "Không tìm thấy phiên xử lý." });
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    const unsubscribe = aiQueue.subscribe(jobId, res);
    req.on("close", unsubscribe);
    return;
  }

  const progJobLogsMatch = /^\/api\/program-jobs\/([a-f0-9]+)\/logs$/.exec(pathname);
  if (progJobLogsMatch && req.method === "GET") {
    const jobId = progJobLogsMatch[1];
    const progDir = path.join(PROGRAMS_DIR, `_web-${jobId}`);
    if (fs.existsSync(path.join(progDir, "run.log"))) {
      logStore.attachFile(jobId, path.join(progDir, "run.log"));
    }
    return handleLogRequest(jobId, req, res, urlObj);
  }

  const progJobMatch = /^\/api\/program-jobs\/([a-f0-9]+)$/.exec(pathname);
  if (progJobMatch && req.method === "GET") {
    const job = aiQueue.get(progJobMatch[1]);
    return job ? sendJson(res, 200, { job }) : sendJson(res, 404, { error: "Không tìm thấy phiên xử lý." });
  }

  // ---- Background Library & Prompt APIs ----
  if (pathname === "/api/backgrounds/library" && req.method === "GET") {
    return sendJson(res, 200, { items: listLibraryImages() });
  }

  if (pathname.startsWith("/api/backgrounds/file/") && req.method === "GET") {
    const relKey = decodeURIComponent(pathname.slice("/api/backgrounds/file/".length));
    const filePath = resolveLibraryFile(relKey);
    if (!filePath) return sendJson(res, 404, { error: "Không tìm thấy ảnh trong thư viện." });
    return sendFile(res, filePath);
  }

  if (pathname === "/api/backgrounds/recommend" && req.method === "POST") {
    const body = await readJsonBody(req);
    const theme = String(body.theme || "");
    const slotIndex = Number(body.slotIndex || 0);
    const limit = Math.min(12, Math.max(1, Number(body.limit || 6)));
    const channelId = body.programId ? logChannelForProgram(String(body.programId)) : "library";
    const logger = logStore.forJob(channelId);
    // ai:false → chỉ xếp theo từ khoá chủ đề (tức thì, không gọi AI); dùng cho modal Thư viện
    if (body.ai === false) {
      const all = await uniqueImages(listLibraryImages()); // thư mục thư viện liệt kê trước ảnh chương trình cũ
      return sendJson(res, 200, { items: fallbackRecommend(all, theme, Math.min(500, Number(body.limit) || 200)) });
    }
    const items = await recommendLibraryImages({
      theme,
      slotIndex,
      limit,
      rankFn: (all, opts) => recommendLibraryWithAi(all, opts, logger),
      logger,
    });
    return sendJson(res, 200, { items });
  }

  if (pathname === "/api/backgrounds/save" && req.method === "POST") {
    const body = await readJsonBody(req);
    let buffer = null;
    let filename = String(body.fileName || "background.png");

    if (body.dataUrl) {
      const rawBuf = decodeBase64Data(body.dataUrl);
      const norm = await normalizeImageToPng(rawBuf, filename);
      buffer = norm.pngBuffer;
    } else if (body.programId && body.slot) {
      const dir = progPath(String(body.programId));
      const cleanSlot = path.basename(String(body.slot));
      const full = dir ? path.join(dir, cleanSlot) : null;
      if (!full || !fs.existsSync(full)) {
        return sendJson(res, 404, { error: "Không tìm thấy ảnh ở ô này để lưu vào Thư viện." });
      }
      // ảnh chính đã đánh dấu "có chữ sẵn" → không lưu làm nền chung
      let markedText = Boolean(body.openingHasText); // trạng thái ô tick trên giao diện (có thể chưa lưu)
      try {
        markedText ||= Boolean(JSON.parse(fs.readFileSync(path.join(dir, "program.json"), "utf8")).openingHasText);
      } catch {
        /* không đọc được program.json: vẫn kiểm bằng OCR bên dưới */
      }
      if (markedText && /^background\./i.test(cleanSlot)) {
        return sendJson(res, 422, { code: "has-text", error: "Ảnh nền chủ đề đang đánh dấu có chữ sẵn — không lưu vào Thư viện." });
      }
      buffer = fs.readFileSync(full);
      filename = cleanSlot;
    } else {
      return sendJson(res, 400, { error: "Thiếu dữ liệu ảnh để lưu vào Thư viện." });
    }

    const channelId = body.programId ? logChannelForProgram(String(body.programId)) : "library";
    const logger = logStore.forJob(channelId);
    let saved;
    try {
      saved = await saveUploadedToLibrary({
        buffer,
        filename,
        theme: String(body.theme || ""),
        category: body.category ? String(body.category) : undefined,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        mood: body.mood ? String(body.mood) : undefined,
        side: body.side ? String(body.side) : undefined,
        palette: body.palette,
        ocrFn: (b) => extractTextWithAppleVision(b, "bg.png"),
        logger,
      });
    } catch (err) {
      if (err.code === "has-text" || err.code === "duplicate") {
        logger.warn(err.message);
        return sendJson(res, 422, { code: err.code, error: err.message, relKey: err.relKey });
      }
      throw err;
    }
    return sendJson(res, 201, { item: saved, items: listLibraryImages() });
  }

  // Dịp lễ cho ảnh nền (library/mua-le.yaml): danh sách + dịp tự nhận diện của chương trình
  if (pathname === "/api/seasons" && req.method === "POST") {
    const body = await readJsonBody(req);
    const cfg = loadSeasonConfig();
    const detected = detectSeason(body.program || {}, cfg);
    return sendJson(res, 200, {
      seasons: cfg.seasons.map((x) => ({ id: x.id, name: x.name, palette: x.palette || null })),
      detected,
    });
  }

  if (pathname === "/api/backgrounds/prompt" && req.method === "POST") {
    const body = await readJsonBody(req);
    const slotIndex = Number(body.slotIndex || 0);
    const openingHasText = Boolean(body.openingHasText);
    const program = body.program || {};
    let refImageBase64 = null;

    if (slotIndex >= 1 && body.programId) {
      const dir = progPath(String(body.programId));
      const mainBg = dir ? ["background.png", "background.jpg", "background.jpeg", "background.webp"].map((f) => path.join(dir, f)).find((f) => fs.existsSync(f)) : null;
      if (mainBg) {
        refImageBase64 = fs.readFileSync(mainBg).toString("base64");
      }
    }

    const channelId = body.programId ? logChannelForProgram(String(body.programId)) : "prompt";
    const logger = logStore.forJob(channelId);
    const progDir = body.programId ? progPath(String(body.programId)) : null;
    const result = await generateBackgroundPrompt({
      program,
      slotIndex,
      openingHasText,
      refImageBase64,
      variant: Number(body.variant) || 0,
      recentScenes: recentPromptScenes(progDir),
      logger,
    });
    if (progDir && slotIndex === 0 && String(body.programId) !== REFERENCE_PROGRAM) recordPromptScene(progDir, result.sceneEn);
    return sendJson(res, 200, result);
  }

  // ---- PDF -> Ollama -> PPTX sequential queue (kept for compatibility) ----
  if (pathname === "/api/pdf-jobs" && req.method === "POST") {
    const contentType = String(req.headers["content-type"] || "");
    let pdfBuffer = null;
    let fileName = "tai-lieu.pdf";
    let design = "hien-dai";
    let detailLevel = "concise";

    if (contentType.includes("application/pdf") || contentType.includes("application/octet-stream")) {
      pdfBuffer = await readRawBuffer(req);
      fileName = decodeURIComponent(String(req.headers["x-file-name"] || "tai-lieu.pdf"));
      design = String(req.headers["x-design"] || "hien-dai");
      detailLevel = String(req.headers["x-detail-level"] || "concise");
    } else {
      const body = await readJsonBody(req);
      fileName = String(body.fileName || "tai-lieu.pdf");
      design = String(body.design || "hien-dai");
      detailLevel = String(body.detailLevel || "concise");
      const rawB64 = String(body.base64 || "").replace(/^data:application\/pdf;base64,/i, "");
      pdfBuffer = Buffer.from(rawB64, "base64");
    }

    if (!pdfBuffer || pdfBuffer.length === 0) {
      return sendJson(res, 400, { error: "Chưa nhận được file PDF." });
    }
    if (pdfBuffer.length > MAX_PDF_BYTES) {
      return sendJson(res, 400, {
        error: `File PDF vượt quá giới hạn ${Math.round(MAX_PDF_BYTES / (1024 * 1024))} MB.`,
      });
    }

    const baseTitle = fileName.replace(/\.pdf$/i, "").trim() || "Tài liệu PDF";
    const job = aiQueue.enqueue({ fileName, design, detailLevel }, async (update, jobId) => {
      update({
        status: "extracting",
        stage: "extracting",
        message: "Đang đọc và trích xuất văn bản từ PDF...",
      });
      const extracted = await extractPdfPages(pdfBuffer);

      const deck = await summarizePdfToDeck(
        extracted.pages,
        { fileTitle: baseTitle, detailLevel },
        (prog) => update({ status: "summarizing", ...prog })
      );

      update({
        status: "rendering",
        stage: "rendering",
        message: "Đang dàn trang và dựng file PowerPoint (.pptx)...",
      });

      const outDir = path.join(TMP_JOBS_DIR, jobId);
      const rendered = await renderPdfDeckToPptx(deck, outDir, {
        design,
        fileBase: baseTitle,
      });

      return {
        fileName,
        design,
        numPages: extracted.numPages,
        totalChars: extracted.totalChars,
        deck,
        slideCount: rendered.slideCount,
        pptxName: path.basename(rendered.pptxPath),
        zipName: path.basename(rendered.zipPath),
        pptxPath: rendered.pptxPath,
        zipPath: rendered.zipPath,
        layoutWarnings: rendered.check.warnings.length,
        layoutErrors: rendered.check.errors.length,
      };
    });

    return sendJson(res, 202, { job });
  }

  const jobEventsMatch = /^\/api\/pdf-jobs\/([a-f0-9]+)\/events$/.exec(pathname);
  if (jobEventsMatch && req.method === "GET") {
    const jobId = jobEventsMatch[1];
    if (!aiQueue.get(jobId)) return sendJson(res, 404, { error: "Không tìm thấy phiên xử lý." });
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Access-Control-Allow-Origin": "*",
    });
    const unsubscribe = aiQueue.subscribe(jobId, res);
    req.on("close", unsubscribe);
    return;
  }

  const jobMatch = /^\/api\/pdf-jobs\/([a-f0-9]+)$/.exec(pathname);
  if (jobMatch && req.method === "GET") {
    const job = aiQueue.get(jobMatch[1]);
    return job ? sendJson(res, 200, { job }) : sendJson(res, 404, { error: "Không tìm thấy phiên xử lý." });
  }

  const jobRerenderMatch = /^\/api\/pdf-jobs\/([a-f0-9]+)\/rerender$/.exec(pathname);
  if (jobRerenderMatch && req.method === "POST") {
    const rawJob = aiQueue.getRaw(jobRerenderMatch[1]);
    if (!rawJob || !rawJob.result) return sendJson(res, 404, { error: "Không tìm thấy kết quả slide để dựng lại." });
    const body = await readJsonBody(req);
    const normalized = normalizeSlideDeck(body.deck || rawJob.result.deck, rawJob.result.deck.title);
    const design = body.design || rawJob.result.design || "hien-dai";
    const outDir = path.join(TMP_JOBS_DIR, rawJob.id);
    const rendered = await renderPdfDeckToPptx(normalized, outDir, {
      design,
      fileBase: rawJob.result.fileName.replace(/\.pdf$/i, ""),
    });
    rawJob.result = {
      ...rawJob.result,
      design,
      deck: normalized,
      slideCount: rendered.slideCount,
      pptxName: path.basename(rendered.pptxPath),
      zipName: path.basename(rendered.zipPath),
      pptxPath: rendered.pptxPath,
      zipPath: rendered.zipPath,
      layoutWarnings: rendered.check.warnings.length,
      layoutErrors: rendered.check.errors.length,
    };
    rawJob.updatedAt = Date.now();
    return sendJson(res, 200, { job: aiQueue.publicView(rawJob) });
  }

  const jobDownloadMatch = /^\/api\/pdf-jobs\/([a-f0-9]+)\/download$/.exec(pathname);
  if (jobDownloadMatch && req.method === "GET") {
    const rawJob = aiQueue.getRaw(jobDownloadMatch[1]);
    if (!rawJob || !rawJob.result) return sendJson(res, 404, { error: "Chưa có file để tải xuống." });
    const type = urlObj.searchParams.get("type") === "zip" ? "zip" : "pptx";
    const targetPath = type === "zip" ? rawJob.result.zipPath : rawJob.result.pptxPath;
    const dlName = type === "zip" ? rawJob.result.zipName : rawJob.result.pptxName;
    return sendFile(res, targetPath, dlName);
  }

  if (pathname === "/api/db/search" && req.method === "GET") {
    const type = urlObj.searchParams.get("type") || "song";
    const q = urlObj.searchParams.get("q") || "";
    return sendJson(res, 200, searchDb(type, q));
  }

  if (pathname === "/api/programs" && req.method === "GET") {
    return sendJson(res, 200, { programs: listPrograms() });
  }

  if (pathname === "/api/programs" && req.method === "POST") {
    const body = await readJsonBody(req);
    const prog = body.program || body;
    const id = makeUniqueProgramId(prog.date, prog.type);
    const dir = path.join(PROGRAMS_DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "program.json"), JSON.stringify(prog, null, 2) + "\n", "utf8");
    return sendJson(res, 201, getProgramDetail(id));
  }

  const progMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)$/.exec(pathname);
  if (progMatch && req.method === "GET") {
    const detail = getProgramDetail(progMatch[1]);
    return detail ? sendJson(res, 200, detail) : sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
  }

  if (progMatch && req.method === "PUT") {
    const id = progMatch[1];
    if (id === REFERENCE_PROGRAM) {
      return sendJson(res, 403, {
        error: "Chương trình 29/11 là bản mẫu nghiệm thu. Hãy bấm 'Nhân bản' để tạo bản mới trước khi sửa.",
      });
    }
    const dir = progPath(id);
    if (!dir || !fs.existsSync(dir)) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const body = await readJsonBody(req);
    const prog = body.program || body;
    fillKeyVerseText(prog); // câu gốc lấy chữ từ các câu của phần đọc
    fs.writeFileSync(path.join(dir, "program.json"), JSON.stringify(prog, null, 2) + "\n", "utf8");
    return sendJson(res, 200, getProgramDetail(id));
  }

  const progLogsMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/logs$/.exec(pathname);
  if (progLogsMatch && req.method === "GET") {
    const id = progLogsMatch[1];
    const dir = progPath(id);
    if (!dir || !fs.existsSync(dir)) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const chId = logChannelForProgram(id);
    const logPath = path.join(dir, "run.log");
    if (fs.existsSync(logPath)) logStore.attachFile(chId, logPath);
    return handleLogRequest(chId, req, res, urlObj);
  }

  const dupMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/duplicate$/.exec(pathname);
  if (dupMatch && req.method === "POST") {
    const srcDir = progPath(dupMatch[1]);
    if (!srcDir || !fs.existsSync(path.join(srcDir, "program.json"))) {
      return sendJson(res, 404, { error: "Không tìm thấy Chương trình gốc." });
    }
    const body = await readJsonBody(req);
    const srcProg = JSON.parse(fs.readFileSync(path.join(srcDir, "program.json"), "utf8"));
    const newDate = body.date || new Date().toISOString().slice(0, 10);
    const newProg = {
      ...srcProg,
      date: newDate,
      title: body.title || srcProg.title,
      theme: body.theme || srcProg.theme,
      speaker: body.speaker || srcProg.speaker,
      host: body.host || srcProg.host,
    };
    const newId = makeUniqueProgramId(newDate, newProg.type);
    const destDir = path.join(PROGRAMS_DIR, newId);
    fs.mkdirSync(destDir, { recursive: true });
    fs.writeFileSync(path.join(destDir, "program.json"), JSON.stringify(newProg, null, 2) + "\n", "utf8");
    if (body.copyBackgrounds) {
      for (const f of listProgramBgFiles(srcDir)) {
        fs.copyFileSync(path.join(srcDir, f), path.join(destDir, f));
      }
    }
    return sendJson(res, 201, getProgramDetail(newId));
  }

  const noiDungMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/noi-dung$/.exec(pathname);
  if (noiDungMatch && req.method === "PUT") {
    const id = noiDungMatch[1];
    if (id === REFERENCE_PROGRAM) {
      return sendJson(res, 403, { error: "Bản mẫu 29/11 được bảo vệ. Hãy Nhân bản trước khi sửa." });
    }
    const dir = progPath(id);
    if (!dir) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const { content, autoImport } = await readJsonBody(req);
    fs.writeFileSync(path.join(dir, "noi-dung.md"), String(content || ""), "utf8");
    let importResult = null;
    if (autoImport) {
      importResult = importNoiDung(dir);
    }
    return sendJson(res, 200, { detail: getProgramDetail(id), importResult });
  }

  const lookupMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/lookup-db$/.exec(pathname);
  if (lookupMatch && req.method === "POST") {
    const id = lookupMatch[1];
    if (id === REFERENCE_PROGRAM) {
      return sendJson(res, 403, { error: "Bản mẫu 29/11 được bảo vệ. Hãy Nhân bản trước khi tra CSDL." });
    }
    const dir = progPath(id);
    if (!dir || !fs.existsSync(dir)) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const body = await readJsonBody(req);
    const logger = logStore.forJob(logChannelForProgram(id), path.join(dir, "run.log"));
    runNodeScript("make-noi-dung.js", [dir], logger);
    appendMissingNoiDungHeadings(dir, logger);
    const args = [dir];
    if (body.only) args.push("--only", String(body.only));
    if (body.so) args.push("--so", String(body.so));
    if (body.ban) args.push("--ban", String(body.ban));
    if (body.override) args.push("--ghide");
    const lookupRes = runNodeScript("lookup-db.js", args, logger);
    let importRes = null;
    if (body.autoImport && (lookupRes.code === 0 || lookupRes.code === 3)) {
      importRes = importNoiDung(dir, logger);
    }
    return sendJson(res, lookupRes.code === 3 ? 400 : 200, {
      ok: lookupRes.code === 0,
      report: lookupRes.output,
      importReport: importRes ? importRes.output : null,
      detail: getProgramDetail(id),
    });
  }

  const importMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/import-noi-dung$/.exec(pathname);
  if (importMatch && req.method === "POST") {
    const id = importMatch[1];
    if (id === REFERENCE_PROGRAM) {
      return sendJson(res, 403, { error: "Bản mẫu 29/11 được bảo vệ." });
    }
    const dir = progPath(id);
    if (!dir) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const r = importNoiDung(dir);
    return sendJson(res, r.code === 0 ? 200 : 400, {
      ok: r.code === 0,
      report: r.output,
      detail: getProgramDetail(id),
    });
  }

  const bgMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/backgrounds$/.exec(pathname);
  if (bgMatch && req.method === "POST") {
    const id = bgMatch[1];
    if (id === REFERENCE_PROGRAM) {
      return sendJson(res, 403, { error: "Bản mẫu 29/11 được bảo vệ." });
    }
    const dir = progPath(id);
    if (!dir) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const { slot, dataUrl, fileName, libraryRelKey } = await readJsonBody(req);
    const slotMatch = /^background(?:-(\d+))?\.png$/.exec(String(slot || ""));
    if (!slotMatch || (slotMatch[1] && parseInt(slotMatch[1], 10) < 2)) {
      return sendJson(res, 400, { error: "Tên file Ảnh chủ đề không hợp lệ (cần background.png hoặc background-N.png)." });
    }
    const logger = logStore.forJob(logChannelForProgram(id), path.join(dir, "run.log"));

    if (libraryRelKey) {
      const srcPath = resolveLibraryFile(String(libraryRelKey));
      if (!srcPath) return sendJson(res, 404, { error: "Không tìm thấy ảnh trong thư viện." });
      const { pngBuffer } = await normalizeImageToPng(fs.readFileSync(srcPath), srcPath);
      fs.writeFileSync(path.join(dir, slot), pngBuffer);
      logger.info(`Áp dụng ảnh thư viện ${libraryRelKey} vào ${slot}`);
      return sendJson(res, 200, getProgramDetail(id));
    }

    if (!dataUrl) {
      return sendJson(res, 400, { error: "Thiếu dữ liệu ảnh tải lên." });
    }
    const rawBuf = decodeBase64Data(dataUrl);
    const { pngBuffer } = await normalizeImageToPng(rawBuf, fileName || slot);
    fs.writeFileSync(path.join(dir, slot), pngBuffer);
    logger.info(`Đã tải ảnh nền lên ${slot} (${Math.round(pngBuffer.length / 1024)} KB)`);
    return sendJson(res, 200, getProgramDetail(id));
  }

  if (bgMatch && req.method === "DELETE") {
    const id = bgMatch[1];
    if (id === REFERENCE_PROGRAM) {
      return sendJson(res, 403, { error: "Bản mẫu 29/11 được bảo vệ." });
    }
    const dir = progPath(id);
    if (!dir) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const slot = String(urlObj.searchParams.get("slot") || "");
    if (!/^background(?:-(\d+))?\.png$/.test(slot)) {
      return sendJson(res, 400, { error: "Tên ô ảnh không hợp lệ." });
    }
    const target = path.join(dir, slot);
    if (fs.existsSync(target)) fs.unlinkSync(target);
    return sendJson(res, 200, getProgramDetail(id));
  }

  const buildMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/(build|rebuild)$/.exec(pathname);
  if (buildMatch && req.method === "POST") {
    const id = buildMatch[1];
    const dir = progPath(id);
    if (!dir || !fs.existsSync(dir)) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    const body = await readJsonBody(req);
    const logger = logStore.forJob(logChannelForProgram(id), path.join(dir, "run.log"));

    if (body.program && id !== REFERENCE_PROGRAM) {
      fs.writeFileSync(path.join(dir, "program.json"), JSON.stringify(body.program, null, 2) + "\n", "utf8");
      logger.info("Đã lưu program.json trước khi dựng slide.");
    }

    const args = [dir];
    const design = body.design || body.program?.design;
    if (design) args.push(`--design=${design}`);
    if (id === REFERENCE_PROGRAM) {
      args.push(`--out=${path.join(dir, "output-web")}`);
    }
    const r = await buildQueued(id, args, logger);
    return sendJson(res, r.code === 0 ? 200 : 400, {
      ok: r.code === 0,
      logs: r.output,
      detail: getProgramDetail(id),
    });
  }

  const previewMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/preview$/.exec(pathname);
  if (previewMatch && req.method === "POST") {
    const id = previewMatch[1];
    const dir = progPath(id);
    if (!dir) return sendJson(res, 404, { error: "Không tìm thấy Chương trình." });
    if (!hasKeynote()) {
      return sendJson(res, 400, { error: "Máy chưa có Keynote để xuất ảnh Xem trước." });
    }
    const outDirName = id === REFERENCE_PROGRAM && fs.existsSync(path.join(dir, "output-web")) ? "output-web" : "output";
    const pptx = path.join(dir, outDirName, `${id}.pptx`);
    if (!fs.existsSync(pptx)) {
      return sendJson(res, 400, { error: "Chưa có file .pptx. Hãy dựng Bộ slide trước." });
    }
    const previewDir = path.join(dir, "output/_preview");
    fs.rmSync(previewDir, { recursive: true, force: true });
    fs.mkdirSync(previewDir, { recursive: true });
    const r = spawnSync("bash", [path.join(SCRIPTS, "render.sh"), pptx, previewDir], {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 90000,
    });
    return sendJson(res, r.status === 0 ? 200 : 500, {
      ok: r.status === 0,
      logs: (r.stdout || "") + (r.stderr || ""),
      detail: getProgramDetail(id),
    });
  }

  const fileMatch = /^\/api\/programs\/([a-zA-Z0-9._-]+)\/files\/(.+)$/.exec(pathname);
  if (fileMatch && req.method === "GET") {
    const dir = progPath(fileMatch[1]);
    if (!dir) return sendJson(res, 404, { error: "Không tìm thấy." });
    const rel = decodeURIComponent(fileMatch[2]);
    const full = path.resolve(dir, rel);
    if (!full.startsWith(dir + path.sep)) return sendJson(res, 403, { error: "Đường dẫn không hợp lệ." });
    const dl = urlObj.searchParams.get("download") === "1" ? path.basename(full) : null;
    return sendFile(res, full, dl);
  }

  return sendJson(res, 404, { error: "Không tìm thấy API." });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Access-Code",
    });
    return res.end();
  }

  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  try {
    if (urlObj.pathname.startsWith("/api/")) {
      return await handleApi(req, res, urlObj);
    }

    if (fs.existsSync(WEB_DIST)) {
      const reqPath = urlObj.pathname === "/" ? "/index.html" : urlObj.pathname;
      const target = path.resolve(WEB_DIST, "." + reqPath);
      if (target.startsWith(WEB_DIST) && fs.existsSync(target) && fs.statSync(target).isFile()) {
        return sendFile(res, target);
      }
      return sendFile(res, path.join(WEB_DIST, "index.html"));
    }

    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("AutoSlides Server đang chạy. Hãy build web/ (npm run web:build) hoặc chạy Vite dev server ở web/.");
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: err.message || "Lỗi máy chủ nội bộ." });
  }
});

if (require.main === module) {
  server.listen(PORT, "127.0.0.1", () => {
    const ai = getProviderConfig();
    const mode = ai.provider === "api" ? "cloud" : "local";
    const where = ai.provider === "api" ? ai.baseUrl.replace(/^https?:\/\//, "") : ai.baseUrl;
    console.log(`AutoSlides Server sẵn sàng tại http://127.0.0.1:${PORT}`);
    console.log(
      `AI: ${mode} ${ai.model || "(chưa có model)"} @ ${where}${ai.configured ? "" : ` — chưa cấu hình: ${ai.reason}`}`
    );
  });
}

module.exports = { server, handleApi };
