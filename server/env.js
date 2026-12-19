/**
 * Nạp file .env ở gốc repo trước khi các module khác đọc process.env.
 * Không ghi đè biến đã có sẵn trong môi trường (shell/launchd thắng file .env).
 * Không thêm dependency: định dạng hỗ trợ KEY=value, export KEY=value, # comment, nháy đơn/kép.
 */
const fs = require("fs");
const path = require("path");

const DEFAULT_ENV_FILE = path.resolve(__dirname, "..", ".env");

function parseValue(raw) {
  let value = String(raw || "").trim();
  if (!value) return "";
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const end = value.indexOf(quote, 1);
    if (end > 0) {
      const inner = value.slice(1, end);
      return quote === '"' ? inner.replace(/\\n/g, "\n") : inner;
    }
  }
  return value.replace(/\s+#.*$/, "").trim();
}

function parseEnv(content) {
  const out = {};
  for (const rawLine of String(content || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    out[m[1]] = parseValue(m[2]);
  }
  return out;
}

function loadEnvFile(file = DEFAULT_ENV_FILE) {
  if (!fs.existsSync(file)) return { loaded: false, file, keys: [] };
  const parsed = parseEnv(fs.readFileSync(file, "utf8"));
  const keys = [];
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
      keys.push(key);
    }
  }
  return { loaded: true, file, keys };
}

module.exports = { DEFAULT_ENV_FILE, parseEnv, loadEnvFile };
