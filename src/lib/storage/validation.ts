import path from "node:path";
import type { FileCategory } from "./types";

const MB = 1024 * 1024;

export const FILE_CATEGORY_RULES: Record<
  FileCategory,
  {
    maxBytes: number;
    subdir: string;
    allowedMime: ReadonlySet<string>;
    allowedExt: ReadonlySet<string>;
  }
> = {
  AUDIO: {
    maxBytes: 50 * MB,
    subdir: "audio",
    allowedMime: new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/ogg", "audio/webm"]),
    allowedExt: new Set([".mp3", ".wav", ".m4a", ".ogg", ".webm"]),
  },
  SPEAKING_RECORDING: {
    maxBytes: 25 * MB,
    subdir: "speaking",
    allowedMime: new Set(["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/x-m4a", "video/webm"]),
    allowedExt: new Set([".webm", ".ogg", ".m4a", ".mp3", ".wav"]),
  },
  VIDEO: {
    maxBytes: 30 * MB,
    subdir: "videos",
    allowedMime: new Set(["video/mp4", "video/webm", "video/quicktime"]),
    allowedExt: new Set([".mp4", ".webm", ".mov"]),
  },
  IMAGE: {
    maxBytes: 30 * MB,
    subdir: "images",
    allowedMime: new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"]),
    allowedExt: new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]),
  },
  DOCUMENT: {
    maxBytes: 30 * MB,
    subdir: "documents",
    allowedMime: new Set([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain",
    ]),
    allowedExt: new Set([".pdf", ".docx", ".pptx", ".xlsx", ".txt"]),
  },
  CORRECTED_FILE: {
    maxBytes: 20 * MB,
    subdir: "documents",
    allowedMime: new Set([
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "image/png",
      "image/jpeg",
      "text/plain",
    ]),
    allowedExt: new Set([".pdf", ".docx", ".png", ".jpg", ".jpeg", ".txt"]),
  },
};

export interface ValidationResult {
  ok: boolean;
  error?: string;
  safeExt?: string;
  normalizedMime?: string;
}

function matchesMagicBytes(ext: string, buf: Buffer): boolean {
  if (buf.length < 4) return false;
  switch (ext) {
    case ".png":
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case ".jpg":
    case ".jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case ".webp":
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case ".gif": {
      if (buf.length < 6) return false;
      const sig = buf.subarray(0, 6).toString("ascii");
      return sig === "GIF87a" || sig === "GIF89a";
    }
    case ".pdf":
      return buf.subarray(0, 4).toString("ascii") === "%PDF";
    case ".wav":
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WAVE"
      );
    case ".ogg":
      return buf.subarray(0, 4).toString("ascii") === "OggS";
    case ".webm":
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    case ".mp3":
      return (
        buf.subarray(0, 3).toString("ascii") === "ID3" ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case ".docx":
    case ".pptx":
    case ".xlsx":
      return buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
    case ".m4a":
    case ".mp4":
      return buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp";
    case ".mov": {
      if (buf.length < 8) return false;
      const atom = buf.subarray(4, 8).toString("ascii");
      return atom === "ftyp" || atom === "moov" || atom === "wide" || atom === "mdat";
    }
    case ".svg": {
      const head = buf.subarray(0, 256).toString("utf8").trimStart().toLowerCase();
      // Reject scripts, event handlers, XML entities, dangerous URIs, embedded HTML/objects,
      // and <use>/<set>/<animate*> href/xlink:href/event-animation vectors in uploaded SVGs
      const full = buf.toString("utf8").toLowerCase();
      const hasUnsafeContent =
        /<(?:script|foreignobject|iframe|object|embed|applet|meta|link|base|handler|listener)\b/.test(
          full,
        ) ||
        /<!entity\b/.test(full) ||
        /&#/.test(full) ||
        /\bon[a-z]+\s*=/.test(full) ||
        /javascript\s*:|vbscript\s*:|data\s*:\s*(?:text\/html|image\/svg\+xml)/.test(full) ||
        /<(?:use|set|animate[a-z]*)\b[^>]*\b(?:(?:xlink\s*:\s*)?href\s*=|attributename\s*=\s*["']?\s*(?:(?:xlink\s*:\s*)?href\b|on[a-z]+))/.test(
          full,
        );
      return (head.startsWith("<svg") || head.startsWith("<?xml")) && !hasUnsafeContent;
    }
    case ".txt":
      return true;
    default:
      return false;
  }
}

export function validateUploadHeader(
  category: FileCategory,
  originalName: string,
  mimeType: string,
  headerBuffer: Buffer,
  sizeBytes: number,
  maxBytesOverride?: number,
  options?: { allowSvg?: boolean },
): ValidationResult {
  const rule = FILE_CATEGORY_RULES[category];
  if (!rule) return { ok: false, error: "Unsupported file category" };

  if (sizeBytes <= 0) return { ok: false, error: "File is empty" };
  const limitBytes = maxBytesOverride && maxBytesOverride > 0 ? maxBytesOverride : rule.maxBytes;
  if (sizeBytes > limitBytes) {
    return {
      ok: false,
      error: `File exceeds maximum size of ${Math.round(limitBytes / MB)} MB`,
    };
  }

  const cleanName = path.basename(originalName || "upload");
  const ext = path.extname(cleanName).toLowerCase();
  if (!rule.allowedExt.has(ext) || (ext === ".svg" && options?.allowSvg === false)) {
    return {
      ok: false,
      error: `File extension ${ext || "(none)"} is not permitted for ${category}`,
    };
  }

  // Strip codec suffixes such as "audio/webm;codecs=opus"
  const baseMime = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (baseMime && !rule.allowedMime.has(baseMime) && baseMime !== "application/octet-stream") {
    return {
      ok: false,
      error: `MIME type ${baseMime} is not permitted for ${category}`,
    };
  }

  if (!matchesMagicBytes(ext, headerBuffer)) {
    return {
      ok: false,
      error: `File contents do not match expected format for ${ext}`,
    };
  }

  return {
    ok: true,
    safeExt: ext,
    normalizedMime: inferMimeFromExt(ext, category),
  };
}

export function validateUploadFile(
  category: FileCategory,
  originalName: string,
  mimeType: string,
  buffer: Buffer,
  maxBytesOverride?: number,
  options?: { allowSvg?: boolean },
): ValidationResult {
  return validateUploadHeader(
    category,
    originalName,
    mimeType,
    buffer,
    buffer.length,
    maxBytesOverride,
    options,
  );
}

export function inferMimeFromExt(ext: string, category?: FileCategory): string {
  switch (ext.toLowerCase()) {
    case ".mp3": return "audio/mpeg";
    case ".wav": return "audio/wav";
    case ".m4a": return "audio/mp4";
    case ".ogg": return "audio/ogg";
    case ".webm": return category === "VIDEO" ? "video/webm" : "audio/webm";
    case ".mp4": return "video/mp4";
    case ".mov": return "video/quicktime";
    case ".png": return "image/png";
    case ".jpg":
    case ".jpeg": return "image/jpeg";
    case ".webp": return "image/webp";
    case ".gif": return "image/gif";
    case ".svg": return "image/svg+xml";
    case ".pdf": return "application/pdf";
    case ".docx": return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case ".pptx": return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case ".xlsx": return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    default: return "text/plain; charset=utf-8";
  }
}

/**
 * Ensures storageKey cannot escape rootDir via traversal segments or absolute paths.
 */
export function resolveSafeStoragePath(rootDir: string, storageKey: string): string {
  if (!storageKey || storageKey.includes("\0")) {
    throw new Error("Invalid storage key");
  }
  const normalizedKey = storageKey.replace(/\\/g, "/");
  if (normalizedKey.startsWith("/") || normalizedKey.includes("..")) {
    throw new Error("Path traversal detected");
  }
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(resolvedRoot, normalizedKey);
  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    throw new Error("Path traversal detected");
  }
  return resolvedTarget;
}
