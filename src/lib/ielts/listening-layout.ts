import {
  parseMarkdownBlocks,
  stripMarkdownInline,
  type MdBlockNode,
  type MdInlineNode,
  type MdListBlock,
} from "@/lib/markdown/parse-markdown";
import {
  TEXT_COMPLETION_QUESTION_TYPES,
  groupQuestionBlocks,
  type QuestionInteractionLike,
} from "./question-interaction";

export const INLINE_EMBEDDABLE_LISTENING_TYPES: ReadonlySet<string> =
  TEXT_COMPLETION_QUESTION_TYPES;

export interface ListeningLayoutQuestionLike extends QuestionInteractionLike {
  id: string;
  points?: number;
}

export interface InlineSlotMatch {
  number: number;
  start: number;
  end: number;
  rawText: string;
}

export interface InlineListeningNotesResult<T> {
  hasInlineNotes: boolean;
  embeddedQuestionIds: Set<string>;
  embeddedByNumber: Map<number, T>;
  remainingQuestions: T[];
}

export interface ResolveListeningGroupLayoutParams<
  T extends ListeningLayoutQuestionLike,
> {
  skill: string;
  hasMediaImage: boolean;
  passageText: string | null | undefined;
  questions: readonly T[];
  getDisplayNumber: (question: T, indexInGroup: number) => number;
  groupInstructions?: string | null;
}

export interface ListeningGroupLayoutResult<T> {
  useSplitLayout: boolean;
  inlineNotes: InlineListeningNotesResult<T>;
  hideRedundantPassage: boolean;
}

/**
 * Matches numbered blank markers inside Markdown text leaves:
 * `[1]`, `([1])`, `[Q1]`, `([Q1])`, `______ [1]`, `[1] ______`, `______ [1] ______`,
 * and `…… [1]` / `[1] ……`.
 * Excludes Markdown link syntax `[1](https://...)` or `[1](mailto:...)`.
 */
const INLINE_SLOT_TEXT_SOURCE =
  "(?:(?:_{3,}|…{2,})[ \\t]*)?(?:\\(\\s*\\[\\s*(?:Q\\s*)?(\\d{1,3})\\s*\\]\\s*\\)|\\[\\s*(?:Q\\s*)?(\\d{1,3})\\s*\\](?!\\s*\\(\\s*(?:https?:|mailto:)))(?:[ \\t]*(?:_{3,}|…{2,}))?";

const PURE_INLINE_SLOT_RE = new RegExp(`^\\s*${INLINE_SLOT_TEXT_SOURCE}\\s*$`, "i");

/**
 * Finds all matching numbered blank markers inside a single text leaf.
 * When `allowedNumbers` is provided, only markers whose parsed number is in the set are returned.
 */
export function findInlineSlotMatchesInText(
  text: string,
  allowedNumbers?: ReadonlySet<number>,
): InlineSlotMatch[] {
  if (!text || !text.includes("[")) return [];
  const re = new RegExp(INLINE_SLOT_TEXT_SOURCE, "gi");
  const matches: InlineSlotMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const numRaw = m[1] ?? m[2];
    const num = Number.parseInt(numRaw ?? "", 10);
    if (!Number.isFinite(num) || num <= 0) continue;
    if (allowedNumbers && !allowedNumbers.has(num)) continue;
    matches.push({
      number: num,
      start: m.index,
      end: m.index + m[0].length,
      rawText: m[0],
    });
  }
  return matches;
}

/**
 * Returns the parsed marker number when an entire inline text string (e.g. inside `**[1]**`)
 * consists solely of a single numbered blank marker.
 */
export function matchPureInlineSlotMarker(
  text: string,
): { number: number; rawText: string } | null {
  if (!text || !text.includes("[")) return null;
  const m = PURE_INLINE_SLOT_RE.exec(text);
  if (!m) return null;
  const numRaw = m[1] ?? m[2];
  const num = Number.parseInt(numRaw ?? "", 10);
  if (!Number.isFinite(num) || num <= 0) return null;
  return { number: num, rawText: text };
}

function collectMarkerNumbersFromInline(
  nodes: readonly MdInlineNode[],
  out: Set<number>,
): void {
  for (const node of nodes) {
    switch (node.type) {
      case "text": {
        for (const m of findInlineSlotMatchesInText(node.text)) {
          out.add(m.number);
        }
        break;
      }
      case "strong":
      case "em":
      case "del":
        collectMarkerNumbersFromInline(node.children, out);
        break;
      case "code":
      case "link":
      case "break":
        break;
    }
  }
}

function collectMarkerNumbersFromList(list: MdListBlock, out: Set<number>): void {
  for (const item of list.items) {
    collectMarkerNumbersFromInline(item.children, out);
    for (const sub of item.subLists) {
      collectMarkerNumbersFromList(sub, out);
    }
  }
}

function collectMarkerNumbersFromBlocks(
  blocks: readonly MdBlockNode[],
  out: Set<number>,
): void {
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
      case "paragraph":
        collectMarkerNumbersFromInline(block.children, out);
        break;
      case "list":
        collectMarkerNumbersFromList(block, out);
        break;
      case "table":
        for (const headerCell of block.headers) {
          collectMarkerNumbersFromInline(headerCell, out);
        }
        for (const row of block.rows) {
          for (const cell of row) {
            collectMarkerNumbersFromInline(cell, out);
          }
        }
        break;
      case "blockquote":
        collectMarkerNumbersFromBlocks(block.blocks, out);
        break;
      case "code_block":
      case "hr":
        break;
    }
  }
}

/**
 * Extracts all numbered `[N]` / `**[N]**` / `([N])` / `[QN]` / `______ [N]` / `[N] ______`
 * blank marker numbers present in Markdown prose, bullets, and pipe tables.
 */
export function extractInlineMarkerNumbersFromMarkdown(
  markdown: string | null | undefined,
): Set<number> {
  const out = new Set<number>();
  if (!markdown || !markdown.includes("[")) return out;
  const blocks = parseMarkdownBlocks(markdown);
  collectMarkerNumbersFromBlocks(blocks, out);
  return out;
}

/**
 * Scans Listening `passageText` for numbered blank markers matching inline-embeddable
 * completion/dropdown questions in the group.
 *
 * Activates `hasInlineNotes: true` whenever at least 2 matching embeddable questions
 * (or 1 when the group only contains 1 embeddable question) appear as `[N]` markers.
 * Non-embedded questions (e.g. `SINGLE_CHOICE` Q6–10 in a hybrid Part 1) stay in
 * `remainingQuestions` so they render cleanly below the interactive notes card.
 */
export function parseInlineListeningNotes<
  T extends { id: string; type: string },
>(
  passageText: string | null | undefined,
  questions: readonly T[],
  getDisplayNumber: (question: T, indexInGroup: number) => number,
): InlineListeningNotesResult<T> {
  const emptyResult = (): InlineListeningNotesResult<T> => ({
    hasInlineNotes: false,
    embeddedQuestionIds: new Set<string>(),
    embeddedByNumber: new Map<number, T>(),
    remainingQuestions: [...questions],
  });

  if (!passageText || !passageText.trim() || questions.length === 0) {
    return emptyResult();
  }

  const markerNumbers = extractInlineMarkerNumbersFromMarkdown(passageText);
  if (markerNumbers.size === 0) {
    return emptyResult();
  }

  let embeddableCount = 0;
  const matchedIds = new Set<string>();
  const matchedByNumber = new Map<number, T>();

  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!INLINE_EMBEDDABLE_LISTENING_TYPES.has(q.type)) continue;
    embeddableCount += 1;
    const displayNum = getDisplayNumber(q, i);
    if (!Number.isFinite(displayNum) || displayNum <= 0) continue;
    if (markerNumbers.has(displayNum) && !matchedByNumber.has(displayNum)) {
      matchedByNumber.set(displayNum, q);
      matchedIds.add(q.id);
    }
  }

  const minRequired = embeddableCount === 1 ? 1 : 2;
  if (embeddableCount === 0 || matchedByNumber.size < minRequired) {
    return emptyResult();
  }

  const remainingQuestions = questions.filter((q) => !matchedIds.has(q.id));

  return {
    hasInlineNotes: true,
    embeddedQuestionIds: matchedIds,
    embeddedByNumber: matchedByNumber,
    remainingQuestions,
  };
}

function normalizeComparisonText(value: string): string {
  return stripMarkdownInline(value)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .replace(/[.;,:\s]+$/g, "")
    .trim();
}

function labelsRoughlyMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const shorter = Math.min(a.length, b.length);
  const longer = Math.max(a.length, b.length);
  if (shorter >= 4 && shorter / longer >= 0.75) {
    if (a.includes(b) || b.includes(a)) return true;
  }
  return false;
}

const OPTION_LINE_RE =
  /^(?:\(\s*([A-Za-z0-9]{1,4})\s*\)|\[\s*([A-Za-z0-9]{1,4})\s*\]|([A-Za-z0-9]{1,4}))(?:\s*[:.\-–—)]\s*|\s+)(.+)$/;

const QUESTION_RANGE_HEADER_RE =
  /^(?:Questions?|Qs?|Q\.?|Câu(?:\s+hỏi)?|Part|Section)\s*\d{1,3}\b/i;

const SHORT_BANK_INSTRUCTION_RE =
  /(?:choose\s+\w+\s+answers?\s+from\s+the\s+box|write\s+the\s+correct\s+letter|use\s+any\s+(?:letter|option|word|comment)\s+more\s+than\s+once|chọn\s+.*(?:từ\s+khung|chữ\s+cái))/i;

const TABLE_SEP_LINE_RE = /^\|?[\s:|-]+\|?$/;
const HR_LINE_RE = /^(?:[-*_]\s*){3,}$/;

function cleanMarkdownLinePrefix(line: string): string {
  return line
    .trim()
    .replace(/^#{1,4}\s+/, "")
    .replace(/^>\s*/, "")
    .replace(/^(?:[-*+•]|–)\s+/, "")
    .trim();
}

function isShortBankHeaderLine(
  cleanedPlain: string,
  isMarkdownHeading = false,
): boolean {
  const trimmed = cleanedPlain.trim();
  if (!trimmed) return false;
  if (SHORT_BANK_INSTRUCTION_RE.test(trimmed) && trimmed.length <= 150) {
    return true;
  }
  const hasSentencePunctuation = /[.!?]/.test(trimmed);
  if (
    QUESTION_RANGE_HEADER_RE.test(trimmed) &&
    trimmed.length <= 100 &&
    !hasSentencePunctuation
  ) {
    return true;
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (
    trimmed.endsWith(":") &&
    trimmed.length <= 60 &&
    words.length <= 6 &&
    !hasSentencePunctuation
  ) {
    return true;
  }
  if (
    !hasSentencePunctuation &&
    !/[;,]/.test(trimmed) &&
    ((isMarkdownHeading && trimmed.length <= 50 && words.length <= 6) ||
      (!isMarkdownHeading && trimmed.length <= 36 && words.length <= 4))
  ) {
    return true;
  }
  return false;
}

/**
 * Conservatively detects when a Listening group's `passageText` ONLY duplicates
 * a heading + the exact `A–H` option items already rendered by a `SharedOptionBankBlock`.
 *
 * Returns `false` whenever:
 * - `passageText` contains any `[N]` blank markers
 * - the group has no non-key-only `shared_bank` block
 * - fewer than 60% (min 2) of a shared bank's distinct option keys appear in `passageText`
 * - ANY non-empty line is neither a matched bank option nor a short bank header/instruction
 */
export function isPassageRedundantOptionBank<
  T extends QuestionInteractionLike,
>(
  passageText: string | null | undefined,
  questions: readonly T[],
  groupInstructions?: string | null,
): boolean {
  if (!passageText || !passageText.trim() || questions.length === 0) {
    return false;
  }

  // Never hide passage text containing numbered blank markers
  if (extractInlineMarkerNumbersFromMarkdown(passageText).size > 0) {
    return false;
  }

  const blocks = groupQuestionBlocks(questions, {
    instructions: groupInstructions,
    passageText,
    mode: "runner",
  });

  const sharedBanks = blocks.filter(
    (b): b is Extract<(typeof blocks)[number], { kind: "shared_bank" }> =>
      b.kind === "shared_bank" && !b.isKeyOnlyBank && b.options.length >= 2,
  );
  if (sharedBanks.length === 0) {
    return false;
  }

  const labelsByKey = new Map<string, string[]>();
  const keyByExactLabel = new Map<string, string>();
  const bankKeySets: Array<Set<string>> = [];

  for (const bank of sharedBanks) {
    const keySet = new Set<string>();
    for (const opt of bank.options) {
      const k = opt.key.trim().toLowerCase();
      const lbl = normalizeComparisonText(opt.label);
      if (!k || !lbl) continue;
      keySet.add(k);
      const list = labelsByKey.get(k) ?? [];
      if (!list.includes(lbl)) list.push(lbl);
      labelsByKey.set(k, list);
      if (lbl.length >= 6 && !keyByExactLabel.has(lbl)) {
        keyByExactLabel.set(lbl, k);
      }
    }
    if (keySet.size >= 2) {
      bankKeySets.push(keySet);
    }
  }

  if (bankKeySets.length === 0) {
    return false;
  }

  const rawLines = passageText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const contentLines = rawLines.filter(
    (line) =>
      !(TABLE_SEP_LINE_RE.test(line) && line.includes("---")) &&
      !HR_LINE_RE.test(line),
  );

  if (contentLines.length === 0) {
    return false;
  }

  let optionLineCount = 0;
  let headerLineCount = 0;
  const matchedOptionKeys = new Set<string>();

  for (const rawLine of contentLines) {
    // Handle Markdown pipe-table rows like `| A | It could cause injury. |`
    if (rawLine.includes("|")) {
      const cells = rawLine
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => stripMarkdownInline(c).trim());
      if (cells.length === 2) {
        const keyCand = cells[0].replace(/^[\[(]|[\]).:\-–—]+$/g, "").trim().toLowerCase();
        const labelCand = normalizeComparisonText(cells[1]);
        const expectedLabels = labelsByKey.get(keyCand);
        if (expectedLabels && expectedLabels.some((lbl) => labelsRoughlyMatch(labelCand, lbl))) {
          optionLineCount += 1;
          matchedOptionKeys.add(keyCand);
          continue;
        }
        if (
          cells[0].length <= 24 &&
          cells[1].length <= 32 &&
          !/[.!?]/.test(cells[0]) &&
          !/[.!?]/.test(cells[1])
        ) {
          headerLineCount += 1;
          continue;
        }
      }
      // Unmatched table row (e.g., extra prose or multi-column data table) -> never hide passage
      return false;
    }

    const isMarkdownHeading = /^#{1,4}\s+/.test(rawLine);
    const stripped = stripMarkdownInline(cleanMarkdownLinePrefix(rawLine)).trim();
    if (!stripped) continue;

    const optMatch = OPTION_LINE_RE.exec(stripped);
    if (optMatch) {
      const keyCand = (optMatch[1] ?? optMatch[2] ?? optMatch[3] ?? "").trim().toLowerCase();
      const restNorm = normalizeComparisonText(optMatch[4] ?? "");
      const expectedLabels = labelsByKey.get(keyCand);
      if (expectedLabels && expectedLabels.some((lbl) => labelsRoughlyMatch(restNorm, lbl))) {
        optionLineCount += 1;
        matchedOptionKeys.add(keyCand);
        continue;
      }
    }

    const fullNorm = normalizeComparisonText(stripped);
    const exactKey = keyByExactLabel.get(fullNorm);
    if (exactKey) {
      optionLineCount += 1;
      matchedOptionKeys.add(exactKey);
      continue;
    }

    if (isShortBankHeaderLine(stripped, isMarkdownHeading)) {
      headerLineCount += 1;
      continue;
    }

    // Any unmatched prose/context line disqualifies suppressing the passage
    return false;
  }

  if (optionLineCount < 2) {
    return false;
  }

  const coversAnyBank = bankKeySets.some((keySet) => {
    let hit = 0;
    for (const k of keySet) {
      if (matchedOptionKeys.has(k)) hit += 1;
    }
    return hit >= Math.max(2, Math.ceil(keySet.size * 0.6));
  });

  if (!coversAnyBank) {
    return false;
  }

  const effectiveTotal = optionLineCount + headerLineCount;
  if (effectiveTotal === 0) {
    return false;
  }
  const optionRatio = optionLineCount / effectiveTotal;

  return optionRatio >= 0.5;
}

/**
 * Resolves the optimal CD-IELTS workspace layout for an active question group:
 * - `useSplitLayout`: `true` for Reading, Writing, and Listening groups with an attached
 *   diagram/map image; `false` (spacious single-column) for all other Listening parts and Speaking.
 * - `inlineNotes`: inline `[1]` notes/table slot detection for Listening groups.
 * - `hideRedundantPassage`: `true` for single-column Listening groups whose `passageText`
 *   only duplicates the `SharedOptionBankBlock` options.
 */
export function resolveListeningGroupLayout<
  T extends ListeningLayoutQuestionLike,
>({
  skill,
  hasMediaImage,
  passageText,
  questions,
  getDisplayNumber,
  groupInstructions,
}: ResolveListeningGroupLayoutParams<T>): ListeningGroupLayoutResult<T> {
  const isListening = skill === "LISTENING";
  const useSplitLayout =
    skill === "READING" ||
    skill === "WRITING" ||
    (isListening && Boolean(hasMediaImage));

  const inlineNotes: InlineListeningNotesResult<T> = isListening
    ? parseInlineListeningNotes(passageText, questions, getDisplayNumber)
    : {
        hasInlineNotes: false,
        embeddedQuestionIds: new Set<string>(),
        embeddedByNumber: new Map<number, T>(),
        remainingQuestions: [...questions],
      };

  const hideRedundantPassage =
    isListening &&
    !hasMediaImage &&
    !inlineNotes.hasInlineNotes &&
    isPassageRedundantOptionBank(passageText, questions, groupInstructions);

  return {
    useSplitLayout,
    inlineNotes,
    hideRedundantPassage,
  };
}
