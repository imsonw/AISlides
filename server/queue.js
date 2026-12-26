/**
 * Sequential FIFO job queue (concurrency = 1) matching OLLAMA_NUM_PARALLEL=1
 * to protect 16GB RAM on Mac mini M4. Supports SSE subscribers for real-time progress.
 */
const crypto = require("crypto");

class SequentialQueue {
  constructor({ maxJobs = 50, ttlMs = 24 * 60 * 60 * 1000, onCleanup } = {}) {
    this.jobs = new Map();
    this.pendingIds = [];
    this.runningId = null;
    this.subscribers = new Map();
    this.maxJobs = maxJobs;
    this.ttlMs = ttlMs;
    this.onCleanup = onCleanup;
  }

  enqueue(payload, workerFn) {
    this.prune();
    const id = crypto.randomBytes(6).toString("hex");
    const job = {
      id,
      status: "queued",
      stage: "queued",
      position: this.pendingIds.length + (this.runningId ? 1 : 0),
      message: "Đang xếp hàng đợi xử lý...",
      currentChunk: 0,
      totalChunks: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      payload,
      workerFn,
      result: null,
      error: null,
    };
    this.jobs.set(id, job);
    this.pendingIds.push(id);
    this.recomputePositions();
    this.pump();
    return this.publicView(job);
  }

  get(id) {
    const job = this.jobs.get(id);
    return job ? this.publicView(job) : null;
  }

  getRaw(id) {
    return this.jobs.get(id) || null;
  }

  publicView(job) {
    return {
      id: job.id,
      status: job.status,
      stage: job.stage,
      steps: job.steps || [],
      position: job.position,
      message: job.message,
      currentChunk: job.currentChunk,
      totalChunks: job.totalChunks,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      result: job.result,
      error: job.error,
    };
  }

  subscribe(id, res) {
    if (!this.subscribers.has(id)) this.subscribers.set(id, new Set());
    this.subscribers.get(id).add(res);
    const job = this.jobs.get(id);
    if (job) {
      res.write(`data: ${JSON.stringify(this.publicView(job))}\n\n`);
    }
    return () => {
      const set = this.subscribers.get(id);
      if (set) {
        set.delete(res);
        if (set.size === 0) this.subscribers.delete(id);
      }
    };
  }

  notify(job) {
    const payload = `data: ${JSON.stringify(this.publicView(job))}\n\n`;
    const set = this.subscribers.get(job.id);
    if (!set) return;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        // ignore closed sockets
      }
    }
  }

  update(id, patch) {
    const job = this.jobs.get(id);
    if (!job) return;
    Object.assign(job, patch, { updatedAt: Date.now() });
    this.notify(job);
  }

  recomputePositions() {
    this.pendingIds.forEach((jid, idx) => {
      const j = this.jobs.get(jid);
      if (!j) return;
      const pos = idx + (this.runningId ? 1 : 0);
      j.position = pos;
      if (j.status === "queued") {
        j.message = pos > 0 ? `Đang xếp hàng đợi (vị trí #${pos})...` : "Chuẩn bị xử lý...";
        this.notify(j);
      }
    });
  }

  async pump() {
    if (this.runningId || this.pendingIds.length === 0) return;
    const nextId = this.pendingIds.shift();
    const job = this.jobs.get(nextId);
    if (!job) {
      this.pump();
      return;
    }
    this.runningId = nextId;
    job.position = 0;
    this.recomputePositions();

    try {
      const result = await job.workerFn((patch) => this.update(nextId, patch), nextId);
      this.update(nextId, {
        status: "done",
        stage: "done",
        message: "Đã dựng xong Bộ slide, sẵn sàng tải xuống.",
        result,
      });
    } catch (err) {
      this.update(nextId, {
        status: "error",
        stage: "error",
        message: err.message || "Lỗi xử lý PDF.",
        error: err.message || "Lỗi xử lý PDF.",
      });
    } finally {
      this.runningId = null;
      this.recomputePositions();
      setImmediate(() => this.pump());
    }
  }

  prune() {
    const now = Date.now();
    for (const [id, job] of this.jobs.entries()) {
      if (id === this.runningId || this.pendingIds.includes(id)) continue;
      if (now - job.updatedAt > this.ttlMs || this.jobs.size > this.maxJobs) {
        if (this.onCleanup) this.onCleanup(job);
        this.jobs.delete(id);
      }
    }
  }
}

module.exports = { SequentialQueue };
