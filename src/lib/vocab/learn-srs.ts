export type LearnFormat = "mcq" | "typed";
export type LearnRating = 1 | 2 | 3 | 4;

/**
 * Chooses the adaptive Learn Mode prompt format:
 * - Missed earlier in this session: step back down to Multiple Choice
 * - Brand-new card (reps === 0): introduce with Multiple Choice
 * - Previously reviewed card (reps >= 1): graduate to Typed Recall
 */
export function chooseLearnFormat(
  reps: number,
  wasMissedInSession: boolean,
  totalDeckCards: number,
): LearnFormat {
  if (totalDeckCards < 2) return "typed";
  if (wasMissedInSession || reps === 0) return "mcq";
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
