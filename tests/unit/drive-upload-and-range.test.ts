import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  parseDrive308RangeEnd,
  parseSingleByteRange,
} from "@/lib/storage/gdrive";
import { uploadFileToDriveChunked } from "@/lib/media/client-upload";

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
});
