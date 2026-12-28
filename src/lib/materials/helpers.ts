import path from "node:path";

export const MATERIALS_MAX_MB = 30;
export const MATERIALS_MAX_BYTES = MATERIALS_MAX_MB * 1024 * 1024;

export type MaterialKind = "DOCUMENT" | "IMAGE" | "AUDIO" | "VIDEO";

const MATERIAL_EXT_TO_KIND: Record<string, MaterialKind> = {
  ".pdf": "DOCUMENT",
  ".docx": "DOCUMENT",
  ".pptx": "DOCUMENT",
  ".xlsx": "DOCUMENT",
  ".txt": "DOCUMENT",
  ".png": "IMAGE",
  ".jpg": "IMAGE",
  ".jpeg": "IMAGE",
  ".webp": "IMAGE",
  ".gif": "IMAGE",
  ".mp3": "AUDIO",
  ".wav": "AUDIO",
  ".m4a": "AUDIO",
  ".ogg": "AUDIO",
  ".mp4": "VIDEO",
  ".mov": "VIDEO",
};

export const MATERIAL_ACCEPT_ATTR =
  ".pdf,.docx,.pptx,.xlsx,.txt,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.ogg,.webm,.mp4,.mov";

/**
 * Infers the LearningMaterial kind ("DOCUMENT" | "IMAGE" | "AUDIO" | "VIDEO")
 * strictly from allowed extensions (disambiguating .webm via MIME type).
 */
export function detectMaterialKind(fileName: string, mimeType?: string): MaterialKind | null {
  const ext = path.extname(fileName || "").toLowerCase();
  const baseMime = (mimeType || "").split(";")[0].trim().toLowerCase();

  if (ext === ".webm") {
    if (baseMime.startsWith("audio/")) return "AUDIO";
    return "VIDEO";
  }

  return MATERIAL_EXT_TO_KIND[ext] ?? null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 1 : 1)} MB`;
}

export function stripFileExtension(fileName: string): string {
  const base = path.basename(fileName || "").trim();
  const ext = path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  return stem.replace(/[_-]+/g, " ").trim().slice(0, 120) || "Untitled Material";
}
