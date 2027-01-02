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

import {
  parseAndSaveBusboyMaterialUpload,
  parseAndSaveBusboyUpload,
  parseAutoTranscribeField,
} from "@/lib/storage/local";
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
        expect(res1.autoTranscribe).toBe(true);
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

  describe("parseAndSaveBusboyMaterialUpload", () => {
    it("streams material uploads to disk and collects metadata fields regardless of field order", async () => {
      const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n", "utf8");

      const reqFileFirst = buildMultipartRequest("----MaterialFileFirst", [
        {
          name: "file",
          filename: "grammar-handout.pdf",
          contentType: "application/pdf",
          data: pdfBytes,
        },
        { name: "title", data: "  Week 4 Grammar Handout  " },
        { name: "description", data: "Conditionals & inversion practice" },
        { name: "topicTag", data: "Grammar" },
        { name: "visibility", data: "CLASSROOM" },
        { name: "classroomId", data: "cls_123" },
        { name: "targetStudentId", data: "" },
      ]);

      const res1 = await parseAndSaveBusboyMaterialUpload({
        request: reqFileFirst,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });

      expect(res1.ok).toBe(true);
      if (res1.ok) {
        expect(res1.kind).toBe("DOCUMENT");
        expect(res1.safeExt).toBe(".pdf");
        expect(res1.normalizedMime).toBe("application/pdf");
        expect(res1.originalName).toBe("grammar-handout.pdf");
        expect(res1.sizeBytes).toBe(pdfBytes.length);
        expect(res1.checksum).toHaveLength(32);
        expect(res1.storageKey.startsWith("documents/")).toBe(true);
        expect(res1.fields).toEqual({
          title: "Week 4 Grammar Handout",
          description: "Conditionals & inversion practice",
          topicTag: "Grammar",
          visibility: "CLASSROOM",
          classroomId: "cls_123",
          targetStudentId: null,
        });
        const saved = await fsp.readFile(path.join(tmpRoot, res1.storageKey));
        expect(saved.equals(pdfBytes)).toBe(true);
      }

      // Audio webm disambiguated via MIME type with fields arriving before file
      const webmBytes = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(32, 0x22)]);
      const reqFieldsFirst = buildMultipartRequest("----MaterialFieldsFirst", [
        { name: "title", data: "Listening Clip" },
        { name: "visibility", data: "DIRECT_STUDENT" },
        { name: "targetStudentId", data: "stu_99" },
        {
          name: "file",
          filename: "clip.webm",
          contentType: "audio/webm",
          data: webmBytes,
        },
      ]);

      const res2 = await parseAndSaveBusboyMaterialUpload({
        request: reqFieldsFirst,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });

      expect(res2.ok).toBe(true);
      if (res2.ok) {
        expect(res2.kind).toBe("AUDIO");
        expect(res2.normalizedMime).toBe("audio/webm");
        expect(res2.storageKey.startsWith("audio/")).toBe(true);
        expect(res2.autoTranscribe).toBe(true);
        expect(res2.fields.targetStudentId).toBe("stu_99");
      }

      // Explicit autoTranscribe opt-out parsing (busboy field + helper)
      expect(parseAutoTranscribeField(undefined)).toBe(true);
      expect(parseAutoTranscribeField("")).toBe(true);
      expect(parseAutoTranscribeField("true")).toBe(true);
      expect(parseAutoTranscribeField("false")).toBe(false);
      expect(parseAutoTranscribeField("0")).toBe(false);
      expect(parseAutoTranscribeField("OFF")).toBe(false);

      const reqOptOut = buildMultipartRequest("----MaterialOptOut", [
        { name: "autoTranscribe", data: "false" },
        {
          name: "file",
          filename: "clip-optout.webm",
          contentType: "audio/webm",
          data: webmBytes,
        },
      ]);
      const resOptOut = await parseAndSaveBusboyMaterialUpload({
        request: reqOptOut,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(resOptOut.ok).toBe(true);
      if (resOptOut.ok) {
        expect(resOptOut.autoTranscribe).toBe(false);
      }

      // UTF-8 Vietnamese filename and metadata fields survive busboy streaming without mojibake
      const reqUtf8 = buildMultipartRequest("----MaterialUtf8", [
        { name: "title", data: "Bài tập ngữ pháp tuần 4" },
        { name: "topicTag", data: "Ngữ pháp" },
        {
          name: "file",
          filename: "Bài tập ngữ pháp.pdf",
          contentType: "application/pdf",
          data: pdfBytes,
        },
      ]);
      const res3 = await parseAndSaveBusboyMaterialUpload({
        request: reqUtf8,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(res3.ok).toBe(true);
      if (res3.ok) {
        expect(res3.originalName).toBe("Bài tập ngữ pháp.pdf");
        expect(res3.fields.title).toBe("Bài tập ngữ pháp tuần 4");
        expect(res3.fields.topicTag).toBe("Ngữ pháp");
      }

      const leftoverTmp = await fsp.readdir(path.join(tmpRoot, ".tmp")).catch(() => []);
      expect(leftoverTmp).toEqual([]);
    });

    it("rejects SVG, invalid magic bytes, empty files, oversize files, and oversized text fields while cleaning up .tmp files", async () => {
      // SVG rejected (allowSvg: false + unsupported material kind)
      const svgReq = buildMultipartRequest("----MatSvg", [
        {
          name: "file",
          filename: "diagram.svg",
          contentType: "image/svg+xml",
          data: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        },
      ]);
      const svgRes = await parseAndSaveBusboyMaterialUpload({
        request: svgReq,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(svgRes.ok).toBe(false);
      if (!svgRes.ok) expect(svgRes.status).toBe(400);

      // Spoofed magic bytes (.pdf containing plain text)
      const spoofedReq = buildMultipartRequest("----MatSpoof", [
        {
          name: "file",
          filename: "fake.pdf",
          contentType: "application/pdf",
          data: "not really a pdf document at all",
        },
      ]);
      const spoofedRes = await parseAndSaveBusboyMaterialUpload({
        request: spoofedReq,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(spoofedRes.ok).toBe(false);
      if (!spoofedRes.ok) expect(spoofedRes.status).toBe(400);

      // Empty file -> 400
      const emptyReq = buildMultipartRequest("----MatEmpty", [
        {
          name: "file",
          filename: "empty.pdf",
          contentType: "application/pdf",
          data: Buffer.alloc(0),
        },
      ]);
      const emptyRes = await parseAndSaveBusboyMaterialUpload({
        request: emptyReq,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(emptyRes.ok).toBe(false);
      if (!emptyRes.ok) expect(emptyRes.status).toBe(400);

      // Missing file field -> 400
      const noFileReq = buildMultipartRequest("----MatNoFile", [
        { name: "title", data: "No attachment" },
      ]);
      const noFileRes = await parseAndSaveBusboyMaterialUpload({
        request: noFileReq,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(noFileRes).toEqual({
        ok: false,
        status: 400,
        error: "Please choose a file to upload.",
      });

      // Oversized file -> 413
      const bigPdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(4096, 0x42)]);
      const bigReq = buildMultipartRequest("----MatBig", [
        {
          name: "file",
          filename: "huge.pdf",
          contentType: "application/pdf",
          data: bigPdf,
        },
      ]);
      const bigRes = await parseAndSaveBusboyMaterialUpload({
        request: bigReq,
        maxBytes: 1024,
        rootDir: tmpRoot,
      });
      expect(bigRes.ok).toBe(false);
      if (!bigRes.ok) expect(bigRes.status).toBe(413);

      // Oversized text field (> 8192 bytes) -> 400
      const hugeFieldReq = buildMultipartRequest("----MatHugeField", [
        { name: "description", data: "x".repeat(10_000) },
        {
          name: "file",
          filename: "ok.pdf",
          contentType: "application/pdf",
          data: "%PDF-1.4\n%%EOF\n",
        },
      ]);
      const hugeFieldRes = await parseAndSaveBusboyMaterialUpload({
        request: hugeFieldReq,
        maxBytes: 1024 * 1024,
        rootDir: tmpRoot,
      });
      expect(hugeFieldRes.ok).toBe(false);
      if (!hugeFieldRes.ok) expect(hugeFieldRes.status).toBe(400);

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
