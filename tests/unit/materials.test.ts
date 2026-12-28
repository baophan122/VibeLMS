import { describe, expect, it } from "vitest";
import {
  detectMaterialKind,
  formatFileSize,
  stripFileExtension,
} from "../../src/lib/materials/helpers";
import { validateUploadFile } from "../../src/lib/storage/validation";

describe("materials helpers", () => {
  it("detects document, photo, audio, and video kinds from extension and MIME", () => {
    expect(detectMaterialKind("handout.pdf")).toBe("DOCUMENT");
    expect(detectMaterialKind("slides.pptx")).toBe("DOCUMENT");
    expect(detectMaterialKind("scores.xlsx")).toBe("DOCUMENT");
    expect(detectMaterialKind("diagram.png")).toBe("IMAGE");
    expect(detectMaterialKind("anim.gif")).toBe("IMAGE");
    expect(detectMaterialKind("listening.mp3")).toBe("AUDIO");
    expect(detectMaterialKind("lesson.mp4")).toBe("VIDEO");
    expect(detectMaterialKind("clip.mov")).toBe("VIDEO");
    expect(detectMaterialKind("voice.webm", "audio/webm;codecs=opus")).toBe("AUDIO");
    expect(detectMaterialKind("screen.webm", "video/webm")).toBe("VIDEO");
    expect(detectMaterialKind("malware.exe")).toBeNull();
  });

  it("formats byte sizes and strips file extensions cleanly", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(stripFileExtension("IELTS_Task-2_Guide.pdf")).toBe("IELTS Task 2 Guide");
  });
});

describe("validateUploadFile for materials & dynamic max size", () => {
  it("accepts valid MP4 and GIF headers and rejects mismatched bytes", () => {
    const mp4 = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    expect(validateUploadFile("VIDEO", "lesson.mp4", "video/mp4", mp4, 30 * 1024 * 1024).ok).toBe(true);

    const gif = Buffer.from("GIF89a\x01\x00\x01\x00", "binary");
    expect(validateUploadFile("IMAGE", "sample.gif", "image/gif", gif, 30 * 1024 * 1024).ok).toBe(true);

    const fakeMp4 = Buffer.from("not a video file");
    expect(validateUploadFile("VIDEO", "fake.mp4", "video/mp4", fakeMp4, 30 * 1024 * 1024).ok).toBe(false);
  });

  it("enforces admin-configured maxBytesOverride strictly", () => {
    const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(1024 * 1024 + 50)]);
    const reject = validateUploadFile("DOCUMENT", "big.pdf", "application/pdf", pdf, 1024 * 1024);
    expect(reject.ok).toBe(false);
    expect(reject.error).toContain("1 MB");
  });
});
