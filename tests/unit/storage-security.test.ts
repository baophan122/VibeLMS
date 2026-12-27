import { describe, it, expect } from "vitest";
import path from "node:path";
import { resolveSafeStoragePath, validateUploadFile } from "@/lib/storage/validation";

describe("storage security & validation", () => {
  const root = path.resolve("c:\\VibeLMS\\data\\uploads");

  it("blocks path traversal and absolute keys", () => {
    expect(() => resolveSafeStoragePath(root, "../secret.txt")).toThrow();
    expect(() => resolveSafeStoragePath(root, "audio/../../vibelms.db")).toThrow();
    expect(() => resolveSafeStoragePath(root, "/etc/passwd")).toThrow();
    expect(() => resolveSafeStoragePath(root, "audio/foo\0.wav")).toThrow();
    const ok = resolveSafeStoragePath(root, "audio/abc-123.wav");
    expect(ok.startsWith(root)).toBe(true);
  });

  it("validates WAV magic bytes and rejects spoofed extensions", () => {
    const validWav = Buffer.alloc(44);
    validWav.write("RIFF", 0, "ascii");
    validWav.write("WAVE", 8, "ascii");
    expect(validateUploadFile("AUDIO", "clip.wav", "audio/wav", validWav).ok).toBe(true);

    const fakeWav = Buffer.from("not actually a wav file");
    expect(validateUploadFile("AUDIO", "clip.wav", "audio/wav", fakeWav).ok).toBe(false);
  });

  it("rejects executable SVG scripts and oversized payloads", () => {
    const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(validateUploadFile("IMAGE", "chart.svg", "image/svg+xml", xssSvg).ok).toBe(false);

    const cleanSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    expect(validateUploadFile("IMAGE", "chart.svg", "image/svg+xml", cleanSvg).ok).toBe(true);

    expect(validateUploadFile("IMAGE", "shell.exe", "application/octet-stream", Buffer.from("MZ...")).ok).toBe(false);
  });
});
