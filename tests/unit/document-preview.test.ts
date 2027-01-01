import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  getPreviewPdfPath,
  isOfficeConvertibleDocument,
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
  });
});
