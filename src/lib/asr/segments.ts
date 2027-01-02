export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
}

export interface TranscriptSegment {
  id: string;
  index: number;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words?: TranscriptWord[];
}

export interface SpeakerTurn {
  start: number;
  end: number;
  speaker: number | string;
}

export interface ApplySpeakerTurnsOptions {
  /** Prefix for canonical auto-generated speaker names (default: "Speaker"). */
  speakerPrefix?: string;
  /** Minimum fraction of total spoken duration required for secondary speakers (default: 0.05 = 5%). */
  minSecondaryShare?: number;
  /** Minimum total spoken seconds required for secondary speakers (default: 3.0s). */
  minSecondarySec?: number;
  /** Split a segment at a clean word boundary when a speaker turn changes mid-segment (default: true). */
  splitAtWordBoundary?: boolean;
  /** Minimum words on each side of a mid-sentence speaker split unless separated by terminal punctuation (default: 2). */
  minSplitWords?: number;
}

export type TranscriptStatus = "QUEUED" | "PROCESSING" | "READY" | "FAILED";

export interface SerializedAudioTranscript {
  id: string;
  fileAssetId: string;
  status: TranscriptStatus;
  fullText: string;
  segments: TranscriptSegment[];
  durationSec: number | null;
  errorMessage: string | null;
  editedByTeacher: boolean;
  updatedAt: string;
}

const TERMINAL_PUNCT_RE = /[.?!]["'”’)\]]*$/;
const CLAUSE_PUNCT_RE = /[,;:—–]["'”’)\]]*$/;
const PAUSE_SPLIT_SEC = 0.95;
const SOFT_MAX_WORDS = 16;
const HARD_MAX_WORDS = 24;
const SOFT_MAX_DURATION_SEC = 11.5;
const MIN_FRAGMENT_WORDS = 2;
const MIN_FRAGMENT_DURATION_SEC = 1.2;

function roundSec(val: number): number {
  return Math.max(0, Math.round(val * 1000) / 1000);
}

function joinWordTokens(words: TranscriptWord[]): string {
  return words
    .map((w) => w.text.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+([,.;:?!%)\]])/g, "$1")
    .replace(/([([“‘])\s+/g, "$1")
    .trim();
}

/**
 * Groups word-level timestamps into natural dictation-sized sentences/clauses.
 */
export function buildSegmentsFromWords(
  words: TranscriptWord[],
  fallbackText = "",
  durationSec?: number | null,
): TranscriptSegment[] {
  const cleanWords = words
    .filter((w) => w && typeof w.text === "string" && w.text.trim().length > 0)
    .map((w) => {
      const start = Number.isFinite(w.start) ? Math.max(0, w.start) : 0;
      const end = Number.isFinite(w.end) ? Math.max(start, w.end) : start;
      return { text: w.text.trim(), start, end };
    });

  if (cleanWords.length === 0) {
    return buildSegmentsFromPlainText(fallbackText, durationSec);
  }

  const rawGroups: TranscriptWord[][] = [];
  let current: TranscriptWord[] = [];

  for (let i = 0; i < cleanWords.length; i++) {
    const word = cleanWords[i];
    const prev = current[current.length - 1];

    if (prev && word.start - prev.end >= PAUSE_SPLIT_SEC && current.length >= 3) {
      rawGroups.push(current);
      current = [];
    }

    current.push(word);
    const segDuration = word.end - current[0].start;
    const isTerminal = TERMINAL_PUNCT_RE.test(word.text);
    const isClause = CLAUSE_PUNCT_RE.test(word.text);

    if (isTerminal) {
      rawGroups.push(current);
      current = [];
    } else if (
      (current.length >= SOFT_MAX_WORDS && isClause) ||
      current.length >= HARD_MAX_WORDS ||
      (segDuration >= SOFT_MAX_DURATION_SEC && current.length >= 6)
    ) {
      rawGroups.push(current);
      current = [];
    }
  }

  if (current.length > 0) {
    rawGroups.push(current);
  }

  // Merge tiny stray fragments into adjacent segment when they are close in time
  const merged: TranscriptWord[][] = [];
  for (const grp of rawGroups) {
    const dur = grp[grp.length - 1].end - grp[0].start;
    const isTiny = grp.length <= MIN_FRAGMENT_WORDS && dur < MIN_FRAGMENT_DURATION_SEC;
    if (isTiny && merged.length > 0) {
      const prev = merged[merged.length - 1];
      const gap = grp[0].start - prev[prev.length - 1].end;
      if (gap < 1.5 && prev.length + grp.length <= HARD_MAX_WORDS + 3) {
        prev.push(...grp);
        continue;
      }
    }
    merged.push(grp);
  }

  return merged
    .map((grp, idx) => {
      const text = joinWordTokens(grp);
      const start = roundSec(grp[0].start);
      const end = roundSec(Math.max(start + 0.2, grp[grp.length - 1].end));
      const segWords: TranscriptWord[] = grp.map((w) => {
        const ws = roundSec(w.start);
        const we = roundSec(Math.max(ws + 0.04, w.end));
        return { text: w.text, start: ws, end: we };
      });
      return {
        id: `seg-${idx + 1}`,
        index: idx,
        start,
        end,
        text,
        words: segWords,
      };
    })
    .filter((s) => s.text.length > 0)
    .map((s, idx) => ({ ...s, id: `seg-${idx + 1}`, index: idx }));
}

/**
 * Fallback sentence segmentation when only plain text is available.
 * Evenly distributes timestamps across durationSec if known.
 */
export function buildSegmentsFromPlainText(
  text: string,
  durationSec?: number | null,
): TranscriptSegment[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const sentences = normalized
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length === 0) return [];

  const totalDur =
    typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0
      ? durationSec
      : sentences.length * 4;
  const totalChars = sentences.reduce((acc, s) => acc + Math.max(1, s.length), 0);

  let cursor = 0;
  return sentences.map((sentence, idx) => {
    const share = (Math.max(1, sentence.length) / totalChars) * totalDur;
    const start = roundSec(cursor);
    const end = roundSec(idx === sentences.length - 1 ? totalDur : cursor + share);
    cursor += share;
    return {
      id: `seg-${idx + 1}`,
      index: idx,
      start,
      end: Math.max(start + 0.2, end),
      text: sentence,
    };
  });
}

const MAX_SPEAKER_LABEL_LEN = 40;

export function sanitizeSpeakerLabel(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/-->/g, " ")
    .replace(/[<>]/g, "")
    .replace(/-->/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SPEAKER_LABEL_LEN)
    .trim();
}

export function getDistinctSpeakers(
  segments: readonly Pick<TranscriptSegment, "speaker">[],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const seg of segments) {
    const label = sanitizeSpeakerLabel(seg.speaker);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    ordered.push(label);
  }
  return ordered;
}

interface NormalizedTurn {
  start: number;
  end: number;
  speaker: string;
}

function findBestSpeakerForInterval(
  start: number,
  end: number,
  turns: readonly NormalizedTurn[],
): string | null {
  if (turns.length === 0) return null;
  const safeEnd = Math.max(start + 0.01, end);
  const overlapBySpeaker = new Map<string, number>();

  for (const t of turns) {
    if (t.end <= start) continue;
    if (t.start >= safeEnd) break;
    const overlap = Math.min(safeEnd, t.end) - Math.max(start, t.start);
    if (overlap > 0) {
      overlapBySpeaker.set(t.speaker, (overlapBySpeaker.get(t.speaker) ?? 0) + overlap);
    }
  }

  let bestSpeaker: string | null = null;
  let bestOverlap = 0;
  for (const [spk, dur] of overlapBySpeaker.entries()) {
    if (dur > bestOverlap) {
      bestOverlap = dur;
      bestSpeaker = spk;
    }
  }
  if (bestSpeaker !== null) return bestSpeaker;

  // Fallback for tiny ASR-vs-diarizer boundary jitter: pick nearest turn within 0.45s
  let nearestSpeaker: string | null = null;
  let nearestDist = 0.45;
  for (const t of turns) {
    const dist =
      safeEnd < t.start ? t.start - safeEnd : start > t.end ? start - t.end : 0;
    if (dist < nearestDist) {
      nearestDist = dist;
      nearestSpeaker = t.speaker;
    }
  }
  return nearestSpeaker;
}

function stripSpeakerLabels(segments: readonly TranscriptSegment[]): TranscriptSegment[] {
  return segments.map((seg, idx) => {
    const rest: TranscriptSegment = {
      id: `seg-${idx + 1}`,
      index: idx,
      start: seg.start,
      end: seg.end,
      text: seg.text,
      ...(seg.words ? { words: seg.words } : {}),
    };
    return rest;
  });
}

/**
 * Aligns offline speaker diarization turns to transcript segments:
 * 1. Assigns word/segment speakers by maximum time overlap.
 * 2. Splits multi-speaker segments cleanly at word boundaries when appropriate.
 * 3. Collapses monologues (1 speaker, or secondary speakers < 5% of total duration
 *    or < 3.0s total) to unlabeled segments so single-speaker lectures stay clean.
 * 4. Canonicalizes surviving speaker labels in order of first appearance ("Speaker 1", ...).
 */
export function applySpeakerTurnsToSegments(
  segments: readonly TranscriptSegment[],
  turns: readonly SpeakerTurn[],
  options?: ApplySpeakerTurnsOptions,
): TranscriptSegment[] {
  if (segments.length === 0) return [];

  const normalizedTurns: NormalizedTurn[] = [];
  for (const t of turns) {
    if (!t) continue;
    const start = Number(t.start);
    const end = Number(t.end);
    const spk = String(t.speaker ?? "").trim();
    if (!spk || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    const safeStart = Math.max(0, start);
    const safeEnd = Math.max(safeStart, end);
    if (safeEnd - safeStart <= 0.01) continue;
    normalizedTurns.push({ start: safeStart, end: safeEnd, speaker: spk });
  }

  if (normalizedTurns.length === 0) {
    return stripSpeakerLabels(segments);
  }
  normalizedTurns.sort((a, b) => a.start - b.start || a.end - b.end);

  const speakerPrefix = sanitizeSpeakerLabel(options?.speakerPrefix ?? "Speaker") || "Speaker";
  const minSecondaryShare = options?.minSecondaryShare ?? 0.05;
  const minSecondarySec = options?.minSecondarySec ?? 3.0;
  const splitAtWordBoundary = options?.splitAtWordBoundary ?? true;
  const minSplitWords = Math.max(1, options?.minSplitWords ?? 2);

  type CandidateSegment = {
    start: number;
    end: number;
    text: string;
    words?: TranscriptWord[];
    rawSpeaker: string | null;
  };

  const candidates: CandidateSegment[] = [];

  for (const seg of segments) {
    const words = seg.words;
    if (splitAtWordBoundary && words && words.length >= 2) {
      const wordSpeakers: Array<string | null> = words.map((w) =>
        findBestSpeakerForInterval(w.start, w.end, normalizedTurns),
      );

      // Fill gaps inside the segment from adjacent labeled words
      for (let i = 0; i < wordSpeakers.length; i++) {
        if (wordSpeakers[i] === null && i > 0 && wordSpeakers[i - 1] !== null) {
          wordSpeakers[i] = wordSpeakers[i - 1];
        }
      }
      for (let i = wordSpeakers.length - 2; i >= 0; i--) {
        if (wordSpeakers[i] === null && wordSpeakers[i + 1] !== null) {
          wordSpeakers[i] = wordSpeakers[i + 1];
        }
      }

      // Smooth isolated 1-word speaker blips sandwiched between the same speaker (A, B, A -> A, A, A)
      for (let i = 1; i < wordSpeakers.length - 1; i++) {
        if (
          wordSpeakers[i] !== null &&
          wordSpeakers[i - 1] !== null &&
          wordSpeakers[i - 1] === wordSpeakers[i + 1] &&
          wordSpeakers[i] !== wordSpeakers[i - 1]
        ) {
          wordSpeakers[i] = wordSpeakers[i - 1];
        }
      }

      // Group contiguous words with identical raw speaker
      const runs: Array<{ speaker: string | null; words: TranscriptWord[] }> = [];
      for (let i = 0; i < words.length; i++) {
        const spk = wordSpeakers[i];
        const last = runs[runs.length - 1];
        if (last && last.speaker === spk) {
          last.words.push(words[i]);
        } else {
          runs.push({ speaker: spk, words: [words[i]] });
        }
      }

      // Merge tiny non-terminal runs into adjacent runs to avoid fragmented mid-phrase splits
      if (runs.length >= 2) {
        const mergedRuns: Array<{ speaker: string | null; words: TranscriptWord[] }> = [];
        for (let i = 0; i < runs.length; i++) {
          const run = runs[i];
          const prev = mergedRuns[mergedRuns.length - 1];
          const prevEndedSentence = prev
            ? TERMINAL_PUNCT_RE.test(prev.words[prev.words.length - 1]?.text ?? "")
            : false;
          const runEndsSentence = TERMINAL_PUNCT_RE.test(
            run.words[run.words.length - 1]?.text ?? "",
          );
          const isTinyMidPhrase =
            run.words.length < minSplitWords && !prevEndedSentence && !runEndsSentence;

          if (isTinyMidPhrase && prev) {
            prev.words.push(...run.words);
          } else if (
            prev &&
            prev.speaker === run.speaker
          ) {
            prev.words.push(...run.words);
          } else {
            mergedRuns.push({ speaker: run.speaker, words: [...run.words] });
          }
        }

        // Also fold a tiny leading run into the next run if it did not end a sentence
        if (
          mergedRuns.length >= 2 &&
          mergedRuns[0].words.length < minSplitWords &&
          !TERMINAL_PUNCT_RE.test(mergedRuns[0].words[mergedRuns[0].words.length - 1]?.text ?? "")
        ) {
          mergedRuns[1].words = [...mergedRuns[0].words, ...mergedRuns[1].words];
          mergedRuns.shift();
        }

        const distinctRunSpeakers = new Set(
          mergedRuns.map((r) => r.speaker).filter((s): s is string => s !== null),
        );

        if (mergedRuns.length >= 2 && distinctRunSpeakers.size >= 2) {
          for (const run of mergedRuns) {
            const runText = joinWordTokens(run.words);
            if (!runText) continue;
            const rs = roundSec(run.words[0].start);
            const re = roundSec(Math.max(rs + 0.08, run.words[run.words.length - 1].end));
            candidates.push({
              start: rs,
              end: re,
              text: runText,
              words: run.words,
              rawSpeaker: run.speaker,
            });
          }
          continue;
        }
      }
    }

    candidates.push({
      start: seg.start,
      end: seg.end,
      text: seg.text,
      ...(seg.words ? { words: seg.words } : {}),
      rawSpeaker: findBestSpeakerForInterval(seg.start, seg.end, normalizedTurns),
    });
  }

  // 1-speaker monologue collapse guard
  const durationBySpeaker = new Map<string, number>();
  let totalLabeledSec = 0;
  for (const cand of candidates) {
    if (!cand.rawSpeaker) continue;
    const dur = Math.max(0.05, cand.end - cand.start);
    durationBySpeaker.set(cand.rawSpeaker, (durationBySpeaker.get(cand.rawSpeaker) ?? 0) + dur);
    totalLabeledSec += dur;
  }

  if (durationBySpeaker.size <= 1 || totalLabeledSec <= 0) {
    return stripSpeakerLabels(segments);
  }

  let primaryDuration = 0;
  for (const dur of durationBySpeaker.values()) {
    if (dur > primaryDuration) primaryDuration = dur;
  }
  const secondaryDuration = Math.max(0, totalLabeledSec - primaryDuration);
  const secondaryShare = secondaryDuration / totalLabeledSec;

  if (secondaryDuration < minSecondarySec || secondaryShare < minSecondaryShare) {
    return stripSpeakerLabels(segments);
  }

  // Fill any unlabeled segments in a verified multi-speaker transcript from adjacent segments
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i].rawSpeaker === null && i > 0 && candidates[i - 1].rawSpeaker !== null) {
      candidates[i].rawSpeaker = candidates[i - 1].rawSpeaker;
    }
  }
  for (let i = candidates.length - 2; i >= 0; i--) {
    if (candidates[i].rawSpeaker === null && candidates[i + 1].rawSpeaker !== null) {
      candidates[i].rawSpeaker = candidates[i + 1].rawSpeaker;
    }
  }

  // Canonicalize speaker labels in order of first appearance ("Speaker 1", "Speaker 2", ...)
  const canonicalByRaw = new Map<string, string>();
  let nextSpeakerNum = 1;
  return candidates.map((cand, idx) => {
    let speakerLabel: string | undefined;
    if (cand.rawSpeaker !== null) {
      let mapped = canonicalByRaw.get(cand.rawSpeaker);
      if (!mapped) {
        mapped = `${speakerPrefix} ${nextSpeakerNum++}`;
        canonicalByRaw.set(cand.rawSpeaker, mapped);
      }
      speakerLabel = mapped;
    }
    return {
      id: `seg-${idx + 1}`,
      index: idx,
      start: cand.start,
      end: cand.end,
      text: cand.text,
      ...(speakerLabel ? { speaker: speakerLabel } : {}),
      ...(cand.words ? { words: cand.words } : {}),
    };
  });
}

/**
 * Renames speaker labels across all transcript segments cleanly.
 * Trims labels, strips angle brackets, enforces 40-char cap, and ignores empty targets.
 */
export function renameSpeakersInSegments(
  segments: readonly TranscriptSegment[],
  renameMap: Record<string, string>,
): TranscriptSegment[] {
  const normalizedMap = new Map<string, string>();
  for (const [oldRaw, newRaw] of Object.entries(renameMap)) {
    const oldKey = sanitizeSpeakerLabel(oldRaw);
    const newVal = sanitizeSpeakerLabel(newRaw);
    if (!oldKey || !newVal) continue;
    normalizedMap.set(oldKey, newVal);
  }
  if (normalizedMap.size === 0) {
    return segments.map((s) => ({ ...s }));
  }

  return segments.map((seg) => {
    if (!seg.speaker) return { ...seg };
    const current = sanitizeSpeakerLabel(seg.speaker);
    const renamed = normalizedMap.get(current);
    return renamed ? { ...seg, speaker: renamed } : { ...seg };
  });
}

export function parseSegmentsJson(raw: string | null | undefined): TranscriptSegment[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: TranscriptSegment[] = [];
    for (let i = 0; i < parsed.length; i++) {
      const item = parsed[i] as Record<string, unknown> | null;
      if (!item || typeof item !== "object") continue;
      const text = typeof item.text === "string" ? item.text.trim() : "";
      if (!text) continue;
      const start = Number(item.start);
      const end = Number(item.end);
      const safeStart = Number.isFinite(start) ? Math.max(0, roundSec(start)) : 0;
      const safeEnd = Number.isFinite(end) ? Math.max(safeStart, roundSec(end)) : safeStart;
      let parsedWords: TranscriptWord[] | undefined;
      if (Array.isArray(item.words) && item.words.length > 0) {
        const cleanW: TranscriptWord[] = [];
        for (const rw of item.words) {
          if (!rw || typeof rw !== "object") continue;
          const obj = rw as Record<string, unknown>;
          const wt = typeof obj.text === "string" ? obj.text.trim() : "";
          const ws = Number(obj.start);
          const we = Number(obj.end);
          if (!wt || !Number.isFinite(ws)) continue;
          const normS = Math.max(0, roundSec(ws));
          const normE = Number.isFinite(we) ? Math.max(normS, roundSec(we)) : normS;
          cleanW.push({ text: wt, start: normS, end: normE });
        }
        if (cleanW.length > 0) parsedWords = cleanW;
      }
      const speaker =
        typeof item.speaker === "string" ? sanitizeSpeakerLabel(item.speaker) : "";
      out.push({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `seg-${out.length + 1}`,
        index: out.length,
        start: safeStart,
        end: safeEnd,
        text,
        ...(speaker ? { speaker } : {}),
        ...(parsedWords ? { words: parsedWords } : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function formatVttTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hr = Math.floor(totalMin / 60);
  return `${String(hr).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function escapeWebVttText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function unescapeWebVttEntities(raw: string): string {
  return raw
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

export function serializeSegmentsToWebVtt(segments: TranscriptSegment[]): string {
  const lines = ["WEBVTT", ""];
  let cueNumber = 0;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const normalizedText = seg.text
      .replace(/[\r\n]+/g, " ")
      .replace(/-->/g, "->")
      .trim();
    if (!normalizedText) continue;
    const cueText = escapeWebVttText(normalizedText);
    const speaker = sanitizeSpeakerLabel(seg.speaker);
    const escapedSpeaker = speaker ? escapeWebVttText(speaker) : "";
    const start = Math.max(0, seg.start);
    const end = Math.max(start + 0.25, seg.end);
    cueNumber += 1;
    lines.push(String(cueNumber));
    lines.push(`${formatVttTime(start)} --> ${formatVttTime(end)}`);
    lines.push(escapedSpeaker ? `<v ${escapedSpeaker}>${cueText}` : cueText);
    lines.push("");
  }
  return lines.join("\n");
}

function parseCueTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":");
  if (parts.length !== 2 && parts.length !== 3) return null;
  let hours = 0;
  let minutes = 0;
  let seconds = 0;
  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    seconds = Number(parts[2]);
  } else {
    minutes = Number(parts[0]);
    seconds = Number(parts[1]);
  }
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  if (hours < 0 || minutes < 0 || seconds < 0) return null;
  return roundSec(hours * 3600 + minutes * 60 + seconds);
}

/**
 * Parses WebVTT (.vtt) or SubRip (.srt) subtitle files into normalized TranscriptSegments.
 */
export function parseSubtitleFile(raw: string): TranscriptSegment[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const segments: TranscriptSegment[] = [];

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const firstUpper = lines[0].toUpperCase();
    if (
      firstUpper.startsWith("WEBVTT") ||
      firstUpper.startsWith("NOTE") ||
      firstUpper.startsWith("STYLE") ||
      firstUpper.startsWith("REGION")
    ) {
      continue;
    }

    const timeLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeLineIdx < 0) continue;

    const timeParts = lines[timeLineIdx].split("-->");
    if (timeParts.length < 2) continue;

    const start = parseCueTimestamp(timeParts[0].trim().split(/\s+/)[0] ?? "");
    const end = parseCueTimestamp(timeParts[1].trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null) continue;

    const cueLines = lines.slice(timeLineIdx + 1);
    const rawCueJoined = cueLines.join(" ");
    const voiceMatch = rawCueJoined.match(/<v(?:\.[^\s>]+)*\s+([^>]+)>/i);
    const speaker = voiceMatch
      ? sanitizeSpeakerLabel(unescapeWebVttEntities(voiceMatch[1]))
      : "";
    const cueText = unescapeWebVttEntities(rawCueJoined.replace(/<[^>]+>/g, ""))
      .replace(/\s+/g, " ")
      .trim();
    if (!cueText) continue;

    const idx = segments.length;
    segments.push({
      id: `seg-${idx + 1}`,
      index: idx,
      start,
      end: Math.max(start + 0.2, end),
      text: cueText,
      ...(speaker ? { speaker } : {}),
    });
  }

  return segments;
}

const prefixMaxEndCache = new WeakMap<readonly unknown[], number[]>();

/**
 * Precomputes prefix maximum end times so overlapping/nested cues can be queried
 * without early-break misses during backward scans.
 */
export function buildSegmentPrefixMaxEnd(
  segments: readonly Pick<TranscriptSegment, "end">[],
): number[] {
  const out = new Array<number>(segments.length);
  let maxEnd = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < segments.length; i++) {
    const end = segments[i].end;
    if (Number.isFinite(end) && end > maxEnd) {
      maxEnd = end;
    }
    out[i] = maxEnd;
  }
  return out;
}

/**
 * Finds the active segment ID for a playback timestamp using binary search plus
 * prefix maxEnd bounds so overlapping/nested cues work accurately in O(log n)
 * average time without early-break bugs. Assumes `segments` are sorted by `start`.
 */
export function findActiveSegmentId(
  segments: readonly Pick<TranscriptSegment, "id" | "start" | "end">[],
  timeSec: number,
  prefixMaxEnd?: readonly number[],
): string | null {
  const n = segments.length;
  if (n === 0 || !Number.isFinite(timeSec) || timeSec < 0) return null;

  let lo = 0;
  let hi = n - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (Math.max(0, segments[mid].start - 0.08) <= timeSec) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (candidate < 0) return null;

  let maxEnds: readonly number[];
  if (prefixMaxEnd && prefixMaxEnd.length === n) {
    maxEnds = prefixMaxEnd;
  } else {
    const cached = prefixMaxEndCache.get(segments);
    if (cached && cached.length === n) {
      maxEnds = cached;
    } else {
      const built = buildSegmentPrefixMaxEnd(segments);
      prefixMaxEndCache.set(segments, built);
      maxEnds = built;
    }
  }

  let fallbackBest = -1;
  for (let i = candidate; i >= 0; i--) {
    if (maxEnds[i] + 0.12 < timeSec) {
      break;
    }
    if (segments[i].start <= timeSec && timeSec <= segments[i].end) {
      return segments[i].id;
    }
    if (fallbackBest < 0 && timeSec <= segments[i].end + 0.12) {
      fallbackBest = i;
    }
  }
  return fallbackBest >= 0 ? segments[fallbackBest].id : null;
}

export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export interface DictationDiffToken {
  text: string;
  status: "correct" | "missing" | "extra";
  /** Clean word suitable for saving to Vocabulary Studio */
  saveableWord?: string;
}

export interface DictationScoreResult {
  accuracy: number;
  matchedWords: number;
  totalExpectedWords: number;
  isPerfect: boolean;
  tokens: DictationDiffToken[];
}

function normalizeDictationWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function tokenizeDictationText(text: string): Array<{ display: string; norm: string }> {
  const rawTokens = text
    .replace(/[’‘`]/g, "'")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const out: Array<{ display: string; norm: string }> = [];
  for (const tok of rawTokens) {
    const norm = normalizeDictationWord(tok);
    if (!norm) continue;
    out.push({ display: tok, norm });
  }
  return out;
}

/**
 * Word-level LCS diff scorer for Listening Dictation.
 * Case-insensitive and punctuation-tolerant while highlighting exact missing & extra words.
 */
export function scoreDictationAnswer(expectedText: string, actualText: string): DictationScoreResult {
  const exp = tokenizeDictationText(expectedText);
  const rawAct = tokenizeDictationText(actualText);
  const maxActTokens = Math.max(exp.length * 3, 250);
  const truncatedExtra = Math.max(0, rawAct.length - maxActTokens);
  const act = truncatedExtra > 0 ? rawAct.slice(0, maxActTokens) : rawAct;

  if (exp.length === 0) {
    return {
      accuracy: act.length === 0 ? 100 : 0,
      matchedWords: 0,
      totalExpectedWords: 0,
      isPerfect: act.length === 0,
      tokens: act.map((t) => ({ text: t.display, status: "extra" })),
    };
  }

  const m = exp.length;
  const n = act.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (exp[i].norm === act[j].norm) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const tokens: DictationDiffToken[] = [];
  let i = 0;
  let j = 0;
  let matchedWords = 0;

  while (i < m && j < n) {
    if (exp[i].norm === act[j].norm) {
      matchedWords++;
      tokens.push({
        text: exp[i].display,
        status: "correct",
        saveableWord: exp[i].norm,
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({
        text: exp[i].display,
        status: "missing",
        saveableWord: exp[i].norm,
      });
      i++;
    } else {
      tokens.push({
        text: act[j].display,
        status: "extra",
      });
      j++;
    }
  }
  while (i < m) {
    tokens.push({
      text: exp[i].display,
      status: "missing",
      saveableWord: exp[i].norm,
    });
    i++;
  }
  while (j < n) {
    tokens.push({
      text: act[j].display,
      status: "extra",
    });
    j++;
  }

  const extraCount = tokens.filter((t) => t.status === "extra").length + truncatedExtra;
  const denominator = Math.max(m, m + Math.floor(extraCount / 2));
  const accuracy = Math.max(0, Math.min(100, Math.round((matchedWords / denominator) * 100)));
  const isPerfect = matchedWords === m && extraCount === 0;

  return {
    accuracy,
    matchedWords,
    totalExpectedWords: m,
    isPerfect,
    tokens,
  };
}
