import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  getCachedOptimizedPdfPreviewPath,
  getOptimizedPdfPreviewPath,
  getPreviewPdfPath,
  isOfficeConvertibleDocument,
  isOptimizableLargePdf,
  isPdfDocument,
} from "@/lib/storage/document-preview";

describe("Document preview helpers", () => {
  it("detects Office documents eligible for PDF conversion by extension or MIME", () => {
    expect(isOfficeConvertibleDocument("lesson-slides.pptx", "")).toBe(true);
    expect(isOfficeConvertibleDocument("worksheet.docx", "")).toBe(true);
    expect(isOfficeConvertibleDocument("grades.xlsx", "")).toBe(true);
    expect(
      isOfficeConvertibleDocument(
        "upload",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ),
    ).toBe(true);
    expect(isOfficeConvertibleDocument("handout.pdf", "application/pdf")).toBe(false);
    expect(isOfficeConvertibleDocument("photo.png", "image/png")).toBe(false);
    expect(isOfficeConvertibleDocument("notes.txt", "text/plain")).toBe(false);
  });

  it("sanitizes preview cache file paths against traversal", () => {
    const p = getPreviewPdfPath("../evil/id_123", "../../bad?fp");
    expect(p.endsWith("evilid_123-badfp.pdf")).toBe(true);
    expect(p.includes("..")).toBe(false);

    const opt = getOptimizedPdfPreviewPath("../evil/id_123", "../../bad?fp");
    expect(opt.endsWith("evilid_123-badfp-opt.pdf")).toBe(true);
    expect(opt.includes("..")).toBe(false);
  });

  it("identifies PDFs and selects large/Drive PDFs for background optimization", () => {
    expect(isPdfDocument("book.pdf", "")).toBe(true);
    expect(isPdfDocument("blob", "application/pdf")).toBe(true);
    expect(isPdfDocument("slides.pptx", "application/vnd.ms-powerpoint")).toBe(false);

    // Small local PDF stays un-duplicated
    expect(
      isOptimizableLargePdf({
        originalName: "quiz.pdf",
        mimeType: "application/pdf",
        sizeBytes: 3 * 1024 * 1024,
        storageProvider: "LOCAL",
      }),
    ).toBe(false);

    // Large local PDF (>= 15 MB) qualifies
    expect(
      isOptimizableLargePdf({
        originalName: "textbook.pdf",
        mimeType: "application/pdf",
        sizeBytes: 25 * 1024 * 1024,
        storageProvider: "LOCAL",
      }),
    ).toBe(true);

    // Google Drive textbook PDF qualifies (even below 15 MB threshold, down to 5 MB)
    expect(
      isOptimizableLargePdf({
        originalName: "speakout.pdf",
        mimeType: "application/pdf",
        sizeBytes: 159 * 1024 * 1024,
        storageProvider: "GDRIVE",
      }),
    ).toBe(true);

    // Exceeding 300 MB safety ceiling is skipped
    expect(
      isOptimizableLargePdf({
        originalName: "huge.pdf",
        mimeType: "application/pdf",
        sizeBytes: 350 * 1024 * 1024,
        storageProvider: "GDRIVE",
      }),
    ).toBe(false);
  });

  it("detects cached optimized PDF previews on disk cleanly", async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-pdf-opt-test-"));
    const prevUploadDir = process.env.UPLOAD_DIR;
    process.env.UPLOAD_DIR = tmpDir;
    try {
      const asset = { id: "file_opt_1", checksum: "abc123", sizeBytes: 50_000_000 };
      expect(await getCachedOptimizedPdfPreviewPath(asset)).toBeNull();

      const targetPath = getOptimizedPdfPreviewPath(asset.id, asset.checksum);
      await fsp.mkdir(path.dirname(targetPath), { recursive: true });
      await fsp.writeFile(targetPath, Buffer.from("%PDF-1.5\n%%EOF\n"));

      expect(await getCachedOptimizedPdfPreviewPath(asset)).toBe(targetPath);
    } finally {
      if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR;
      else process.env.UPLOAD_DIR = prevUploadDir;
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
