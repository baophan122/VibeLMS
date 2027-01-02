import type { TranscriptSegment, TranscriptWord } from "./segments";

export interface SpeakingFluencyMetrics {
  wordCount: number;
  uniqueWordCount: number;
  lexicalDiversityPct: number | null;
  speakingDurationSec: number | null;
  wordsPerMinute: number | null;
  paceBand: "slow" | "steady" | "fast" | null;
  longPauseCount: number;
  longestPauseSec: number | null;
  fillerCount: number;
  fillerItems: Array<{ phrase: string; count: number }>;
}

const SINGLE_FILLER_RE = /^(um+|uh+|uhm+|er+|erm+|ah+|hmm+)$/i;
const MULTI_WORD_FILLERS: ReadonlyArray<readonly [string, string]> = [
  ["you", "know"],
  ["i", "mean"],
  ["sort", "of"],
  ["kind", "of"],
];
const SINGLE_DISCOURSE_FILLERS = new Set(["basically", "actually", "literally"]);
const LONG_PAUSE_THRESHOLD_SEC = 1.0;

function normalizeWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "");
}

/**
 * Computes objective IELTS/Communication speaking fluency diagnostics from a
 * transcribed Speaking recording's segments & word-level timestamps.
 */
export function computeSpeakingFluencyMetrics(
  segments: TranscriptSegment[],
  durationSec?: number | null,
): SpeakingFluencyMetrics {
  const orderedSegments = [...segments].sort(
    (a, b) => a.start - b.start || a.index - b.index,
  );

  // Build normalizedTokens per-segment in chronological order so teacher-edited
  // wordless segments are never dropped alongside untouched word-timed segments.
  const normalizedTokens: string[] = [];
  const segmentCleanWords: Array<TranscriptWord[] | null> = [];

  for (const seg of orderedSegments) {
    if (seg.words && seg.words.length > 0) {
      const cleanWords = seg.words.filter((w) => w.text.trim().length > 0);
      if (cleanWords.length > 0) {
        segmentCleanWords.push(cleanWords);
        for (const w of cleanWords) {
          const norm = normalizeWord(w.text);
          if (norm) normalizedTokens.push(norm);
        }
        continue;
      }
    }
    segmentCleanWords.push(null);
    if (seg.text.trim()) {
      for (const rawTok of seg.text.trim().split(/\s+/)) {
        const norm = normalizeWord(rawTok);
        if (norm) normalizedTokens.push(norm);
      }
    }
  }

  const wordCount = normalizedTokens.length;
  const uniqueSet = new Set(normalizedTokens);
  const uniqueWordCount = uniqueSet.size;
  const lexicalDiversityPct =
    wordCount >= 5 ? Math.min(100, Math.round((uniqueWordCount / wordCount) * 100)) : null;

  // Estimate active duration: prefer known audio duration, else span across all segments
  let effectiveDurSec: number | null =
    typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0
      ? Math.round(durationSec * 10) / 10
      : null;

  if (effectiveDurSec === null && orderedSegments.length > 0) {
    let minStart = Number.POSITIVE_INFINITY;
    let maxEnd = Number.NEGATIVE_INFINITY;
    for (let s = 0; s < orderedSegments.length; s++) {
      const words = segmentCleanWords[s];
      const segStart = words ? words[0].start : orderedSegments[s].start;
      const segEnd = words ? words[words.length - 1].end : orderedSegments[s].end;
      if (Number.isFinite(segStart) && segStart < minStart) minStart = segStart;
      if (Number.isFinite(segEnd) && segEnd > maxEnd) maxEnd = segEnd;
    }
    if (Number.isFinite(minStart) && Number.isFinite(maxEnd)) {
      const span = maxEnd - minStart;
      if (span > 0.5) effectiveDurSec = Math.round(span * 10) / 10;
    }
  }

  const wordsPerMinute =
    effectiveDurSec && effectiveDurSec >= 3 && wordCount >= 5
      ? Math.round(wordCount / (effectiveDurSec / 60))
      : null;

  let paceBand: "slow" | "steady" | "fast" | null = null;
  if (wordsPerMinute !== null) {
    if (wordsPerMinute < 105) paceBand = "slow";
    else if (wordsPerMinute <= 160) paceBand = "steady";
    else paceBand = "fast";
  }

  // Pause analysis: measure inter-word gaps only within segments that have words,
  // and inter-segment gaps only between consecutive adjacent segments (never bridging
  // across an intermediate teacher-edited wordless segment).
  let longPauseCount = 0;
  let longestPause = 0;
  const recordGap = (gap: number) => {
    if (!Number.isFinite(gap) || gap <= 0) return;
    if (gap > longestPause) longestPause = gap;
    if (gap >= LONG_PAUSE_THRESHOLD_SEC) {
      longPauseCount++;
    }
  };

  for (let s = 0; s < orderedSegments.length; s++) {
    const words = segmentCleanWords[s];
    if (words && words.length >= 2) {
      for (let i = 1; i < words.length; i++) {
        recordGap(words[i].start - words[i - 1].end);
      }
    }
    if (s > 0) {
      const prevWords = segmentCleanWords[s - 1];
      const prevEnd = prevWords ? prevWords[prevWords.length - 1].end : orderedSegments[s - 1].end;
      const curStart = words ? words[0].start : orderedSegments[s].start;
      recordGap(curStart - prevEnd);
    }
  }
  const longestPauseSec =
    longestPause >= 0.3 ? Math.round(longestPause * 10) / 10 : null;

  // Filler & hesitation count
  const fillerMap = new Map<string, number>();
  const bumpFiller = (phrase: string) => {
    fillerMap.set(phrase, (fillerMap.get(phrase) ?? 0) + 1);
  };

  for (let i = 0; i < normalizedTokens.length; i++) {
    const tok = normalizedTokens[i];
    const next = normalizedTokens[i + 1];

    let matchedMulti = false;
    if (next) {
      for (const [a, b] of MULTI_WORD_FILLERS) {
        if (tok === a && next === b) {
          bumpFiller(`${a} ${b}`);
          i++;
          matchedMulti = true;
          break;
        }
      }
    }
    if (matchedMulti) continue;

    if (SINGLE_FILLER_RE.test(tok)) {
      bumpFiller(tok);
    } else if (SINGLE_DISCOURSE_FILLERS.has(tok)) {
      bumpFiller(tok);
    } else if (tok === "like" && next === "like") {
      bumpFiller("like");
      i++;
    }
  }

  const fillerItems = Array.from(fillerMap.entries())
    .map(([phrase, count]) => ({ phrase, count }))
    .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase));

  const fillerCount = fillerItems.reduce((sum, item) => sum + item.count, 0);

  return {
    wordCount,
    uniqueWordCount,
    lexicalDiversityPct,
    speakingDurationSec: effectiveDurSec,
    wordsPerMinute,
    paceBand,
    longPauseCount,
    longestPauseSec,
    fillerCount,
    fillerItems,
  };
}
