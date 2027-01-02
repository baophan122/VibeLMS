import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import * as guards from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import {
  parseDrive308RangeEnd,
  parseSingleByteRange,
} from "@/lib/storage/gdrive";
import {
  createDriveUploadSession,
  deleteDriveUploadSession,
  getDriveUploadSession,
} from "@/lib/storage/drive-upload-sessions";
import { uploadFileToDriveChunked } from "@/lib/media/client-upload";
import { POST as initDriveUpload } from "@/app/api/files/drive-upload/init/route";
import {
  DELETE as deleteDriveChunkSession,
  GET as getDriveChunkSession,
  PUT as putDriveChunk,
} from "@/app/api/files/drive-upload/[sessionId]/route";

describe("parseDrive308RangeEnd", () => {
  it("parses committed range end from a valid Drive 308 Range header", () => {
    expect(parseDrive308RangeEnd("bytes=0-8388607", 0)).toBe(8388607);
    expect(parseDrive308RangeEnd("bytes=0-4194303", 0)).toBe(4194303);
    expect(parseDrive308RangeEnd("BYTES=0-16777215", 8388608)).toBe(16777215);
  });

  it("falls back to start - 1 when 308 omits or malforms the Range header", () => {
    expect(parseDrive308RangeEnd(null, 0)).toBe(-1);
    expect(parseDrive308RangeEnd(null, 8388608)).toBe(8388607);
    expect(parseDrive308RangeEnd("", 4096)).toBe(4095);
    expect(parseDrive308RangeEnd("invalid-range", 256)).toBe(255);
  });
});

describe("parseSingleByteRange", () => {
  it("parses valid single byte ranges and clamps open or oversized ends", () => {
    expect(parseSingleByteRange("bytes=0-100", 1000)).toEqual({
      kind: "valid",
      start: 0,
      end: 100,
    });
    expect(parseSingleByteRange("bytes=500-", 1000)).toEqual({
      kind: "valid",
      start: 500,
      end: 999,
    });
    expect(parseSingleByteRange("bytes=900-5000", 1000)).toEqual({
      kind: "valid",
      start: 900,
      end: 999,
    });
  });

  it("parses RFC 9110 suffix byte ranges", () => {
    expect(parseSingleByteRange("bytes=-200", 1000)).toEqual({
      kind: "valid",
      start: 800,
      end: 999,
    });
    expect(parseSingleByteRange("bytes=-5000", 1000)).toEqual({
      kind: "valid",
      start: 0,
      end: 999,
    });
  });

  it("returns invalid for unsatisfiable or malformed single byte ranges", () => {
    expect(parseSingleByteRange("bytes=1000-1200", 1000)).toEqual({ kind: "invalid" });
    expect(parseSingleByteRange("bytes=500-200", 1000)).toEqual({ kind: "invalid" });
    expect(parseSingleByteRange("bytes=-0", 1000)).toEqual({ kind: "invalid" });
    expect(parseSingleByteRange("bytes=-", 1000)).toEqual({ kind: "invalid" });
    expect(parseSingleByteRange("bytes=0-10", 0)).toEqual({ kind: "invalid" });
  });

  it("ignores multi-range specs and non-bytes units so callers serve 200 OK per RFC 9110 §14.2", () => {
    expect(parseSingleByteRange("bytes=0-100, 200-300", 1000)).toEqual({ kind: "ignore" });
    expect(parseSingleByteRange("bytes=0-10,20-30,40-50", 1000)).toEqual({ kind: "ignore" });
    expect(parseSingleByteRange("items=0-10", 1000)).toEqual({ kind: "ignore" });
  });
});

describe("uploadFileToDriveChunked transient retry behavior", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("retries a transient 502 chunk response and succeeds on attempt 2 without deleting the session", async () => {
    const calls: Array<{ url: string; method: string; start?: string | null; end?: string | null }> = [];
    let putAttempt = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const headers = new Headers(init?.headers);
      calls.push({
        url,
        method,
        start: headers.get("x-chunk-start"),
        end: headers.get("x-chunk-end"),
      });

      if (url === "/api/files/drive-upload/init" && method === "POST") {
        return new Response(
          JSON.stringify({ sessionId: "sess-retry-1", chunkSizeBytes: 1024 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "/api/files/drive-upload/sess-retry-1" && method === "PUT") {
        putAttempt += 1;
        if (putAttempt === 1) {
          return new Response(
            JSON.stringify({ error: "Cloud chunk upload failed. Please try again." }),
            { status: 502, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            done: true,
            file: {
              id: "file-123",
              originalName: "lesson.mp4",
              mimeType: "video/mp4",
              sizeBytes: 16,
            },
            url: "/api/files/file-123",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    }) as typeof fetch;

    const file = new File([new Uint8Array(16).fill(65)], "lesson.mp4", { type: "video/mp4" });
    const progressValues: number[] = [];

    const uploadPromise = uploadFileToDriveChunked({
      file,
      category: "VIDEO",
      onProgress: (p) => progressValues.push(p),
    });

    await vi.advanceTimersByTimeAsync(1000);
    const result = await uploadPromise;

    expect(result.file.id).toBe("file-123");
    expect(result.url).toBe("/api/files/file-123");
    expect(progressValues).toContain(100);
    expect(putAttempt).toBe(2);
    expect(calls.filter((c) => c.method === "PUT")).toEqual([
      { url: "/api/files/drive-upload/sess-retry-1", method: "PUT", start: "0", end: "15" },
      { url: "/api/files/drive-upload/sess-retry-1", method: "PUT", start: "0", end: "15" },
    ]);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("retries transient network errors and still fires DELETE on non-retryable 400 errors", async () => {
    const methods: string[] = [];
    let putAttempt = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      methods.push(`${method} ${url}`);

      if (url === "/api/files/drive-upload/init" && method === "POST") {
        return new Response(
          JSON.stringify({ sessionId: "sess-net-1", chunkSizeBytes: 1024 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "/api/files/drive-upload/sess-net-1" && method === "PUT") {
        putAttempt += 1;
        if (putAttempt === 1) {
          throw new TypeError("Failed to fetch");
        }
        return new Response(
          JSON.stringify({ error: "Invalid chunk header." }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "/api/files/drive-upload/sess-net-1" && method === "DELETE") {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      throw new Error(`Unexpected fetch: ${method} ${url}`);
    }) as typeof fetch;

    const file = new File([new Uint8Array(16).fill(66)], "slides.pdf", { type: "application/pdf" });
    const uploadPromise = uploadFileToDriveChunked({
      file,
      category: "DOCUMENT",
    });
    const settled = uploadPromise.then(
      () => ({ ok: true as const }),
      (err) => ({ ok: false as const, message: err instanceof Error ? err.message : String(err) }),
    );

    await vi.advanceTimersByTimeAsync(1000);
    const outcome = await settled;

    expect(outcome).toEqual({ ok: false, message: "Invalid chunk header." });
    expect(putAttempt).toBe(2);
    expect(methods).toContain("DELETE /api/files/drive-upload/sess-net-1");
  });

  it("resyncs offset from 409 expectedOffset and completes upload cleanly", async () => {
    const sentRanges: Array<{ start: string | null; end: string | null }> = [];
    let putCount = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const headers = new Headers(init?.headers);
      if (url === "/api/files/drive-upload/init" && method === "POST") {
        return new Response(
          JSON.stringify({ sessionId: "sess-resync-1", chunkSizeBytes: 16 }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/files/drive-upload/sess-resync-1" && method === "PUT") {
        putCount += 1;
        sentRanges.push({
          start: headers.get("x-chunk-start"),
          end: headers.get("x-chunk-end"),
        });
        if (putCount === 1) {
          return new Response(
            JSON.stringify({ error: "Out-of-order upload chunk", expectedOffset: 16 }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            done: true,
            file: {
              id: "file-resync-1",
              originalName: "resync.mp4",
              mimeType: "video/mp4",
              sizeBytes: 24,
            },
            url: "/api/files/file-resync-1",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    }) as typeof fetch;

    const file = new File([new Uint8Array(24).fill(67)], "resync.mp4", { type: "video/mp4" });
    const res = await uploadFileToDriveChunked({ file, category: "VIDEO" });

    expect(res.file.id).toBe("file-resync-1");
    expect(sentRanges).toEqual([
      { start: "0", end: "15" },
      { start: "16", end: "23" },
    ]);
  });
});

describe("Drive upload session persistence, reconciliation & CSRF (#24, #26)", () => {
  const originalUploadDir = process.env.UPLOAD_DIR;
  const originalFetch = globalThis.fetch;
  let tmpUploadDir = "";

  beforeEach(async () => {
    tmpUploadDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-drive-sess-"));
    process.env.UPLOAD_DIR = tmpUploadDir;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    globalThis.fetch = originalFetch;
    if (originalUploadDir === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = originalUploadDir;
    }
    await fsp.rm(tmpUploadDir, { recursive: true, force: true });
  });

  it("blocks cross-origin mutations on drive-upload/* routes with 403 CSRF_ORIGIN_MISMATCH", async () => {
    const crossOriginHeaders = {
      origin: "https://evil.example.com",
      "sec-fetch-site": "cross-site",
      "content-type": "application/json",
    };

    const initRes = await initDriveUpload(
      new Request("http://localhost:3000/api/files/drive-upload/init", {
        method: "POST",
        headers: crossOriginHeaders,
        body: JSON.stringify({}),
      }),
    );
    expect(initRes.status).toBe(403);
    expect(await initRes.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });
    expect(initRes.headers.get("cache-control")).toBe("private, no-store");

    const putRes = await putDriveChunk(
      new Request("http://localhost:3000/api/files/drive-upload/abc", {
        method: "PUT",
        headers: crossOriginHeaders,
        body: Buffer.from("abc"),
      }),
      { params: Promise.resolve({ sessionId: "abc" }) },
    );
    expect(putRes.status).toBe(403);
    expect(await putRes.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });

    const delRes = await deleteDriveChunkSession(
      new Request("http://localhost:3000/api/files/drive-upload/abc", {
        method: "DELETE",
        headers: crossOriginHeaders,
      }),
      { params: Promise.resolve({ sessionId: "abc" }) },
    );
    expect(delRes.status).toBe(403);
    expect(await delRes.json()).toMatchObject({ code: "CSRF_ORIGIN_MISMATCH" });
  });

  it("hydrates session from disk after cache clear, reconciles offset via GET ?reconcile=1, and finalizes with Drive sha256Checksum", async () => {
    vi.spyOn(guards, "requireRoleApi").mockResolvedValue({
      id: "teacher-1",
      role: "TEACHER",
      email: "teacher@example.com",
      name: "Teacher",
    } as never);

    const createAssetSpy = vi.spyOn(prisma.fileAsset, "create").mockResolvedValue({
      id: "asset-hydrated-1",
      category: "VIDEO",
      originalName: "lesson.mp4",
      mimeType: "video/mp4",
      sizeBytes: 262200,
      durationSec: null,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
    } as never);

    const header = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
    const session = createDriveUploadSession({
      userId: "teacher-1",
      category: "VIDEO",
      originalName: "lesson.mp4",
      safeExt: ".mp4",
      mimeType: "video/mp4",
      sizeBytes: 262200,
      folderId: "vid-folder-1",
      uploadUri: "https://upload.invalid/hydrated-1",
      expectedHeaderBytes: header,
      materialMeta: null,
    });

    const persistedPath = path.join(tmpUploadDir, ".drive-sessions", `${session.id}.json`);
    expect(fs.existsSync(persistedPath)).toBe(true);

    // Simulate container restart by clearing the in-memory session map (without deleting disk file)
    const g = globalThis as unknown as { __vibeDriveUploadSessions?: Map<string, unknown> };
    g.__vibeDriveUploadSessions?.clear();

    const hydrated = getDriveUploadSession(session.id);
    expect(hydrated).not.toBeNull();
    expect(hydrated?.hash).toBeNull();

    globalThis.fetch = vi.fn(async (_url, init) => {
      const headers = new Headers(init?.headers);
      if (headers.get("content-range") === "bytes */262200") {
        return new Response(null, {
          status: 308,
          headers: { Range: "bytes=0-262143" },
        });
      }
      return new Response(
        JSON.stringify({
          id: "gdrive-hydrated-id",
          size: "262200",
          mimeType: "video/mp4",
          sha256Checksum: "11223344556677889900aabbccddeeff112233",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const getRes = await getDriveChunkSession(
      new Request(`http://localhost:3000/api/files/drive-upload/${session.id}?reconcile=1`, {
        method: "GET",
      }),
      { params: Promise.resolve({ sessionId: session.id }) },
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("cache-control")).toBe("private, no-store");
    expect(await getRes.json()).toMatchObject({
      sessionId: session.id,
      bytesUploaded: 262144,
      sizeBytes: 262200,
    });

    // Out-of-order PUT returns 409 with expectedOffset
    const mismatchRes = await putDriveChunk(
      new Request(`http://localhost:3000/api/files/drive-upload/${session.id}`, {
        method: "PUT",
        headers: {
          origin: "http://localhost:3000",
          "sec-fetch-site": "same-origin",
          "x-chunk-start": "0",
          "x-chunk-end": "262143",
        },
        body: Buffer.alloc(262144),
      }),
      { params: Promise.resolve({ sessionId: session.id }) },
    );
    expect(mismatchRes.status).toBe(409);
    expect(await mismatchRes.json()).toMatchObject({ expectedOffset: 262144 });

    // Final chunk from reconciled offset succeeds with hash: null using Drive's sha256Checksum
    const tailLen = 262200 - 262144;
    const finalRes = await putDriveChunk(
      new Request(`http://localhost:3000/api/files/drive-upload/${session.id}`, {
        method: "PUT",
        headers: {
          origin: "http://localhost:3000",
          "sec-fetch-site": "same-origin",
          "x-chunk-start": "262144",
          "x-chunk-end": "262199",
          "content-length": String(tailLen),
        },
        body: Buffer.alloc(tailLen, 0x5a),
      }),
      { params: Promise.resolve({ sessionId: session.id }) },
    );

    expect(finalRes.status).toBe(201);
    expect(finalRes.headers.get("cache-control")).toBe("private, no-store");
    expect(createAssetSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          checksum: "11223344556677889900aabbccddeeff",
          storageProvider: "GDRIVE",
          storageKey: "gdrive:gdrive-hydrated-id",
        }),
      }),
    );
    expect(fs.existsSync(persistedPath)).toBe(false);
    deleteDriveUploadSession(session.id);
  });
});
