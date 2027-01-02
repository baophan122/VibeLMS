export type LearnFormat = "mcq" | "typed" | "example";
export type LearnRating = 1 | 2 | 3 | 4;

export interface LearnFormatMeta {
  definition?: string;
}

const EXAMPLE_MARKER_RE =
  /(\be\.g\.|\bfor example\b|\bexample\s*:|\bex\s*:|\bvd\s*:|\bví dụ\s*:|"[^"]{10,}"|“[^”]{10,}”)/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTermPattern(term: string): RegExp | null {
  const clean = term.trim();
  if (!clean) return null;
  const LB = "(?<![\\p{L}\\p{N}])";
  const LA = "(?![\\p{L}\\p{N}])";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    const word = parts[0];
    const base = escapeRegex(word);
    const hasTrailingPunct = /[^\p{L}\p{N}]$/u.test(word);
    if (word.length < 3 || hasTrailingPunct) {
      return new RegExp(`${LB}${base}${LA}`, "giu");
    }
    // Match exact word and common simple suffixes (e.g. mitigate -> mitigates/mitigated/mitigating)
    const stem =
      word.length >= 5 && /e$/i.test(word) ? escapeRegex(word.slice(0, -1)) : null;
    if (stem) {
      return new RegExp(`${LB}(?:${base}(?:s|d)?|${stem}(?:es|ed|ing))${LA}`, "giu");
    }
    return new RegExp(`${LB}${base}(?:s|es|ed|ing)?${LA}`, "giu");
  }
  return new RegExp(`${LB}${parts.map(escapeRegex).join("\\s+")}${LA}`, "giu");
}

/**
 * Returns true if a definition contains inline usage examples (e.g. "e.g.", quotes, "example:").
 */
export function hasInlineExample(definition: string): boolean {
  return EXAMPLE_MARKER_RE.test(definition);
}

/**
 * Returns true when the definition itself contains the target term (or a close inflected form).
 */
export function definitionContainsTerm(definition: string, term: string): boolean {
  const re = buildTermPattern(term);
  if (!re) return false;
  return re.test(definition);
}

/**
 * Masks the target term inside a definition (especially useful when definitions include examples)
 * so learners recall the word instead of copying it straight from the prompt.
 */
export function maskTermInDefinition(
  definition: string,
  term: string,
): { text: string; masked: boolean } {
  const re = buildTermPattern(term);
  if (!re) return { text: definition, masked: false };
  let masked = false;
  const text = definition.replace(re, () => {
    masked = true;
    return "_____";
  });
  return { text, masked };
}

/**
 * Chooses the adaptive Learn Mode prompt format:
 * - Single-card deck: always Typed Recall
 * - Missed earlier in this session: step back down to Multiple Choice
 * - Brand-new card (reps === 0): introduce with Multiple Choice
 * - Reviewed card (reps >= 1): graduate to Typed Recall unless the definition
 *   is very long with inline examples/multiple sentences (stay on MCQ for clarity).
 */
export function chooseLearnFormat(
  reps: number,
  wasMissedInSession: boolean,
  totalDeckCards: number,
  meta?: LearnFormatMeta,
): LearnFormat {
  if (totalDeckCards < 2) return "typed";
  if (wasMissedInSession || reps === 0) return "mcq";
  if (meta?.definition) {
    const def = meta.definition.trim();
    const cleaned = def.replace(/\b(?:e\.g|i\.e|etc|vs|cf)\./gi, "");
    const sentenceCount = cleaned.split(/[.!?]+/).filter((s) => s.trim().length > 0).length;
    if (hasInlineExample(def) && (def.length > 180 || sentenceCount >= 3)) {
      return "mcq";
    }
  }
  return "typed";
}

/**
 * Automatically converts a Learn Mode answer + response time into an SRS rating (1–4).
 *
 * - Incorrect -> 1 (Again)
 * - Multiple Choice correct -> 2 (Hard) if > 10s, else 3 (Good)
 * - Typed Recall correct -> 2 (Hard) if > 15s, 4 (Easy) if fast (<= 6s) on a review card, else 3 (Good)
 */
export function computeLearnRating(params: {
  correct: boolean;
  format: LearnFormat;
  responseMs: number;
  reps: number;
}): LearnRating {
  if (!params.correct) return 1;
  const ms = Math.max(0, params.responseMs);

  if (params.format === "mcq") {
    return ms > 10_000 ? 2 : 3;
  }

  if (params.format === "example") {
    if (ms > 45_000) return 2;
    if (params.reps >= 1 && ms <= 20_000) return 4;
    return 3;
  }

  if (ms > 15_000) return 2;
  if (params.reps >= 1 && ms <= 6_000) return 4;
  return 3;
}

/**
 * Lightweight, dependency-free interval formatter for client feedback banners.
 */
export function formatReviewInterval(
  dueAtIso: string,
  locale: "en" | "vi",
  nowMs: number = Date.now(),
): string {
  const dueMs = new Date(dueAtIso).getTime();
  if (Number.isNaN(dueMs)) return "";
  const diffMin = Math.max(1, Math.round((dueMs - nowMs) / 60_000));
  if (diffMin < 60) {
    return locale === "vi" ? `${diffMin} phút` : `${diffMin}m`;
  }
  const diffHr = diffMin / 60;
  if (diffHr < 23.5) {
    const hrs = Math.round(diffHr);
    return locale === "vi" ? `${hrs} giờ` : `${hrs}h`;
  }
  const diffDays = diffHr / 24;
  if (diffDays < 30) {
    const days = Math.max(1, Math.round(diffDays));
    return locale === "vi" ? `${days} ngày` : `${days}d`;
  }
  const diffMo = diffDays / 30;
  if (diffMo < 12) {
    const label = diffMo.toFixed(diffMo < 3 ? 1 : 0);
    return locale === "vi" ? `${label} tháng` : `${label}mo`;
  }
  const yrs = (diffDays / 365).toFixed(1);
  return locale === "vi" ? `${yrs} năm` : `${yrs}y`;
}
