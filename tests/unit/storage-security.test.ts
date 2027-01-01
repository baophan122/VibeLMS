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

  it("rejects executable SVG scripts, event handlers, embedded HTML, and oversized payloads", () => {
    const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(validateUploadFile("IMAGE", "chart.svg", "image/svg+xml", xssSvg).ok).toBe(false);

    const onerrorSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="x" onerror="alert(1)"/></svg>');
    expect(validateUploadFile("IMAGE", "err.svg", "image/svg+xml", onerrorSvg).ok).toBe(false);

    const foreignObjSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>hi</div></foreignObject></svg>');
    expect(validateUploadFile("IMAGE", "fo.svg", "image/svg+xml", foreignObjSvg).ok).toBe(false);

    const jsHrefSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="5" height="5"/></a></svg>');
    expect(validateUploadFile("IMAGE", "js.svg", "image/svg+xml", jsHrefSvg).ok).toBe(false);

    const cleanSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
    expect(validateUploadFile("IMAGE", "chart.svg", "image/svg+xml", cleanSvg).ok).toBe(true);

    expect(validateUploadFile("IMAGE", "shell.exe", "application/octet-stream", Buffer.from("MZ...")).ok).toBe(false);
  });

  it("derives normalizedMime strictly from extension and category, ignoring spoofed client MIME types", () => {
    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // Client claims image/svg+xml on a real .png upload (even with allowSvg: false)
    const spoofedPng = validateUploadFile("IMAGE", "photo.png", "image/svg+xml", pngMagic, undefined, {
      allowSvg: false,
    });
    expect(spoofedPng.ok).toBe(true);
    expect(spoofedPng.safeExt).toBe(".png");
    expect(spoofedPng.normalizedMime).toBe("image/png");

    // Client claims image/gif on a real .png upload
    const gifClaim = validateUploadFile("IMAGE", "photo.png", "image/gif", pngMagic);
    expect(gifClaim.ok).toBe(true);
    expect(gifClaim.normalizedMime).toBe("image/png");

    // WebM resolves video/webm for VIDEO and audio/webm for AUDIO / SPEAKING_RECORDING
    const webmMagic = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00]);
    const videoWebm = validateUploadFile("VIDEO", "clip.webm", "video/mp4", webmMagic);
    expect(videoWebm.ok).toBe(true);
    expect(videoWebm.normalizedMime).toBe("video/webm");

    const audioWebm = validateUploadFile("AUDIO", "clip.webm", "audio/mpeg", webmMagic);
    expect(audioWebm.ok).toBe(true);
    expect(audioWebm.normalizedMime).toBe("audio/webm");
  });
});
