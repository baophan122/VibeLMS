import path from "node:path";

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

const DOWNLOADER_DOMAIN_PREFIX_RE =
  /^(?:(?:www|en|m|v\d)\.)?(?:ytsave|y2mate|ytmp3|yt1s|yt5s|ssyoutube|savefrom|snapsave|snapinsta|savetube|cobalt|x2download|9xbuddy|dlpanda|tikmate|ssstik|flvto|mp3juices|getfvid|fdown|ytdown|ytdl|tubemate|snapdownloader|viddownloader)\.[a-z]{2,10}[\s._-]+/i;

const GENERIC_DOWNLOADER_DOMAIN_RE =
  /^[a-z0-9-]{3,}\.(?:to|cc|io|me|app|net|is|xyz|biz|online|tools|site|pro)(?=[\s_-]+[^\s_-])/i;

const PLATFORM_MEDIA_PREFIX_RE =
  /^(?:youtube|yt|tiktok|vimeo|facebook|fb|instagram|ig|dailymotion)(?:[\s_-]+(?:media|video|audio|clip|download|shorts))?[\s_-]+/i;

const LEADING_EXPORT_TIMESTAMP_RE =
  /^(?:\d{4}-\d{2}-\d{2}T\d{2}[-:]\d{2}[-:]\d{2}|\d{10,13})[\s_-]+/;

const BRACKETED_ID_RE = /\s*[\[(]([A-Za-z0-9_-]{11})[\])]\s*$/;
const BRACKETED_QUALITY_RE =
  /\s*[\[(](?:2160p|1440p|1080p|720p|480p|360p|240p|144p|4k|8k|fhd|uhd|hd|hq|(?:64|96|128|160|192|256|320)k(?:bps)?)(?:60|50|30|24)?(?:fps)?[\])]\s*$/i;
const TRAILING_TECH_TOKEN_RE =
  /[\s_-]+(?:2160p|1440p|1080p|720p|480p|360p|240p|144p|4k|8k|fhd|uhd|(?:64|96|128|160|192|256|320)k(?:bps)?|h264|x264|h265|hevc|av1|aac|opus)(?:60|50|30|24)?(?:fps)?$/i;
const TRAILING_ZERO_PADDED_INDEX_RE = /[\s_-]+0\d{2,3}$/;

function looksLikeRandomVideoId(token: string): boolean {
  if (!/^[A-Za-z0-9_-]{11}$/.test(token)) return false;
  // Never confuse normal words/numbered words (e.g. "Listening01", "IELTS_Test1") with a random ID
  if (/^[A-Z]?[a-z]+\d*$/.test(token) || /^[A-Z]+\d*$/.test(token)) return false;
  if (/^(?:[A-Z]+\d*|[A-Z]?[a-z]+\d*)(?:[_-](?:[A-Z]+\d*|[A-Z]?[a-z]+\d*|\d+))+$/.test(token)) {
    return false;
  }
  const hasDigit = /\d/.test(token);
  const hasLower = /[a-z]/.test(token);
  const innerUpperCount = (token.slice(1).match(/[A-Z]/g) ?? []).length;
  if (innerUpperCount > 0 && hasLower && (hasDigit || innerUpperCount >= 2)) {
    return true;
  }
  if (/\d[A-Za-z]/.test(token) && /[A-Za-z]\d/.test(token)) {
    return true;
  }
  return false;
}

function stripDownloaderNoise(rawStem: string): { stem: string; hadNoise: boolean } {
  let stem = rawStem.trim();
  let hadDownloaderPrefix = false;
  let hadTechSuffix = false;
  let hadAnyNoise = false;

  // 1. Strip leading downloader site / platform / timestamp / video ID prefixes
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;

    const dlMatch = stem.match(DOWNLOADER_DOMAIN_PREFIX_RE) ?? stem.match(GENERIC_DOWNLOADER_DOMAIN_RE);
    if (dlMatch && dlMatch[0].length < stem.length) {
      stem = stem.slice(dlMatch[0].length).replace(/^[\s_-]+/, "");
      hadDownloaderPrefix = true;
      hadAnyNoise = true;
      changed = true;
    }

    const platMatch = stem.match(PLATFORM_MEDIA_PREFIX_RE);
    if (platMatch && platMatch[0].length < stem.length) {
      stem = stem.slice(platMatch[0].length).replace(/^[\s_-]+/, "");
      hadDownloaderPrefix = true;
      hadAnyNoise = true;
      changed = true;
    }

    const tsMatch = stem.match(LEADING_EXPORT_TIMESTAMP_RE);
    if (tsMatch && tsMatch[0].length < stem.length) {
      stem = stem.slice(tsMatch[0].length).replace(/^[\s_-]+/, "");
      hadAnyNoise = true;
      changed = true;
    }

    if (hadDownloaderPrefix) {
      const idMatch = stem.match(/^([A-Za-z0-9_-]{11})[\s_-]+(.+)$/);
      if (idMatch && looksLikeRandomVideoId(idMatch[1]) && idMatch[2].trim()) {
        stem = idMatch[2].trim();
        hadAnyNoise = true;
        changed = true;
      }
    }

    if (!changed) break;
  }

  // 2. Strip trailing resolution / bitrate / codec / bracketed YouTube IDs
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;

    const bracketId = stem.match(BRACKETED_ID_RE);
    if (bracketId && looksLikeRandomVideoId(bracketId[1])) {
      const candidate = stem.slice(0, stem.length - bracketId[0].length).trim();
      if (candidate) {
        stem = candidate;
        hadAnyNoise = true;
        changed = true;
      }
    }

    const bracketQual = stem.match(BRACKETED_QUALITY_RE);
    if (bracketQual) {
      const candidate = stem.slice(0, stem.length - bracketQual[0].length).trim();
      if (candidate) {
        stem = candidate;
        hadTechSuffix = true;
        hadAnyNoise = true;
        changed = true;
      }
    }

    const techToken = stem.match(TRAILING_TECH_TOKEN_RE);
    if (techToken) {
      const candidate = stem.slice(0, stem.length - techToken[0].length).trim();
      if (candidate) {
        stem = candidate;
        hadTechSuffix = true;
        hadAnyNoise = true;
        changed = true;
      }
    }

    if (hadDownloaderPrefix || hadTechSuffix) {
      const idxToken = stem.match(TRAILING_ZERO_PADDED_INDEX_RE);
      if (idxToken) {
        const candidate = stem.slice(0, stem.length - idxToken[0].length).trim();
        if (candidate) {
          stem = candidate;
          hadAnyNoise = true;
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  return { stem: stem.trim() || rawStem.trim(), hadNoise: hadAnyNoise };
}

function sanitizeFileStemForFs(input: string): string {
  return input
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/\s*[|:/\\]+\s*/g, " - ")
    .replace(/[<>"?*]+/g, "")
    .replace(/(?:\s*-\s*){2,}/g, " - ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s-]+|[.\s-]+$/g, "")
    .slice(0, 120)
    .trim();
}

/**
 * Returns `true` if a raw uploaded filename looks cluttered with downloader domains,
 * video IDs, resolution tags, export timestamps, or long underscore/hyphen soup.
 */
export function isMessyUploadedFileName(fileName: string): boolean {
  const base = path.basename(fileName || "").trim();
  const ext = path.extname(base);
  const rawStem = ext ? base.slice(0, -ext.length) : base;
  if (!rawStem) return false;
  if (stripDownloaderNoise(rawStem).hadNoise) return true;
  const underscoreCount = (rawStem.match(/_/g) ?? []).length;
  const hyphenCount = (rawStem.match(/-/g) ?? []).length;
  if (rawStem.length >= 24 && underscoreCount >= 3) return true;
  if (underscoreCount >= 2 && hyphenCount >= 2) return true;
  return false;
}

/**
 * Produces a clean, cross-platform safe filename while preserving the original extension.
 * When `preferredTitle` is provided (e.g. a Learning Material's title), derives the clean
 * filename from it (e.g. `"Why do we binge watch | BBC Ideas"` -> `"Why do we binge watch - BBC Ideas.mp4"`).
 * Otherwise strips downloader prefixes, video IDs, resolution tags, and separator soup while
 * leaving already-clean filenames (like `"reading-passage.pdf"`) intact.
 */
export function cleanUploadedFileName(
  fileName: string,
  preferredTitle?: string | null,
): string {
  const base = path.basename(fileName || "file").trim();
  const ext = path.extname(base).toLowerCase();
  const rawStem = ext ? base.slice(0, -ext.length) : base;

  const preferred = preferredTitle?.trim();
  if (preferred) {
    const cleanTitleStem = sanitizeFileStemForFs(preferred);
    if (cleanTitleStem) {
      return `${cleanTitleStem}${ext}`;
    }
  }

  const { stem: denoised, hadNoise } = stripDownloaderNoise(rawStem);
  const underscoreCount = (denoised.match(/_/g) ?? []).length;
  const hyphenCount = (denoised.match(/-/g) ?? []).length;
  const hasSeparatorSoup =
    hadNoise ||
    (denoised.length >= 24 && underscoreCount >= 3) ||
    (underscoreCount >= 2 && hyphenCount >= 2) ||
    hyphenCount >= 4;

  const normalizedStem = hasSeparatorSoup
    ? sanitizeFileStemForFs(denoised.replace(/[_-]+/g, " "))
    : sanitizeFileStemForFs(denoised);

  return `${normalizedStem || "file"}${ext}`;
}

/**
 * Returns the cleanified filename for an existing or newly created material:
 * replaces legacy/messy raw filenames with the clean material title + extension,
 * while keeping already-clean filenames as-is.
 */
export function formatMaterialFileName(
  fileName: string,
  materialTitle?: string | null,
): string {
  if (isMessyUploadedFileName(fileName)) {
    return cleanUploadedFileName(fileName, materialTitle);
  }
  return cleanUploadedFileName(fileName);
}

export function stripFileExtension(fileName: string): string {
  const base = path.basename(fileName || "").trim();
  const ext = path.extname(base);
  const rawStem = ext ? base.slice(0, -ext.length) : base;
  const { stem } = stripDownloaderNoise(rawStem);
  return stem.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Untitled Material";
}
