/**
 * Pure-code PDF text extraction with size/page guardrails and scanned-PDF detection.
 * Uses pdfjs-dist in Node without spawning external OCR or Python processes.
 */
const MAX_PDF_BYTES = parseInt(process.env.MAX_PDF_BYTES || String(20 * 1024 * 1024), 10);
const MAX_PDF_PAGES = parseInt(process.env.MAX_PDF_PAGES || "60", 10);

let pdfjsPromise = null;
async function getPdfJs() {
  if (!pdfjsPromise) {
    // pdfjs-dist 6.x dùng Promise.withResolvers (có sẵn từ Node 22); bù cho Node 20.
    if (typeof Promise.withResolvers !== "function") {
      Promise.withResolvers = function withResolvers() {
        let resolve;
        let reject;
        const promise = new this((res, rej) => {
          resolve = res;
          reject = rej;
        });
        return { promise, resolve, reject };
      };
    }
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs");
  }
  return pdfjsPromise;
}

function cleanPageText(raw) {
  return String(raw || "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function extractPdfPages(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Tệp PDF trống.");
  }
  if (buffer.length > MAX_PDF_BYTES) {
    const mb = Math.round(MAX_PDF_BYTES / (1024 * 1024));
    throw new Error(`File PDF vượt quá giới hạn ${mb} MB để bảo vệ bộ nhớ máy chủ.`);
  }
  if (buffer.slice(0, 5).toString("ascii") !== "%PDF-") {
    throw new Error("Tệp tải lên không đúng định dạng PDF.");
  }

  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  try {
    const numPages = doc.numPages || 0;
    if (numPages === 0) {
      throw new Error("File PDF không có trang nào.");
    }
    if (numPages > MAX_PDF_PAGES) {
      throw new Error(`File PDF có ${numPages} trang, vượt quá giới hạn tối đa ${MAX_PDF_PAGES} trang.`);
    }

    const pages = [];
    let totalChars = 0;

    for (let i = 1; i <= numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const lines = [];
      let curLine = [];
      let lastY = null;

      for (const item of tc.items || []) {
        if (!item || typeof item.str !== "string") continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (curLine.length) lines.push(curLine.join(" ").replace(/\s+/g, " ").trim());
          curLine = [];
        }
        if (item.str.trim()) curLine.push(item.str);
        if (item.hasEOL && curLine.length) {
          lines.push(curLine.join(" ").replace(/\s+/g, " ").trim());
          curLine = [];
        }
        lastY = y;
      }
      if (curLine.length) lines.push(curLine.join(" ").replace(/\s+/g, " ").trim());

      const text = cleanPageText(lines.join("\n"));
      totalChars += text.length;
      if (text) pages.push({ page: i, text });
    }

    if (totalChars < 80 || pages.length === 0) {
      throw new Error(
        "Không trích xuất được chữ từ PDF (có thể đây là file PDF scan/ảnh; phiên bản hiện tại chưa hỗ trợ OCR)."
      );
    }

    return { numPages, totalChars, pages };
  } finally {
    if (typeof doc?.destroy === "function") await doc.destroy();
    else if (typeof loadingTask?.destroy === "function") await loadingTask.destroy();
  }
}

module.exports = {
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  extractPdfPages,
};
