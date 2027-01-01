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
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, "");
}

/**
 * Computes objective IELTS/Communication speaking fluency diagnostics from a
 * transcribed Speaking recording's segments & word-level timestamps.
 */
export function computeSpeakingFluencyMetrics(
  segments: TranscriptSegment[],
  durationSec?: number | null,
): SpeakingFluencyMetrics {
  const flatWords: TranscriptWord[] = [];
  let fallbackWordTokens: string[] = [];

  for (const seg of segments) {
    if (seg.words && seg.words.length > 0) {
      for (const w of seg.words) {
        if (w.text.trim()) flatWords.push(w);
      }
    } else if (seg.text.trim()) {
      fallbackWordTokens = fallbackWordTokens.concat(
        seg.text
          .trim()
          .split(/\s+/)
          .filter(Boolean),
      );
    }
  }

  const normalizedTokens: string[] =
    flatWords.length > 0
      ? flatWords.map((w) => normalizeWord(w.text)).filter(Boolean)
      : fallbackWordTokens.map((t) => normalizeWord(t)).filter(Boolean);

  const wordCount = normalizedTokens.length;
  const uniqueSet = new Set(normalizedTokens);
  const uniqueWordCount = uniqueSet.size;
  const lexicalDiversityPct =
    wordCount >= 5 ? Math.min(100, Math.round((uniqueWordCount / wordCount) * 100)) : null;

  // Estimate active duration: prefer known audio duration, else span from first to last word/segment
  let effectiveDurSec: number | null =
    typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0
      ? Math.round(durationSec * 10) / 10
      : null;

  if (effectiveDurSec === null) {
    if (flatWords.length >= 2) {
      const span = flatWords[flatWords.length - 1].end - flatWords[0].start;
      if (span > 0.5) effectiveDurSec = Math.round(span * 10) / 10;
    } else if (segments.length > 0) {
      const span = segments[segments.length - 1].end - segments[0].start;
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

  // Pause analysis from word-level timestamps
  let longPauseCount = 0;
  let longestPause = 0;
  if (flatWords.length >= 2) {
    for (let i = 1; i < flatWords.length; i++) {
      const gap = flatWords[i].start - flatWords[i - 1].end;
      if (gap > longestPause) longestPause = gap;
      if (gap >= LONG_PAUSE_THRESHOLD_SEC) {
        longPauseCount++;
      }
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
