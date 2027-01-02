import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  DocumentPreviewError,
  getCachedOptimizedPdfPreviewPath,
  getOptimizedPdfPreviewPath,
  getOrCreateOfficePdfPreview,
  getPreviewPdfPath,
  isOfficeConvertibleDocument,
  isOptimizableLargePdf,
  isPdfDocument,
} from "@/lib/storage/document-preview";
import { fileStorage } from "@/lib/storage/local";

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

  it("streams Gotenberg PDF responses to disk and validates %PDF magic bytes atomically", async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-gotenberg-test-"));
    const prevUploadDir = process.env.UPLOAD_DIR;
    const prevGotenberg = process.env.GOTENBERG_URL;
    process.env.UPLOAD_DIR = tmpDir;
    process.env.GOTENBERG_URL = "http://gotenberg.local:3000";

    const docPath = path.join(tmpDir, "source.docx");
    await fsp.writeFile(docPath, Buffer.from("PK\x03\x04dummy-docx-content"));
    const getAbsSpy = vi.spyOn(fileStorage, "getAbsolutePath").mockReturnValue(docPath);

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      // 1. Valid PDF stream is written atomically with no leftover .tmp files
      fetchSpy.mockResolvedValueOnce(
        new Response(Buffer.from("%PDF-1.5\n%sample-stream\n%%EOF\n"), {
          status: 200,
          headers: { "Content-Type": "application/pdf" },
        }),
      );
      const cachedPath = await getOrCreateOfficePdfPreview({
        id: "doc_stream_ok",
        originalName: "slides.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: 1024,
        checksum: "chk1",
        storageProvider: "LOCAL",
        storageKey: "documents/source.docx",
      });
      const saved = await fsp.readFile(cachedPath, "ascii");
      expect(saved.startsWith("%PDF-1.5")).toBe(true);
      const entries = await fsp.readdir(path.dirname(cachedPath));
      expect(entries.some((e) => e.endsWith(".tmp"))).toBe(false);

      // 2. Non-PDF response is rejected and temp file is removed
      fetchSpy.mockResolvedValueOnce(
        new Response(Buffer.from("<html>error page</html>"), { status: 200 }),
      );
      await expect(
        getOrCreateOfficePdfPreview({
          id: "doc_stream_bad",
          originalName: "slides.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          sizeBytes: 1024,
          checksum: "chk2",
          storageProvider: "LOCAL",
          storageKey: "documents/source.docx",
        }),
      ).rejects.toMatchObject({ status: 502, code: "CONVERSION_FAILED" } satisfies Partial<DocumentPreviewError>);
      const entriesAfter = await fsp.readdir(path.dirname(cachedPath));
      expect(entriesAfter.some((e) => e.endsWith(".tmp"))).toBe(false);
    } finally {
      fetchSpy.mockRestore();
      getAbsSpy.mockRestore();
      if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR;
      else process.env.UPLOAD_DIR = prevUploadDir;
      if (prevGotenberg === undefined) delete process.env.GOTENBERG_URL;
      else process.env.GOTENBERG_URL = prevGotenberg;
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
