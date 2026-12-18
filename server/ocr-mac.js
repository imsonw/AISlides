/**
 * macOS Apple Vision OCR & image normalization (including iPhone .heic/.heif via sips + sharp).
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const sharp = require("sharp");

const SWIFT_OCR_SCRIPT = `
import Foundation
import Vision
import AppKit

let args = CommandLine.arguments
guard args.count > 1 else {
  fputs("Missing image path\\n", stderr)
  exit(1)
}
let url = URL(fileURLWithPath: args[1])
guard let image = NSImage(contentsOf: url),
      let tiff = image.tiffRepresentation,
      let rep = NSBitmapImageRep(data: tiff),
      let cgImage = rep.cgImage else {
  fputs("Cannot decode image\\n", stderr)
  exit(2)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
request.recognitionLanguages = ["vi-VN", "en-US"]

let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
try handler.perform([request])
let obs = request.results ?? []
let sorted = obs.sorted { a, b in
  let dy = abs(a.boundingBox.midY - b.boundingBox.midY)
  if dy > 0.015 { return a.boundingBox.midY > b.boundingBox.midY }
  return a.boundingBox.minX < b.boundingBox.minX
}
for item in sorted {
  if let top = item.topCandidates(1).first {
    print(top.string)
  }
}
`;

function isHeicLike(filename, buffer) {
  const ext = path.extname(String(filename || "")).toLowerCase();
  if (ext === ".heic" || ext === ".heif") return true;
  if (Buffer.isBuffer(buffer) && buffer.length >= 12) {
    const ftyp = buffer.slice(4, 12).toString("ascii");
    if (/ftyp(heic|heix|hevc|hevx|mif1|msf1)/i.test(ftyp)) return true;
  }
  return false;
}

/**
 * Converts any uploaded image (PNG/JPG/WebP/HEIC) into a normalized PNG buffer.
 * Uses macOS sips for HEIC/HEIF because sharp prebuilds lack Apple HEIC codec.
 */
async function normalizeImageToPng(buffer, filename = "image.png") {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Tệp ảnh trống.");
  }

  let workingBuf = buffer;
  if (isHeicLike(filename, buffer)) {
    if (process.platform !== "darwin") {
      throw new Error("Định dạng HEIC chỉ hỗ trợ chuyển đổi trên máy Mac.");
    }
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "heic-"));
    const inFile = path.join(tmpDir, "input.heic");
    const outFile = path.join(tmpDir, "output.png");
    try {
      fs.writeFileSync(inFile, buffer);
      const r = spawnSync("sips", ["-s", "format", "png", inFile, "--out", outFile], {
        encoding: "utf8",
        timeout: 20000,
      });
      if (r.status !== 0 || !fs.existsSync(outFile)) {
        throw new Error(`Không chuyển đổi được ảnh HEIC: ${(r.stderr || r.stdout || "").trim()}`);
      }
      workingBuf = fs.readFileSync(outFile);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  const pngBuffer = await sharp(workingBuf)
    .rotate() // honor EXIF orientation from phone cameras
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();

  return {
    pngBuffer,
    base64: pngBuffer.toString("base64"),
    mimeType: "image/png",
  };
}

/**
 * Runs Apple Vision OCR (vi-VN + en-US) on an image buffer.
 */
async function extractTextWithAppleVision(buffer, filename = "image.png") {
  if (process.platform !== "darwin") {
    throw new Error("Apple Vision OCR chỉ chạy trên macOS.");
  }
  const { pngBuffer } = await normalizeImageToPng(buffer, filename);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ocr-"));
  const imgPath = path.join(tmpDir, "page.png");
  try {
    fs.writeFileSync(imgPath, pngBuffer);
    const r = spawnSync("swift", ["-", imgPath], {
      input: SWIFT_OCR_SCRIPT,
      encoding: "utf8",
      timeout: 30000,
      maxBuffer: 16 * 1024 * 1024,
    });
    if (r.status !== 0) {
      throw new Error(`Lỗi Apple Vision OCR: ${(r.stderr || r.stdout || "").trim()}`);
    }
    const text = (r.stdout || "").trim();
    if (!text) {
      throw new Error("Không nhận diện được chữ nào trong ảnh tờ Chương trình.");
    }
    return text;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

module.exports = {
  isHeicLike,
  normalizeImageToPng,
  extractTextWithAppleVision,
};
