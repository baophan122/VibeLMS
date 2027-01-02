export interface QuestionSpan {
  start: number;
  end: number;
  spanCount: number;
  label: string;
  prefixedLabel: string;
  numbers: number[];
}

export interface SplitMcqRun {
  startIdx: number;
  endIdx: number;
  mergedPrompt: string;
  mergedPoints: number;
  mergedAcceptedAnswers?: string[];
}

export interface SplitMcqMergeCandidate {
  type: string;
  prompt: string;
  options: ReadonlyArray<{ key: string; label: string }>;
  acceptedAnswers: readonly string[];
  points?: number | string | null;
}

/**
 * Formats a question number or span label (e.g., "21" or "21–22") using a
 * localized template such as "Q{num}" (EN) or "Câu {num}" (VI).
 */
export function formatQuestionNumberTag(
  spanLabel: string | number,
  template = "Q{num}",
): string {
  const numStr = String(spanLabel);
  if (template.includes("{num}")) {
    return template.replace("{num}", numStr);
  }
  return `${template}${numStr}`;
}

/**
 * Returns the number of IELTS question marks covered by a single question record.
 * Multi-answer MULTIPLE_CHOICE items (points >= 2) cover 2..6 sequential question slots
 * (e.g., Q21–22 for a 2-mark "Choose TWO letters" item); all other questions cover 1 slot.
 */
export function getQuestionMarkSpan(question: {
  type: string;
  points?: number | string | null;
}): number {
  if (question.type !== "MULTIPLE_CHOICE") return 1;
  const raw = question.points;
  const pts =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number.parseFloat(raw.trim())
        : Number.NaN;
  if (!Number.isFinite(pts) || pts < 2) return 1;
  return Math.min(6, Math.max(2, Math.round(pts)));
}

/**
 * Builds the display span (e.g., "21–22" / "Q21–22" / [21, 22]) for a question.
 */
export function getQuestionNumberSpan(
  question: {
    type: string;
    questionNumber?: number | null;
    points?: number | string | null;
  },
  fallbackStart: number,
): QuestionSpan {
  const rawStart = question.questionNumber;
  const start =
    typeof rawStart === "number" && Number.isFinite(rawStart) && rawStart > 0
      ? Math.floor(rawStart)
      : Math.max(1, Math.floor(fallbackStart));
  const spanCount = getQuestionMarkSpan(question);
  const end = start + spanCount - 1;
  const label = spanCount > 1 ? `${start}\u2013${end}` : String(start);
  const numbers: number[] = [];
  for (let n = start; n <= end; n += 1) {
    numbers.push(n);
  }
  return {
    start,
    end,
    spanCount,
    label,
    prefixedLabel: `Q${label}`,
    numbers,
  };
}

/**
 * Assigns sequential question number spans across a list of questions,
 * advancing by +spanCount so a 2-mark MULTIPLE_CHOICE at Q21 spans Q21–22
 * and the following question starts at Q23.
 */
export function computeSequentialQuestionNumbers<
  T extends { type: string; points?: number | string | null },
>(questions: readonly T[], startAt = 1): QuestionSpan[] {
  let cursor = Math.max(1, Math.floor(startAt));
  return questions.map((question) => {
    const span = getQuestionNumberSpan(
      { type: question.type, questionNumber: cursor, points: question.points },
      cursor,
    );
    cursor += span.spanCount;
    return span;
  });
}

const SPLIT_MARKER_INNER =
  "(?:" +
  "(?:first|second|third|fourth|fifth|sixth|\\d+(?:st|nd|rd|th)?)\\s+(?:answer|choice|option|letter|selection|response|part)" +
  "|(?:answer|choice|option|letter|selection|response|part)\\s*(?:#?\\d+(?:\\s*(?:\\/|of)\\s*\\d+)?|[a-f]\\b|(?:one|two|three|four|five|six|first|second|third|fourth|fifth)\\b)" +
  "|(?:đáp\\s*án|lựa\\s*chọn|phần)\\s*(?:thứ\\s*(?:nhất|hai|ba|tư|bốn|năm|sáu)|#?\\d+(?:\\s*(?:\\/|của|trên)\\s*\\d+)?)" +
  "|\\d+\\s*\\/\\s*\\d+" +
  ")";

const TRAILING_PAREN_SPLIT_RE = new RegExp(
  `(?:\\s*[–—\\-:]?\\s*[\\(\\[]\\s*${SPLIT_MARKER_INNER}\\s*[\\)\\]])+(?=\\s*[?.!…]?\\s*$)`,
  "iu",
);

const TRAILING_DASH_SPLIT_RE = new RegExp(
  `\\s*[–—\\-:]\\s*(?:(?:first|second|third|fourth|fifth|\\d+(?:st|nd|rd|th)?)\\s+answer|answer\\s*#?\\d+|đáp\\s*án\\s*(?:thứ\\s*(?:nhất|hai|ba|tư|bốn|năm)|#?\\d+))(?=\\s*[?.!…]?\\s*$)`,
  "iu",
);

/**
 * Strips trailing AI-generated split-answer suffixes such as "(First answer)",
 * "(Second answer)", "(Answer 1)", "(1st answer)", "(Part 1/2)", or "(Đáp án thứ nhất)".
 */
export function stripSplitAnswerSuffix(prompt: string): string {
  let out = prompt.trim();
  if (!out) return "";
  let prev = "";
  while (out !== prev) {
    prev = out;
    out = out
      .replace(TRAILING_PAREN_SPLIT_RE, "")
      .replace(TRAILING_DASH_SPLIT_RE, "")
      .replace(/\s+([?.!…])\s*$/, "$1")
      .trim();
  }
  return out;
}

export function hasSplitAnswerSuffix(prompt: string): boolean {
  const trimmed = prompt.trim();
  if (!trimmed) return false;
  return stripSplitAnswerSuffix(trimmed) !== trimmed;
}

function normalizePromptCore(prompt: string): string {
  return stripSplitAnswerSuffix(prompt)
    .normalize("NFKC")
    .replace(/^(?:q(?:uestion)?\s*)?\d{1,2}\s*[.):\-–—]\s*/i, "")
    .replace(/\s+/g, " ")
    .replace(/[?.!…:\s]+$/g, "")
    .trim()
    .toLowerCase();
}

function normalizeAnswerList(acceptedAnswers: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of acceptedAnswers) {
    for (const part of raw.split(/[,;|]/)) {
      const cleaned = part.trim().toUpperCase();
      if (cleaned && !seen.has(cleaned)) {
        seen.add(cleaned);
        out.push(cleaned);
      }
    }
  }
  return out.sort();
}

function normalizeOptionKeys(options: ReadonlyArray<{ key: string; label: string }>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const opt of options) {
    const k = opt.key.trim().toUpperCase();
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  }
  return out.sort();
}

function normalizeOptionBankSignature(
  options: ReadonlyArray<{ key: string; label: string }>,
): string {
  return options
    .map((o) => `${o.key.trim().toUpperCase()}:${o.label.replace(/\s+/g, " ").trim().toLowerCase()}`)
    .filter((entry) => !entry.startsWith(":"))
    .sort()
    .join("|");
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function parseCandidatePoints(raw: number | string | null | undefined): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 1;
  if (typeof raw === "string") {
    const parsed = Number.parseFloat(raw.trim());
    return Number.isFinite(parsed) ? parsed : 1;
  }
  return 1;
}

/**
 * Detects consecutive runs of split multi-answer questions:
 * 1. Consecutive MULTIPLE_CHOICE items with identical stripped prompt core, matching option
 *    banks (keys + labels, len >= 3), and identical sorted acceptedAnswers (len >= 2), unless
 *    items are already unified (points >= acceptedAnswers.length) without split-answer suffixes.
 * 2. Consecutive SINGLE_CHOICE or MULTIPLE_CHOICE items with identical stripped prompt core,
 *    matching option banks (len >= 3), explicit split-answer suffixes (e.g. "(First answer)" /
 *    "(Second answer)"), and combined distinct acceptedAnswers (len >= 2).
 */
export function detectSplitMultipleChoiceRuns<T extends SplitMcqMergeCandidate>(
  questions: readonly T[],
): SplitMcqRun[] {
  const runs: SplitMcqRun[] = [];
  const n = questions.length;
  let i = 0;

  while (i < n - 1) {
    const first = questions[i];
    if (first.type !== "MULTIPLE_CHOICE" && first.type !== "SINGLE_CHOICE") {
      i += 1;
      continue;
    }

    const firstCore = normalizePromptCore(first.prompt);
    const firstOptKeys = normalizeOptionKeys(first.options);
    if (!firstCore || firstOptKeys.length < 3) {
      i += 1;
      continue;
    }

    const firstAnswers = normalizeAnswerList(first.acceptedAnswers);
    const firstBankSig = normalizeOptionBankSignature(first.options);
    const firstPts = parseCandidatePoints(first.points);
    const firstHasSplitSuffix = hasSplitAnswerSuffix(first.prompt);

    // Try Case 1: consecutive MULTIPLE_CHOICE with identical sorted acceptedAnswers (len >= 2)
    // and matching option banks. Skip when items are already unified without split-answer suffixes.
    if (
      first.type === "MULTIPLE_CHOICE" &&
      firstAnswers.length >= 2 &&
      (firstPts < firstAnswers.length || firstHasSplitSuffix)
    ) {
      let endIdx = i;
      while (endIdx + 1 < n) {
        const next = questions[endIdx + 1];
        if (next.type !== "MULTIPLE_CHOICE") break;
        if (normalizePromptCore(next.prompt) !== firstCore) break;
        if (!sameStringArray(normalizeOptionKeys(next.options), firstOptKeys)) break;
        if (normalizeOptionBankSignature(next.options) !== firstBankSig) break;
        if (!sameStringArray(normalizeAnswerList(next.acceptedAnswers), firstAnswers)) break;
        const nextPts = parseCandidatePoints(next.points);
        if (nextPts >= firstAnswers.length && !hasSplitAnswerSuffix(next.prompt)) break;
        endIdx += 1;
      }

      if (endIdx > i) {
        const runLength = endIdx - i + 1;
        runs.push({
          startIdx: i,
          endIdx,
          mergedPrompt: stripSplitAnswerSuffix(first.prompt) || first.prompt.trim(),
          mergedPoints: Math.min(6, Math.max(firstAnswers.length, runLength)),
          mergedAcceptedAnswers: firstAnswers,
        });
        i = endIdx + 1;
        continue;
      }
    }

    // Try Case 2: consecutive SINGLE_CHOICE or MULTIPLE_CHOICE with explicit split-answer
    // suffixes on identical prompts & option banks whose distinct keys combine into >= 2 answers.
    let endIdx = i;
    while (endIdx + 1 < n) {
      const next = questions[endIdx + 1];
      if (next.type !== "MULTIPLE_CHOICE" && next.type !== "SINGLE_CHOICE") break;
      if (normalizePromptCore(next.prompt) !== firstCore) break;
      if (!sameStringArray(normalizeOptionKeys(next.options), firstOptKeys)) break;
      if (normalizeOptionBankSignature(next.options) !== firstBankSig) break;
      endIdx += 1;
    }

    if (endIdx > i) {
      const slice = questions.slice(i, endIdx + 1);
      const hasAnySuffix = slice.some((q) => hasSplitAnswerSuffix(q.prompt));
      const allExplicitOrMcq =
        slice.every((q) => hasSplitAnswerSuffix(q.prompt)) ||
        (hasAnySuffix &&
          slice.every(
            (q) =>
              q.type === "MULTIPLE_CHOICE" ||
              hasSplitAnswerSuffix(q.prompt) ||
              normalizeAnswerList(q.acceptedAnswers).length === 1,
          ));

      if (hasAnySuffix && allExplicitOrMcq) {
        const combinedSet = new Set<string>();
        for (const item of slice) {
          for (const key of normalizeAnswerList(item.acceptedAnswers)) {
            combinedSet.add(key);
          }
        }
        const combinedAnswers = Array.from(combinedSet).sort();
        const runLength = slice.length;
        if (combinedAnswers.length >= 2) {
          runs.push({
            startIdx: i,
            endIdx,
            mergedPrompt: stripSplitAnswerSuffix(first.prompt) || first.prompt.trim(),
            mergedPoints: Math.min(6, Math.max(combinedAnswers.length, runLength)),
            mergedAcceptedAnswers: combinedAnswers,
          });
          i = endIdx + 1;
          continue;
        }
      }
    }

    i += 1;
  }

  return runs;
}

export interface MergeSplitMcqResult<T> {
  items: T[];
  mergedCount: number;
  runs: SplitMcqRun[];
}

export function mergeSplitMultipleChoiceList<
  T extends SplitMcqMergeCandidate & { points?: number },
>(items: readonly T[]): MergeSplitMcqResult<T>;
export function mergeSplitMultipleChoiceList<T>(
  items: readonly T[],
  extract: (item: T) => SplitMcqMergeCandidate,
  merge: (
    runItems: readonly T[],
    run: SplitMcqRun & { mergedAcceptedAnswers: string[] },
  ) => T,
): MergeSplitMcqResult<T>;
export function mergeSplitMultipleChoiceList<T>(
  items: readonly T[],
  extract?: (item: T) => SplitMcqMergeCandidate,
  merge?: (
    runItems: readonly T[],
    run: SplitMcqRun & { mergedAcceptedAnswers: string[] },
  ) => T,
): MergeSplitMcqResult<T> {
  const candidates = extract
    ? items.map(extract)
    : (items as unknown as readonly SplitMcqMergeCandidate[]);
  const runs = detectSplitMultipleChoiceRuns(candidates);
  if (runs.length === 0) {
    return { items: [...items], mergedCount: 0, runs: [] };
  }

  const runByStart = new Map<number, SplitMcqRun>();
  for (const run of runs) {
    runByStart.set(run.startIdx, run);
  }

  const output: T[] = [];
  let idx = 0;
  while (idx < items.length) {
    const run = runByStart.get(idx);
    if (!run) {
      output.push(items[idx]);
      idx += 1;
      continue;
    }

    const slice = items.slice(run.startIdx, run.endIdx + 1);
    const resolvedRun: SplitMcqRun & { mergedAcceptedAnswers: string[] } = {
      ...run,
      mergedAcceptedAnswers:
        run.mergedAcceptedAnswers ??
        normalizeAnswerList(
          slice.flatMap((it) => (extract ? extract(it) : (it as unknown as SplitMcqMergeCandidate)).acceptedAnswers),
        ),
    };

    if (merge) {
      output.push(merge(slice, resolvedRun));
    } else {
      const first = slice[0] as unknown as SplitMcqMergeCandidate & {
        points?: number;
        explanation?: string;
      };
      const mergedItem = {
        ...slice[0],
        type: "MULTIPLE_CHOICE",
        prompt: resolvedRun.mergedPrompt,
        acceptedAnswers: resolvedRun.mergedAcceptedAnswers,
        points: resolvedRun.mergedPoints,
      } as unknown as T;
      if (typeof first.explanation === "string") {
        const distinctExplanations = Array.from(
          new Set(
            slice
              .map((it) => ((it as unknown as { explanation?: string }).explanation ?? "").trim())
              .filter(Boolean),
          ),
        );
        if (distinctExplanations.length > 0) {
          (mergedItem as unknown as { explanation?: string }).explanation =
            distinctExplanations.join(" ");
        }
      }
      output.push(mergedItem);
    }

    idx = run.endIdx + 1;
  }

  return {
    items: output,
    mergedCount: runs.length,
    runs,
  };
}
