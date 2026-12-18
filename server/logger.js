/**
 * Per-job / per-program real-time logger.
 * Writes timestamped entries to an in-memory buffer, SSE subscribers, and run.log on disk.
 */
const fs = require("fs");
const path = require("path");

class LogStore {
  constructor() {
    this.channels = new Map(); // id -> { entries: [], filePath: string|null, subscribers: Set<res> }
  }

  _ensure(id) {
    if (!this.channels.has(id)) {
      this.channels.set(id, { entries: [], filePath: null, subscribers: new Set() });
    }
    return this.channels.get(id);
  }

  attachFile(id, filePath) {
    const ch = this._ensure(id);
    ch.filePath = filePath;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      if (ch.entries.length && !fs.existsSync(filePath)) {
        const text = ch.entries.map((e) => e.line).join("\n") + "\n";
        fs.writeFileSync(filePath, text, "utf8");
      }
    } catch {
      // ignore disk write errors
    }
  }

  append(id, level, message) {
    const ch = this._ensure(id);
    const ts = new Date().toTimeString().slice(0, 8);
    const lvl = String(level || "INFO").toUpperCase();
    const msg = String(message || "").trimEnd();
    const line = `[${ts}] [${lvl}] ${msg}`;
    const entry = { ts, level: lvl, message: msg, line };
    ch.entries.push(entry);
    if (ch.entries.length > 500) ch.entries.shift();

    if (ch.filePath) {
      try {
        fs.appendFileSync(ch.filePath, line + "\n", "utf8");
      } catch {
        // ignore disk append error
      }
    }

    const sse = `data: ${JSON.stringify(entry)}\n\n`;
    for (const res of ch.subscribers) {
      try {
        res.write(sse);
      } catch {
        // ignore closed sockets
      }
    }
    return entry;
  }

  getEntries(id) {
    const ch = this.channels.get(id);
    if (ch && ch.entries.length) return ch.entries;
    if (ch?.filePath && fs.existsSync(ch.filePath)) {
      return fs
        .readFileSync(ch.filePath, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => ({ ts: "", level: "INFO", message: line, line }));
    }
    return [];
  }

  getText(id) {
    const ch = this.channels.get(id);
    if (ch?.filePath && fs.existsSync(ch.filePath)) {
      return fs.readFileSync(ch.filePath, "utf8");
    }
    return this.getEntries(id)
      .map((e) => e.line)
      .join("\n");
  }

  subscribe(id, res) {
    const ch = this._ensure(id);
    ch.subscribers.add(res);
    for (const entry of this.getEntries(id)) {
      try {
        res.write(`data: ${JSON.stringify(entry)}\n\n`);
      } catch {
        // ignore
      }
    }
    return () => {
      ch.subscribers.delete(res);
    };
  }

  forJob(id, filePath) {
    if (filePath) this.attachFile(id, filePath);
    return {
      attachFile: (fp) => this.attachFile(id, fp),
      info: (msg) => this.append(id, "INFO", msg),
      warn: (msg) => this.append(id, "WARN", msg),
      error: (msg) => this.append(id, "ERROR", msg),
      getText: () => this.getText(id),
    };
  }
}

const logStore = new LogStore();

module.exports = { LogStore, logStore };
