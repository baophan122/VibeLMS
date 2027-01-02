export const REQUIRED_OPTION_TYPES = new Set<string>([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

export const OPTIONAL_WORD_BANK_TYPES = new Set<string>([
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

export const MATCHING_TYPES = new Set<string>([
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

export const VERDICT_TYPES = new Set<string>([
  "TRUE_FALSE_NOT_GIVEN",
  "YES_NO_NOT_GIVEN",
]);

export const TEXT_COMPLETION_QUESTION_TYPES = new Set<string>([
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

export interface QuestionOptionItem {
  key: string;
  label: string;
}

export const FALLBACK_TFNG_OPTIONS: readonly QuestionOptionItem[] = [
  { key: "TRUE", label: "TRUE" },
  { key: "FALSE", label: "FALSE" },
  { key: "NOT GIVEN", label: "NOT GIVEN" },
];

export const FALLBACK_YNNG_OPTIONS: readonly QuestionOptionItem[] = [
  { key: "YES", label: "YES" },
  { key: "NO", label: "NO" },
  { key: "NOT GIVEN", label: "NOT GIVEN" },
];

export interface QuestionInteractionLike {
  id?: string;
  _uid?: string;
  questionNumber?: number | null;
  type: string;
  prompt: string;
  options: readonly QuestionOptionItem[];
}

export type QuestionInteractionMode =
  | "shared_bank_matching"
  | "dropdown"
  | "radio"
  | "checkbox"
  | "verdict_pills"
  | "inline_gap"
  | "text_input"
  | "essay"
  | "speaking_audio"
  | "file_upload";

export interface InlineBlankParts {
  before: string;
  after: string;
  marker: string;
}

export type QuestionBlock<T extends QuestionInteractionLike> =
  | {
      kind: "shared_bank";
      blockKey: string;
      questionType: string;
      isLegacySingleChoiceBank: boolean;
      options: QuestionOptionItem[];
      isKeyOnlyBank: boolean;
      allowReuseHint: boolean;
      questions: Array<{
        question: T;
        indexInGroup: number;
        inlineBlank: InlineBlankParts | null;
      }>;
    }
  | {
      kind: "single";
      blockKey: string;
      question: T;
      indexInGroup: number;
      interactionMode: Exclude<QuestionInteractionMode, "shared_bank_matching">;
      isKeyOnlyBank: boolean;
      inlineBlank: InlineBlankParts | null;
    };

function normalizeOptionText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function getValidFilledOptions(
  options: readonly QuestionOptionItem[] | null | undefined,
): QuestionOptionItem[] {
  if (!Array.isArray(options) || options.length === 0) return [];
  const out: QuestionOptionItem[] = [];
  const seen = new Set<string>();
  for (const opt of options) {
    const key = (opt?.key ?? "").trim();
    const label = (opt?.label ?? "").trim();
    if (!key || !label) continue;
    const normKey = key.toLowerCase();
    if (seen.has(normKey)) continue;
    seen.add(normKey);
    out.push({ key, label });
  }
  return out;
}

/**
 * Returns effective options for rendering, ensuring TRUE_FALSE_NOT_GIVEN and
 * YES_NO_NOT_GIVEN always have their canonical 3 verdict choices even if
 * legacy DB rows stored an empty optionsJson.
 */
export function resolveEffectiveOptions(
  type: string,
  options: readonly QuestionOptionItem[] | null | undefined,
): QuestionOptionItem[] {
  const filled = getValidFilledOptions(options);
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    return filled.length >= 2 ? filled : FALLBACK_TFNG_OPTIONS.map((o) => ({ ...o }));
  }
  if (type === "YES_NO_NOT_GIVEN") {
    return filled.length >= 2 ? filled : FALLBACK_YNNG_OPTIONS.map((o) => ({ ...o }));
  }
  return filled;
}

/**
 * Returns true if the question type currently owns an editable option bank in the builder:
 * always true for choice/matching types, and true for optional word-bank completion types
 * whenever at least one option row is present.
 */
export function hasEditableOptionBank(
  type: string,
  options: readonly QuestionOptionItem[] | null | undefined,
): boolean {
  if (REQUIRED_OPTION_TYPES.has(type)) return true;
  if (OPTIONAL_WORD_BANK_TYPES.has(type)) {
    return Array.isArray(options) && options.length > 0;
  }
  return false;
}

/**
 * Returns true when an optional word-bank completion question has a usable bank
 * (>= 2 filled options with unique keys).
 */
export function hasActiveWordBank(
  type: string,
  options: readonly QuestionOptionItem[] | null | undefined,
): boolean {
  if (!OPTIONAL_WORD_BANK_TYPES.has(type)) return false;
  return getValidFilledOptions(options).length >= 2;
}

/**
 * Returns true when every option's label simply repeats its key (e.g. Map/Diagram letter
 * boxes A–I where labels appear on the image or left-pane notes).
 */
export function isKeyOnlyOptionBank(
  options: readonly QuestionOptionItem[] | null | undefined,
): boolean {
  const filled = getValidFilledOptions(options);
  if (filled.length < 2) return false;
  return filled.every((o) => normalizeOptionText(o.key) === normalizeOptionText(o.label));
}

/**
 * Formats an option for `<option>` elements and compact badges, avoiding redundant "A — A".
 */
export function formatOptionDisplayLabel(
  opt: QuestionOptionItem,
  keyOnly?: boolean,
): string {
  const key = opt.key.trim();
  const label = opt.label.trim();
  if (!label || keyOnly || normalizeOptionText(key) === normalizeOptionText(label)) {
    return key || label;
  }
  return `${key} — ${label}`;
}

/**
 * Produces a deterministic normalized signature for an option pool so consecutive questions
 * sharing the same option bank can be grouped into a single CD-IELTS shared-bank block.
 */
export function getOptionBankSignature(
  options: readonly QuestionOptionItem[] | null | undefined,
  opts?: { requireFilledLabels?: boolean },
): string | null {
  if (!Array.isArray(options) || options.length < 2) return null;
  const requireFilledLabels = opts?.requireFilledLabels ?? true;
  const seenKeys = new Set<string>();
  const parts: string[] = [];

  for (const opt of options) {
    const rawKey = (opt?.key ?? "").trim();
    const rawLabel = (opt?.label ?? "").trim();
    if (!rawKey) continue;
    if (requireFilledLabels && !rawLabel) continue;
    const normKey = rawKey.toLowerCase();
    if (seenKeys.has(normKey)) return null;
    seenKeys.add(normKey);
    parts.push(`${normKey}\u001f${normalizeOptionText(rawLabel)}`);
  }

  if (parts.length < 2) return null;
  return parts.join("\u001e");
}

const REUSE_HINT_RE =
  /(?:\b(?:use\s+any\s+(?:letter|option|heading|name|word|box|comment|phrase|feature|researcher|person|paragraph)\s+more\s+than\s+once|may\s+(?:be\s+used|use\s+\w+)\s+more\s+than\s+once|more\s+than\s+once)\b|dùng\s+(?:một\s+)?(?:chữ\s+cái|lựa\s+chọn|đáp\s+án|từ|tiêu\s+đề)?\s*nhiều\s+(?:hơn\s+một\s+)?lần|có\s+thể\s+(?:sử\s+dụng|dùng)\s+(?:lại|nhiều\s+lần)|lặp\s+lại\s+(?:chữ\s+cái|đáp\s+án|lựa\s+chọn))/i;

/**
 * Heuristic indicating whether options from a shared bank may be used across multiple questions.
 * Never hard-blocks reuse; only guides whether chips display as dimmed/used vs usage-count badges.
 */
export function detectAllowOptionReuse(
  questionCount: number,
  optionCount: number,
  instructions?: string | null,
  passageText?: string | null,
): boolean {
  if (optionCount > 0 && questionCount > optionCount) return true;
  const combined = `${instructions ?? ""}\n${passageText ?? ""}`;
  return REUSE_HINT_RE.test(combined);
}

const INLINE_BLANK_TOKEN_RE =
  /(?:_{3,}|…{2,}|\.{4,}|\[\s*\d{1,3}\s*\]|\[\s*_{2,}\s*\]|\(\s*_{2,}\s*\))/g;

/**
 * Splits a prompt containing exactly ONE blank marker (e.g. `______`, `[1]`, `[___]`)
 * into `{ before, after, marker }` for authentic inline gap-fill rendering.
 * Returns `null` when 0 or 2+ blank markers are present so rendering falls back safely.
 */
export function splitSingleInlineBlank(prompt: string): InlineBlankParts | null {
  if (!prompt || !prompt.trim()) return null;
  const matches = Array.from(prompt.matchAll(INLINE_BLANK_TOKEN_RE));
  if (matches.length !== 1) return null;
  const match = matches[0];
  if (match.index === undefined) return null;
  return {
    before: prompt.slice(0, match.index),
    after: prompt.slice(match.index + match[0].length),
    marker: match[0],
  };
}

const EXPECTED_COUNT_WORDS: Record<string, number> = {
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  hai: 2,
  ba: 3,
  "bốn": 4,
  bon: 4,
  "năm": 5,
  nam: 5,
  "sáu": 6,
  sau: 6,
};

const EXPECTED_SELECTION_RE =
  /(?:\b(?:choose|select|pick|tick|circle)\s+(two|three|four|five|six|[2-6])\s+(?:letters?|answers?|options?|statements?|reasons?|features?|things?|factors?|items?|choices?)\b|(?:chọn|tích)\s+(hai|ba|bốn|bon|năm|nam|sáu|sau|[2-6])\s+(?:chữ\s+cái|đáp\s+án|phương\s+án|lựa\s+chọn|ý|câu))/i;

/**
 * Extracts target selection count (e.g. "Choose TWO letters" -> 2) for MULTIPLE_CHOICE guidance.
 */
export function extractExpectedSelectionCount(
  prompt: string,
  instructions?: string | null,
): number | null {
  for (const source of [prompt, instructions ?? ""]) {
    if (!source) continue;
    const match = source.match(EXPECTED_SELECTION_RE);
    if (!match) continue;
    const raw = (match[1] ?? match[2] ?? "").trim().toLowerCase();
    const numeric = /^\d+$/.test(raw) ? Number(raw) : EXPECTED_COUNT_WORDS[raw];
    if (numeric && numeric >= 2 && numeric <= 10) return numeric;
  }
  return null;
}

/**
 * Resolves the optimal CD-IELTS interaction mode for a single question.
 */
export function resolveQuestionInteraction(
  question: QuestionInteractionLike,
  context?: { inSharedBank?: boolean },
): QuestionInteractionMode {
  if (question.type === "FREE_WRITING") return "essay";
  if (question.type === "SPEAKING_AUDIO") return "speaking_audio";
  if (question.type === "FILE_UPLOAD") return "file_upload";
  if (VERDICT_TYPES.has(question.type)) return "verdict_pills";
  if (question.type === "MULTIPLE_CHOICE") return "checkbox";
  if (context?.inSharedBank) return "shared_bank_matching";
  if (MATCHING_TYPES.has(question.type)) return "dropdown";
  if (OPTIONAL_WORD_BANK_TYPES.has(question.type)) {
    if (hasActiveWordBank(question.type, question.options)) {
      return "dropdown";
    }
    return splitSingleInlineBlank(question.prompt) ? "inline_gap" : "text_input";
  }
  if (question.type === "SINGLE_CHOICE") {
    const filled = getValidFilledOptions(question.options);
    return filled.length >= 6 ? "dropdown" : "radio";
  }
  if (question.type === "FILL_BLANK" || question.type === "SENTENCE_COMPLETION") {
    return splitSingleInlineBlank(question.prompt) ? "inline_gap" : "text_input";
  }
  return "text_input";
}

function stableQuestionKey(q: QuestionInteractionLike, indexInGroup: number): string {
  return q.id ?? q._uid ?? `idx-${indexInGroup}`;
}

/**
 * Groups consecutive questions that share an identical option bank into cohesive
 * `shared_bank` blocks (supporting both explicit matching/word-bank types and
 * zero-migration auto-detection of legacy/misclassified `SINGLE_CHOICE` matching runs).
 */
export function groupQuestionBlocks<T extends QuestionInteractionLike>(
  questions: readonly T[],
  context?: {
    instructions?: string | null;
    passageText?: string | null;
    mode?: "runner" | "builder";
  },
): QuestionBlock<T>[] {
  const mode = context?.mode ?? "runner";
  const blocks: QuestionBlock<T>[] = [];

  type IndexedItem = {
    question: T;
    indexInGroup: number;
    signature: string | null;
    filledOptionCount: number;
  };

  const indexed: IndexedItem[] = questions.map((question, indexInGroup) => {
    const filled = getValidFilledOptions(question.options);
    let signature: string | null = null;
    if (MATCHING_TYPES.has(question.type)) {
      signature = getOptionBankSignature(question.options, {
        requireFilledLabels: mode === "runner",
      });
    } else if (
      OPTIONAL_WORD_BANK_TYPES.has(question.type) &&
      question.options.length >= 2
    ) {
      signature = getOptionBankSignature(question.options, {
        requireFilledLabels: mode === "runner",
      });
    } else if (question.type === "SINGLE_CHOICE") {
      // Never group unfilled/placeholder SINGLE_CHOICE stubs in either runner or builder
      signature = getOptionBankSignature(question.options, {
        requireFilledLabels: true,
      });
    }
    return {
      question,
      indexInGroup,
      signature,
      filledOptionCount: filled.length,
    };
  });

  const emitSingles = (items: IndexedItem[]) => {
    for (const item of items) {
      const interactionMode = resolveQuestionInteraction(item.question, {
        inSharedBank: false,
      }) as Exclude<QuestionInteractionMode, "shared_bank_matching">;
      const inlineBlank =
        interactionMode === "inline_gap" ||
        (interactionMode === "dropdown" &&
          OPTIONAL_WORD_BANK_TYPES.has(item.question.type))
          ? splitSingleInlineBlank(item.question.prompt)
          : null;
      blocks.push({
        kind: "single",
        blockKey: `single:${stableQuestionKey(item.question, item.indexInGroup)}`,
        question: item.question,
        indexInGroup: item.indexInGroup,
        interactionMode,
        isKeyOnlyBank: isKeyOnlyOptionBank(item.question.options),
        inlineBlank,
      });
    }
  };

  let cursor = 0;
  while (cursor < indexed.length) {
    const start = indexed[cursor];
    if (!start.signature) {
      emitSingles([start]);
      cursor += 1;
      continue;
    }

    const run: IndexedItem[] = [start];
    let next = cursor + 1;
    while (
      next < indexed.length &&
      indexed[next].question.type === start.question.type &&
      indexed[next].signature === start.signature
    ) {
      run.push(indexed[next]);
      next += 1;
    }

    const isLegacySingleChoiceBank = start.question.type === "SINGLE_CHOICE";
    const qualifiesAsSharedBank = isLegacySingleChoiceBank
      ? (start.filledOptionCount >= 4 && run.length >= 2) ||
        (start.filledOptionCount >= 3 && run.length >= 3)
      : run.length >= 2;

    if (!qualifiesAsSharedBank) {
      emitSingles(run);
    } else {
      const bankOptions =
        mode === "builder"
          ? run[0].question.options.map((o) => ({ key: o.key, label: o.label }))
          : getValidFilledOptions(run[0].question.options);
      const keyOnly = isKeyOnlyOptionBank(bankOptions);
      const allowReuseHint = detectAllowOptionReuse(
        run.length,
        bankOptions.length,
        context?.instructions,
        context?.passageText,
      );
      blocks.push({
        kind: "shared_bank",
        blockKey: `bank:${stableQuestionKey(run[0].question, run[0].indexInGroup)}:${run.length}`,
        questionType: start.question.type,
        isLegacySingleChoiceBank,
        options: bankOptions,
        isKeyOnlyBank: keyOnly,
        allowReuseHint,
        questions: run.map((item) => ({
          question: item.question,
          indexInGroup: item.indexInGroup,
          inlineBlank: OPTIONAL_WORD_BANK_TYPES.has(start.question.type)
            ? splitSingleInlineBlank(item.question.prompt)
            : null,
        })),
      });
    }

    cursor = next;
  }

  return blocks;
}

export interface InstructionRequirementItem {
  id: string;
  badgeLabel: string | null;
  rangeStart: number | null;
  rangeEnd: number | null;
  body: string;
}

const REQUIREMENT_RANGE_LINE_RE =
  /^(Questions?|Qs?|Q\.?|Câu(?:\s+hỏi)?)\s*(\d{1,3})(?:\s*(?:[-–—]|to|and|&|và|đến)\s*(\d{1,3}))?(?:\s*([:.\-–—])\s*|\s+|$)(.*)$/i;

const PROSE_CONTINUATION_START_RE =
  /^(?:are|is|were|was|refer|relate|follow|belong|cover|test|based|là|thuộc|dựa)\b/i;

function formatRequirementBadgeLabel(
  rawPrefix: string,
  startNum: number,
  endNum: number | null,
): string {
  const trimmedPrefix = rawPrefix.trim();
  const isVi = /^câu/i.test(trimmedPrefix);
  const isCompactQ = /^q\.?s?$/i.test(trimmedPrefix);
  const rangeText =
    endNum != null && endNum !== startNum ? `${startNum}–${endNum}` : `${startNum}`;
  if (isVi) return `Câu ${rangeText}`;
  if (isCompactQ) return `Q${rangeText}`;
  return endNum != null && endNum !== startNum
    ? `Questions ${rangeText}`
    : `Question ${rangeText}`;
}

/**
 * Splits multi-part IELTS/Exercise group instructions (e.g.
 * "Questions 21 and 22: Choose TWO letters, A–E.\nQuestions 25–30: ...")
 * into distinct per-range requirement rows so each sub-group renders with its
 * own clearly separated badge line instead of a dense wall of text.
 */
export function parseInstructionRequirements(
  instructions: string | null | undefined,
): InstructionRequirementItem[] {
  if (!instructions || !instructions.trim()) return [];
  const rawLines = instructions
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length === 0) return [];

  const items: InstructionRequirementItem[] = [];

  for (const line of rawLines) {
    const match = line.match(REQUIREMENT_RANGE_LINE_RE);
    if (match) {
      const [, rawPrefix, startRaw, endRaw, delimiter, restRaw] = match;
      const body = (restRaw ?? "").trim();
      const startNum = Number(startRaw);
      const endNum = endRaw ? Number(endRaw) : startNum;
      const validRange =
        Number.isFinite(startNum) &&
        startNum > 0 &&
        Number.isFinite(endNum) &&
        endNum >= startNum;
      const isProseContinuation = !delimiter && body.length > 0 && PROSE_CONTINUATION_START_RE.test(body);

      if (validRange && !isProseContinuation) {
        items.push({
          id: `req-${items.length}-${startNum}-${endNum}`,
          badgeLabel: formatRequirementBadgeLabel(
            rawPrefix,
            startNum,
            endRaw ? endNum : null,
          ),
          rangeStart: startNum,
          rangeEnd: endNum,
          body,
        });
        continue;
      }
    }

    const prev = items[items.length - 1];
    if (prev) {
      prev.body = prev.body ? `${prev.body}\n${line}` : line;
    } else {
      items.push({
        id: `req-general-${items.length}`,
        badgeLabel: null,
        rangeStart: null,
        rangeEnd: null,
        body: line,
      });
    }
  }

  return items;
}
