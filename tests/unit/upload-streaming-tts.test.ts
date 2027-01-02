import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockSynthesize = vi.fn();
vi.mock("@/lib/vocab/kokoro-pool", () => ({
  kokoroPool: {
    synthesize: (...args: unknown[]) => mockSynthesize(...args),
  },
}));

const mockExecFile = vi.fn();
vi.mock("node:child_process", () => ({
  execFile: (...args: unknown[]) => mockExecFile(...args),
}));

const mockRequireUserApi = vi.fn();
vi.mock("@/lib/auth/guards", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/guards")>("@/lib/auth/guards");
  return {
    ...actual,
    requireUserApi: (...args: unknown[]) => mockRequireUserApi(...args),
  };
});

const mockGetSiteSettings = vi.fn();
vi.mock("@/lib/settings/site-settings", () => ({
  getSiteSettings: (...args: unknown[]) => mockGetSiteSettings(...args),
}));

const mockFindKokoroFiles = vi.fn();
vi.mock("@/lib/vocab/kokoro-config", async () => {
  const actual = await vi.importActual<typeof import("@/lib/vocab/kokoro-config")>(
    "@/lib/vocab/kokoro-config",
  );
  return {
    ...actual,
    findKokoroFiles: (...args: unknown[]) => mockFindKokoroFiles(...args),
  };
});

import { parseAndSaveBusboyUpload } from "@/lib/storage/local";
import { synthesizeAndEncodeTtsMp3 } from "@/lib/vocab/tts-audio";
import { getTtsCacheDir, getTtsCachePath, isTtsAudioCachedOnDisk } from "@/lib/vocab/tts-prewarm";
import { resetRateLimitBuckets } from "@/lib/security/rate-limit";
import { GET as ttsGet } from "@/app/api/tts/route";

const ALLOWED_CATEGORIES = new Set([
  "AUDIO",
  "VIDEO",
  "IMAGE",
  "DOCUMENT",
  "SPEAKING_RECORDING",
  "CORRECTED_FILE",
]);

function buildMultipartRequest(
  boundary: string,
  parts: Array<{ name: string; filename?: string; contentType?: string; data: Buffer | string }>,
): Request {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    let header = `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"`;
    if (part.filename !== undefined) {
      header += `; filename="${part.filename}"`;
    }
    header += "\r\n";
    if (part.contentType) {
      header += `Content-Type: ${part.contentType}\r\n`;
    }
    header += "\r\n";
    chunks.push(Buffer.from(header, "utf8"));
    chunks.push(typeof part.data === "string" ? Buffer.from(part.data, "utf8") : part.data);
    chunks.push(Buffer.from("\r\n", "utf8"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, "utf8"));

  return new Request("https://lms.school.edu/api/files/upload", {
    method: "POST",
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
    body: Buffer.concat(chunks),
  });
}

describe("Streaming busboy upload & Kokoro 48 kbps MP3 disk cache", () => {
  let tmpRoot = "";
  const prevUploadDir = process.env.UPLOAD_DIR;

  beforeAll(async () => {
    tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-m3-streaming-"));
    process.env.UPLOAD_DIR = tmpRoot;
  });

  afterAll(async () => {
    if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = prevUploadDir;
    await fsp.rm(tmpRoot, { recursive: true, force: true });
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    resetRateLimitBuckets();
    await fsp.rm(path.join(tmpRoot, ".tmp"), { recursive: true, force: true });
    await fsp.rm(getTtsCacheDir(), { recursive: true, force: true });
  });

  describe("#24 parseAndSaveBusboyUpload", () => {
    it("streams file uploads regardless of whether metadata fields arrive before or after the file", async () => {
      const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");

      // File arrives BEFORE category & durationSec
      const reqFileFirst = buildMultipartRequest("----OrderFirstBoundary", [
        {
          name: "file",
          filename: "reading-passage.pdf",
          contentType: "application/pdf",
          data: pdfBytes,
        },
        { name: "category", data: "DOCUMENT" },
        { name: "durationSec", data: "42" },
      ]);

      const res1 = await parseAndSaveBusboyUpload({
        request: reqFileFirst,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });

      expect(res1.ok).toBe(true);
      if (res1.ok) {
        expect(res1.category).toBe("DOCUMENT");
        expect(res1.safeExt).toBe(".pdf");
        expect(res1.normalizedMime).toBe("application/pdf");
        expect(res1.originalName).toBe("reading-passage.pdf");
        expect(res1.sizeBytes).toBe(pdfBytes.length);
        expect(res1.durationSec).toBe(42);
        expect(res1.storageKey.startsWith("documents/")).toBe(true);
        const saved = await fsp.readFile(path.join(tmpRoot, res1.storageKey));
        expect(saved.equals(pdfBytes)).toBe(true);
      }

      // Fields arrive BEFORE file
      const reqFieldsFirst = buildMultipartRequest("----OrderSecondBoundary", [
        { name: "category", data: "DOCUMENT" },
        {
          name: "file",
          filename: "worksheet.pdf",
          contentType: "application/pdf",
          data: pdfBytes,
        },
      ]);

      const res2 = await parseAndSaveBusboyUpload({
        request: reqFieldsFirst,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "STUDENT",
        rootDir: tmpRoot,
      });
      expect(res2.ok).toBe(true);

      // No leftover .tmp files
      const leftoverTmp = await fsp.readdir(path.join(tmpRoot, ".tmp")).catch(() => []);
      expect(leftoverTmp).toEqual([]);
    });

    it("enforces STUDENT category restrictions (403) even when category arrives after file, and cleans up temp files", async () => {
      const mp3Bytes = Buffer.concat([Buffer.from("ID3\x03\x00"), Buffer.alloc(64, 0xaa)]);
      const req = buildMultipartRequest("----StudentAudioBoundary", [
        {
          name: "file",
          filename: "track.mp3",
          contentType: "audio/mpeg",
          data: mp3Bytes,
        },
        { name: "category", data: "AUDIO" },
      ]);

      const res = await parseAndSaveBusboyUpload({
        request: req,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "STUDENT",
        rootDir: tmpRoot,
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(403);
      }
      const leftoverTmp = await fsp.readdir(path.join(tmpRoot, ".tmp")).catch(() => []);
      expect(leftoverTmp).toEqual([]);
    });

    it("aborts with 413 when streamed payload exceeds maxBytes and removes temporary files", async () => {
      const exactLimit = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(1024 - 9, 0x41)]);
      const exactReq = buildMultipartRequest("----ExactBoundary", [
        {
          name: "file",
          filename: "exact.pdf",
          contentType: "application/pdf",
          data: exactLimit,
        },
        { name: "category", data: "DOCUMENT" },
      ]);
      const exactRes = await parseAndSaveBusboyUpload({
        request: exactReq,
        maxBytes: 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });
      expect(exactRes.ok).toBe(true);

      const oversized = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(4096, 0x41)]);
      const req = buildMultipartRequest("----LimitBoundary", [
        {
          name: "file",
          filename: "big.pdf",
          contentType: "application/pdf",
          data: oversized,
        },
        { name: "category", data: "DOCUMENT" },
      ]);

      const res = await parseAndSaveBusboyUpload({
        request: req,
        maxBytes: 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(413);
      }
      const leftoverTmp = await fsp.readdir(path.join(tmpRoot, ".tmp")).catch(() => []);
      expect(leftoverTmp).toEqual([]);
    });

    it("returns 400 Invalid multipart form data on bad content-type, null body, missing file, or truncated EOF", async () => {
      const badCtReq = new Request("https://lms.school.edu/api/files/upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const badCtRes = await parseAndSaveBusboyUpload({
        request: badCtReq,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });
      expect(badCtRes).toEqual({
        ok: false,
        status: 400,
        error: "Invalid multipart form data",
      });

      const nullBodyReq = new Request("https://lms.school.edu/api/files/upload", {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=----NullBody" },
      });
      const nullBodyRes = await parseAndSaveBusboyUpload({
        request: nullBodyReq,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });
      expect(nullBodyRes).toEqual({
        ok: false,
        status: 400,
        error: "Invalid multipart form data",
      });

      const noFileReq = buildMultipartRequest("----NoFileBoundary", [
        { name: "category", data: "DOCUMENT" },
      ]);
      const noFileRes = await parseAndSaveBusboyUpload({
        request: noFileReq,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });
      expect(noFileRes).toEqual({
        ok: false,
        status: 400,
        error: "Invalid multipart form data",
      });

      const truncatedReq = new Request("https://lms.school.edu/api/files/upload", {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=----TruncBoundary" },
        body: '------TruncBoundary\r\nContent-Disposition: form-data; name="file"; filename="doc.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\nunterminated',
      });
      const truncatedRes = await parseAndSaveBusboyUpload({
        request: truncatedReq,
        maxBytes: 1024 * 1024,
        allowSvg: false,
        allowedCategories: ALLOWED_CATEGORIES,
        userRole: "TEACHER",
        rootDir: tmpRoot,
      });
      expect(truncatedRes).toEqual({
        ok: false,
        status: 400,
        error: "Invalid multipart form data",
      });

      const leftoverTmp = await fsp.readdir(path.join(tmpRoot, ".tmp")).catch(() => []);
      expect(leftoverTmp).toEqual([]);
    });
  });

  describe("#29 Kokoro 48 kbps MP3 encoding & /api/tts", () => {
    function setupFakeKokoroAndFfmpeg() {
      mockSynthesize.mockImplementation(async (params: { outPath: string }) => {
        // Minimal non-empty WAV bytes written to rawWavTmpPath
        const wav = Buffer.concat([Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt "), Buffer.alloc(128, 1)]);
        await fsp.writeFile(params.outPath, wav);
      });

      mockExecFile.mockImplementation(
        (
          _bin: string,
          args: string[],
          _opts: unknown,
          cb?: (err: Error | null, stdout: string, stderr: string) => void,
        ) => {
          const outPath = args[args.length - 1];
          // ID3v2 header + MP3 frame sync bytes (> 128 bytes)
          const fakeMp3 = Buffer.concat([
            Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
            Buffer.from([0xff, 0xfb, 0x50, 0x00]),
            Buffer.alloc(256, 0x55),
          ]);
          void fsp.writeFile(outPath, fakeMp3).then(
            () => cb?.(null, "", ""),
            (err) => cb?.(err instanceof Error ? err : new Error(String(err)), "", ""),
          );
        },
      );
    }

    it("transcodes Kokoro WAV output to 48 kbps mono 24 kHz MP3 and cleans up temporary files", async () => {
      setupFakeKokoroAndFfmpeg();
      const outMp3Path = getTtsCachePath("ubiquitous", "gb");
      expect(outMp3Path.endsWith(".mp3")).toBe(true);

      await synthesizeAndEncodeTtsMp3({
        modelPath: "/models/kokoro-v1.0.int8.onnx",
        voicesPath: "/models/voices-v1.0.bin",
        text: "ubiquitous",
        voice: "bf_emma",
        lang: "en-gb",
        outMp3Path,
        priority: "high",
      });

      expect(mockSynthesize).toHaveBeenCalledTimes(1);
      expect(mockExecFile).toHaveBeenCalledTimes(1);
      const ffmpegArgs = mockExecFile.mock.calls[0][1] as string[];
      expect(ffmpegArgs).toEqual([
        "-y",
        "-loglevel",
        "error",
        "-i",
        expect.stringMatching(/\.raw\.wav\.tmp$/),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "24000",
        "-codec:a",
        "libmp3lame",
        "-b:a",
        "48k",
        "-f",
        "mp3",
        expect.stringMatching(/\.mp3\.tmp$/),
      ]);

      expect(await isTtsAudioCachedOnDisk("ubiquitous", "gb")).toBe(true);
      const cacheFiles = await fsp.readdir(getTtsCacheDir());
      expect(cacheFiles.some((f) => f.endsWith(".tmp"))).toBe(false);
      expect(cacheFiles).toEqual([path.basename(outMp3Path)]);
    });

    it("serves audio/mpeg with X-TTS-Format: mp3 from GET /api/tts and reuses the disk cache", async () => {
      setupFakeKokoroAndFfmpeg();
      mockRequireUserApi.mockResolvedValue({ id: "u1", role: "STUDENT" });
      mockGetSiteSettings.mockResolvedValue({ defaultVoiceAccent: "gb" });
      mockFindKokoroFiles.mockReturnValue({
        modelPath: "/models/kokoro-v1.0.int8.onnx",
        voicesPath: "/models/voices-v1.0.bin",
      });

      const res1 = await ttsGet(new Request("https://lms.school.edu/api/tts?text=serendipity&voice=gb"));
      expect(res1.status).toBe(200);
      expect(res1.headers.get("content-type")).toBe("audio/mpeg");
      expect(res1.headers.get("cache-control")).toBe("private, max-age=604800, immutable");
      expect(res1.headers.get("x-tts-engine")).toBe("kokoro-gb");
      expect(res1.headers.get("x-tts-speed")).toBe("normal");
      expect(res1.headers.get("x-tts-format")).toBe("mp3");
      const bytes1 = Buffer.from(await res1.arrayBuffer());
      expect(bytes1.length).toBeGreaterThan(128);
      expect(Number(res1.headers.get("content-length"))).toBe(bytes1.length);
      expect(mockSynthesize).toHaveBeenCalledTimes(1);

      // Second request hits .mp3 disk cache without invoking kokoroPool or ffmpeg again
      const res2 = await ttsGet(new Request("https://lms.school.edu/api/tts?text=serendipity&voice=gb"));
      expect(res2.status).toBe(200);
      expect(res2.headers.get("content-type")).toBe("audio/mpeg");
      expect(res2.headers.get("x-tts-format")).toBe("mp3");
      expect(mockSynthesize).toHaveBeenCalledTimes(1);
      expect(mockExecFile).toHaveBeenCalledTimes(1);
    });
  });
});
