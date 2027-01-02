import type {
  IeltsBuilderGroup,
  IeltsBuilderQuestion,
  IeltsBuilderSection,
  IeltsSkillKey,
} from "@/lib/ielts/builder-types";
import {
  normalizeTfYnKey,
  parseSelectedOptionKeys,
} from "@/lib/ielts/answer-key-ui";
import {
  OPTIONAL_WORD_BANK_TYPES,
  REQUIRED_OPTION_TYPES,
  hasEditableOptionBank,
} from "@/lib/ielts/question-interaction";
import {
  getQuestionMarkSpan,
  getQuestionNumberSpan,
} from "@/lib/ielts/question-numbering";

export { OPTIONAL_WORD_BANK_TYPES, hasEditableOptionBank };

export const SKILL_ORDER: IeltsSkillKey[] = ["LISTENING", "READING", "WRITING", "SPEAKING"];

export const Q_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE_NOT_GIVEN",
  "YES_NO_NOT_GIVEN",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
  "FREE_WRITING",
  "SPEAKING_AUDIO",
] as const;

export const OBJECTIVE_Q_TYPES = Q_TYPES.filter(
  (qt) => qt !== "FREE_WRITING" && qt !== "SPEAKING_AUDIO",
);
export const WRITING_Q_TYPES = ["FREE_WRITING"] as const;
export const SPEAKING_Q_TYPES = ["SPEAKING_AUDIO"] as const;

export const EDITABLE_OPTION_TYPES = REQUIRED_OPTION_TYPES;

export const MATCHING_OPTION_TYPES = new Set<string>([
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

export const TEXT_COMPLETION_TYPES = new Set<string>([
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

export const READING_PASSAGE_PLACEHOLDER_DEFAULT = "Paste your reading passage text here...";

export const IELTS_BUILDER_LIMITS = {
  titleMin: 3,
  titleMax: 160,
  descriptionMax: 1000,
  sectionInstructionsMax: 3000,
  transcriptMax: 120_000,
  groupTitleMax: 200,
  groupInstructionsMax: 2000,
  passageMax: 30_000,
  promptMax: 4000,
  explanationMax: 2000,
  optionKeyMax: 20,
  optionLabelMax: 500,
  maxGroupsPerSection: 40,
  maxQuestionsPerGroup: 100,
  maxOptionsPerQuestion: 30,
  maxQuestionNumber: 200,
  minPoints: 1,
  maxPoints: 10,
} as const;

export const SPEAKING_PART_PRESETS: Record<1 | 2 | 3, { prepSec: number; talkSec: number }> = {
  1: { prepSec: 0, talkSec: 45 },
  2: { prepSec: 60, talkSec: 120 },
  3: { prepSec: 0, talkSec: 60 },
};

export const WRITING_TASK_PRESETS: Record<
  1 | 2,
  { minWords: number; recommendedMinutes: number }
> = {
  1: { minWords: 150, recommendedMinutes: 20 },
  2: { minWords: 250, recommendedMinutes: 40 },
};

export interface InternalOption {
  key: string;
  label: string;
  _uid: string;
}

export interface InternalQuestion extends Omit<IeltsBuilderQuestion, "options"> {
  _uid: string;
  options: InternalOption[];
}

export interface InternalGroup extends Omit<IeltsBuilderGroup, "questions"> {
  _uid: string;
  questions: InternalQuestion[];
}

export interface InternalSection extends Omit<IeltsBuilderSection, "groups"> {
  groups: InternalGroup[];
}

export interface ReconciledSavedSection {
  id: string;
  skill: string;
  groups: Array<{
    id: string;
    orderIndex: number;
    questions: Array<{
      id: string;
      orderIndex: number;
      questionNumber: number | null;
    }>;
  }>;
}

const ROMAN_OPTION_KEYS = [
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
  "xiii",
  "xiv",
  "xv",
] as const;

const ROMAN_OPTION_KEY_SET = new Set<string>(ROMAN_OPTION_KEYS);

export function getNextOptionKey(options: Array<{ key: string }>, type?: string): string {
  const nonEmptyKeys = options.map((o) => o.key.trim()).filter(Boolean);
  const usedLower = new Set(nonEmptyKeys.map((k) => k.toLowerCase()));
  const allRoman =
    nonEmptyKeys.length > 0 &&
    nonEmptyKeys.every((k) => ROMAN_OPTION_KEY_SET.has(k.toLowerCase())) &&
    (type === "MATCHING_HEADINGS" || nonEmptyKeys.some((k) => k === k.toLowerCase()));

  const useRoman =
    (type === "MATCHING_HEADINGS" && (nonEmptyKeys.length === 0 || allRoman)) ||
    (type !== "SINGLE_CHOICE" && type !== "MULTIPLE_CHOICE" && allRoman);

  if (useRoman) {
    for (const roman of ROMAN_OPTION_KEYS) {
      if (!usedLower.has(roman)) return roman;
    }
  }

  const usedUpper = new Set(nonEmptyKeys.map((k) => k.toUpperCase()));
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i);
    if (!usedUpper.has(letter)) return letter;
  }
  let n = 1;
  while (usedUpper.has(String(n))) n++;
  return String(n);
}

export function getNextQuestionNumber(section: {
  groups: Array<{ questions: Array<{ questionNumber: number }> }>;
}): number {
  let maxNum = 0;
  for (const g of section.groups) {
    for (const q of g.questions) {
      if (Number.isFinite(q.questionNumber) && q.questionNumber > maxNum) {
        maxNum = q.questionNumber;
      }
    }
  }
  return Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, maxNum + 1);
}

/**
 * Computes a clean sequential fallback number for a question whose number input
 * was cleared on blur (preserving running sequence across passages/parts instead
 * of resetting Passage 2+ back to 1).
 */
export function computeFallbackQuestionNumber(
  section: { groups: Array<{ questions: Array<{ questionNumber: number }> }> },
  groupIndex: number,
  questionIndex: number,
): number {
  let countBefore = 0;
  let maxBefore = 0;
  for (let gi = 0; gi < section.groups.length; gi++) {
    const qs = section.groups[gi]?.questions ?? [];
    const limit = gi < groupIndex ? qs.length : gi === groupIndex ? questionIndex : 0;
    for (let qi = 0; qi < limit; qi++) {
      countBefore += 1;
      const num = qs[qi]?.questionNumber;
      if (Number.isFinite(num) && num > maxBefore) {
        maxBefore = num;
      }
    }
    if (gi >= groupIndex) break;
  }
  const candidate = Math.max(countBefore + 1, maxBefore > 0 ? maxBefore + 1 : 1);
  return Math.min(IELTS_BUILDER_LIMITS.maxQuestionNumber, Math.max(1, candidate));
}

export function isFixedVerdictOptionSet(options: Array<{ key: string }>): boolean {
  if (options.length !== 3) return false;
  const keys = options.map((o) => o.key.trim().toUpperCase());
  const isTfng = keys[0] === "TRUE" && keys[1] === "FALSE" && keys[2] === "NOT GIVEN";
  const isYnng = keys[0] === "YES" && keys[1] === "NO" && keys[2] === "NOT GIVEN";
  return isTfng || isYnng;
}

export function sanitizeAnswersForType(
  nextType: string,
  currentText: string,
  options: Array<{ key: string; label?: string }> = [],
): string {
  if (nextType === "FREE_WRITING" || nextType === "SPEAKING_AUDIO") {
    return "";
  }
  if (nextType === "TRUE_FALSE_NOT_GIVEN" || nextType === "YES_NO_NOT_GIVEN") {
    return normalizeTfYnKey(nextType, currentText);
  }
  if (nextType === "MULTIPLE_CHOICE") {
    const validUpper = new Map<string, string>();
    for (const o of options) {
      const k = o.key.trim();
      if (k && !validUpper.has(k.toUpperCase())) validUpper.set(k.toUpperCase(), k);
    }
    if (validUpper.size === 0) return "";
    const parsed = parseSelectedOptionKeys(currentText, options);
    const matched = parsed
      .map((tok) => validUpper.get(tok.trim().toUpperCase()))
      .filter((v): v is string => Boolean(v));
    return Array.from(new Set(matched)).join("|");
  }
  const isOptionalWordBank = OPTIONAL_WORD_BANK_TYPES.has(nextType) && options.length > 0;
  if (
    nextType === "SINGLE_CHOICE" ||
    nextType === "MATCHING_HEADINGS" ||
    nextType === "MATCHING_INFO" ||
    isOptionalWordBank
  ) {
    const validUpper = new Map<string, string>();
    const labelToKey = new Map<string, string>();
    for (const o of options) {
      const k = o.key.trim();
      if (!k) continue;
      if (!validUpper.has(k.toUpperCase())) validUpper.set(k.toUpperCase(), k);
      if (isOptionalWordBank) {
        const normLabel = (o.label ?? "").trim().replace(/\s+/g, " ").toUpperCase();
        if (normLabel && !labelToKey.has(normLabel)) {
          labelToKey.set(normLabel, k);
        }
      }
    }
    if (validUpper.size === 0) return "";
    const tokens = currentText
      .split(/[|,;]/)
      .map((p) => p.trim())
      .filter(Boolean);
    for (const tok of tokens) {
      const keyMatch = validUpper.get(tok.toUpperCase());
      if (keyMatch) return keyMatch;
    }
    if (isOptionalWordBank) {
      for (const tok of tokens) {
        const labelMatch = labelToKey.get(tok.replace(/\s+/g, " ").toUpperCase());
        if (labelMatch) return labelMatch;
      }
    }
    return "";
  }
  return currentText;
}

export function syncAnswersOnOptionKeyRename(
  type: string,
  acceptedAnswersText: string,
  oldKey: string,
  newKey: string,
  nextOptions: Array<{ key: string }>,
): string {
  const prevTrimmed = oldKey.trim();
  const nextTrimmed = newKey.trim();
  if (!prevTrimmed || prevTrimmed.toUpperCase() === nextTrimmed.toUpperCase()) {
    // Even if only casing changed, preserve canonical casing in answer key
    if (!prevTrimmed || prevTrimmed === nextTrimmed) return acceptedAnswersText;
  }
  if (!acceptedAnswersText.trim()) return acceptedAnswersText;

  if (type === "MULTIPLE_CHOICE") {
    const tokens = parseSelectedOptionKeys(acceptedAnswersText, [
      ...nextOptions,
      { key: prevTrimmed },
    ]);
    const replaced = tokens
      .map((tok) =>
        tok.trim().toUpperCase() === prevTrimmed.toUpperCase() ? nextTrimmed : tok.trim(),
      )
      .filter(Boolean);
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const tok of replaced) {
      const upper = tok.toUpperCase();
      if (seen.has(upper)) continue;
      seen.add(upper);
      deduped.push(tok);
    }
    return deduped.join("|");
  }

  if (
    type === "SINGLE_CHOICE" ||
    type === "MATCHING_HEADINGS" ||
    type === "MATCHING_INFO" ||
    OPTIONAL_WORD_BANK_TYPES.has(type)
  ) {
    const parts = acceptedAnswersText
      .split("|")
      .map((p) => p.trim())
      .filter(Boolean)
      .map((tok) =>
        tok.toUpperCase() === prevTrimmed.toUpperCase() ? nextTrimmed : tok,
      )
      .filter(Boolean);
    return Array.from(new Set(parts)).join("|");
  }

  return acceptedAnswersText;
}

export function pruneAnswerOnOptionDelete(
  type: string,
  acceptedAnswersText: string,
  deletedKey: string,
  remainingOptions: Array<{ key: string }>,
): string {
  const delTrimmed = deletedKey.trim();
  if (!delTrimmed || !acceptedAnswersText.trim()) return acceptedAnswersText;

  // If another remaining option still uses the same key, don't prune
  if (remainingOptions.some((o) => o.key.trim().toUpperCase() === delTrimmed.toUpperCase())) {
    return acceptedAnswersText;
  }

  if (type === "MULTIPLE_CHOICE") {
    const tokens = parseSelectedOptionKeys(acceptedAnswersText, [
      ...remainingOptions,
      { key: delTrimmed },
    ]);
    return tokens
      .filter((tok) => tok.trim().toUpperCase() !== delTrimmed.toUpperCase())
      .join("|");
  }

  if (
    type === "SINGLE_CHOICE" ||
    type === "MATCHING_HEADINGS" ||
    type === "MATCHING_INFO" ||
    OPTIONAL_WORD_BANK_TYPES.has(type)
  ) {
    return acceptedAnswersText
      .split("|")
      .map((p) => p.trim())
      .filter((p) => p.length > 0 && p.toUpperCase() !== delTrimmed.toUpperCase())
      .join("|");
  }

  return acceptedAnswersText;
}

export function transitionQuestionType(
  question: InternalQuestion,
  nextType: string,
  createOptionUid: () => string,
): InternalQuestion {
  let nextOptions: InternalOption[];

  if (EDITABLE_OPTION_TYPES.has(nextType)) {
    const needsFreshChoiceOptions =
      question.options.length === 0 || isFixedVerdictOptionSet(question.options);
    if (needsFreshChoiceOptions) {
      const defaultKeys =
        nextType === "MATCHING_HEADINGS" ? ["i", "ii", "iii", "iv"] : ["A", "B", "C", "D"];
      nextOptions = defaultKeys.map((key) => ({ key, label: "", _uid: createOptionUid() }));
    } else {
      nextOptions = question.options;
    }
  } else if (OPTIONAL_WORD_BANK_TYPES.has(nextType)) {
    const hasFilledOption = question.options.some((o) => o.label.trim().length > 0);
    nextOptions =
      isFixedVerdictOptionSet(question.options) || !hasFilledOption ? [] : question.options;
  } else {
    nextOptions = [];
  }

  const keepsMaxWords =
    TEXT_COMPLETION_TYPES.has(nextType) &&
    !(OPTIONAL_WORD_BANK_TYPES.has(nextType) && nextOptions.length > 0);

  return {
    ...question,
    type: nextType,
    maxWords: keepsMaxWords ? question.maxWords : "",
    options: nextOptions,
    acceptedAnswersText: sanitizeAnswersForType(
      nextType,
      question.acceptedAnswersText,
      nextOptions,
    ),
  };
}

export function resolveSpeakingPartNumber(
  group: Pick<IeltsBuilderGroup, "title" | "promptMeta">,
  groupIndex: number,
): 1 | 2 | 3 {
  const rawPart = group.promptMeta?.part;
  if (typeof rawPart === "number" && Number.isFinite(rawPart)) {
    const rounded = Math.round(rawPart);
    if (rounded === 1 || rounded === 2 || rounded === 3) return rounded;
  }
  const title = group.title ?? "";
  if (/\bpart\s*1\b/i.test(title)) return 1;
  if (/\bpart\s*2\b/i.test(title)) return 2;
  if (/\bpart\s*3\b/i.test(title)) return 3;
  return Math.min(3, Math.max(1, groupIndex + 1)) as 1 | 2 | 3;
}

export function resolveWritingTaskSlotNumber(
  group: Pick<IeltsBuilderGroup, "title" | "promptMeta">,
  groupIndex: number,
): 1 | 2 {
  const rawSlot = group.promptMeta?.taskNumber;
  if (rawSlot === 1 || rawSlot === 2) return rawSlot;
  if (typeof rawSlot === "number" && Number.isFinite(rawSlot)) {
    const rounded = Math.round(rawSlot);
    if (rounded === 1 || rounded === 2) return rounded;
  }
  const title = group.title ?? "";
  if (/\btask\s*2\b/i.test(title) && !/\btask\s*1\b/i.test(title)) return 2;
  if (/\btask\s*1\b/i.test(title) && !/\btask\s*2\b/i.test(title)) return 1;
  return groupIndex === 0 ? 1 : 2;
}

export function clampPromptMeta(
  skill: IeltsSkillKey,
  meta: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!meta) return null;
  const next: Record<string, unknown> = { ...meta };
  const clampField = (key: string, min: number, max: number) => {
    const val = next[key];
    if (val === undefined || val === null || val === "") {
      delete next[key];
      return;
    }
    const n = Number(val);
    if (!Number.isFinite(n)) {
      delete next[key];
      return;
    }
    next[key] = Math.min(max, Math.max(min, Math.round(n)));
  };
  if (skill === "WRITING") {
    clampField("taskNumber", 1, 2);
    clampField("minWords", 50, 1000);
    clampField("recommendedMinutes", 5, 120);
  } else if (skill === "SPEAKING") {
    clampField("part", 1, 3);
    clampField("prepSec", 0, 300);
    clampField("talkSec", 15, 600);
  }
  return Object.keys(next).length > 0 ? next : null;
}

export function isPlaceholderOrEmptyPassage(passageText: string): boolean {
  const trimmed = passageText.trim();
  if (!trimmed) return true;
  return trimmed.toLowerCase() === READING_PASSAGE_PLACEHOLDER_DEFAULT.toLowerCase();
}

/**
 * Reconciles persisted database IDs returned by PUT /api/ielts/tests/[testId]
 * into the live client sections array so subsequent saves never treat freshly
 * created groups/questions as new inserts (avoiding DB ID churn and 409 errors).
 */
export function reconcileSavedSectionIds(
  currentSections: InternalSection[],
  savedSections: ReconciledSavedSection[] | undefined | null,
): InternalSection[] {
  if (!Array.isArray(savedSections) || savedSections.length === 0) {
    return currentSections;
  }
  const bySkill = new Map(savedSections.map((s) => [s.skill, s]));
  return currentSections.map((sec) => {
    const matchedSec = bySkill.get(sec.skill);
    if (!matchedSec) return sec;
    const sortedGroups = [...matchedSec.groups].sort((a, b) => a.orderIndex - b.orderIndex);
    return {
      ...sec,
      id: matchedSec.id,
      groups: sec.groups.map((grp, gi) => {
        const matchedGrp = sortedGroups[gi];
        if (!matchedGrp) return grp;
        const sortedQs = [...matchedGrp.questions].sort((a, b) => a.orderIndex - b.orderIndex);
        return {
          ...grp,
          id: matchedGrp.id,
          questions: grp.questions.map((q, qi) => {
            const matchedQ = sortedQs[qi];
            return matchedQ ? { ...q, id: matchedQ.id } : q;
          }),
        };
      }),
    };
  });
}

export function isQuestionAnswerKeyValidForOptions(
  type: string,
  acceptedAnswersText: string,
  options: Array<{ key: string; label?: string }>,
): boolean {
  const trimmed = acceptedAnswersText.trim();
  if (!trimmed) return false;
  if (type === "TRUE_FALSE_NOT_GIVEN" || type === "YES_NO_NOT_GIVEN") {
    return normalizeTfYnKey(type, trimmed).length > 0;
  }
  const hasWordBank = OPTIONAL_WORD_BANK_TYPES.has(type) && options.length > 0;
  if (!EDITABLE_OPTION_TYPES.has(type) && !hasWordBank) return true;

  const validUpper = new Set(
    options.map((o) => o.key.trim().toUpperCase()).filter(Boolean),
  );
  if (validUpper.size === 0) return false;

  if (type === "MULTIPLE_CHOICE") {
    const keys = parseSelectedOptionKeys(trimmed, options);
    return keys.length > 0 && keys.every((k) => validUpper.has(k.trim().toUpperCase()));
  }

  const validLabelUpper = hasWordBank
    ? new Set(
        options
          .map((o) => (o.label ?? "").trim().replace(/\s+/g, " ").toUpperCase())
          .filter(Boolean),
      )
    : null;

  const tokens = trimmed
    .split("|")
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    tokens.length > 0 &&
    tokens.every((tok) => {
      const norm = tok.replace(/\s+/g, " ").toUpperCase();
      return validUpper.has(norm) || Boolean(validLabelUpper?.has(norm));
    })
  );
}

export type ReadinessSeverity = "error" | "warning" | "info";

export type ReadinessIssueCode =
  | "TITLE_TOO_SHORT"
  | "TITLE_TOO_LONG"
  | "MISSING_AUDIO"
  | "MISSING_PART_AUDIO"
  | "MISSING_ANSWER_KEYS"
  | "INVALID_OPTIONS"
  | "EMPTY_PASSAGE"
  | "EMPTY_PROMPTS"
  | "DUPLICATE_QUESTION_NUMBERS"
  | "QUESTION_COUNT_BENCHMARK"
  | "EXTRA_WRITING_TASKS"
  | "SCHEMA_LIMIT";

export interface IeltsReadinessIssue {
  id: string;
  severity: ReadinessSeverity;
  code: ReadinessIssueCode;
  skill?: IeltsSkillKey;
  groupIndex?: number;
  questionIndex?: number;
  count?: number;
  total?: number;
  partLabel?: string;
  detail?: string;
}

export interface SkillReadinessSummary {
  present: boolean;
  questionCount: number;
  totalPoints: number;
  missingAnswerKeys: number;
  emptyPrompts: number;
  hasAudio: boolean;
  missingAudioParts: number;
  totalGroups: number;
  blockingCount: number;
  warningCount: number;
}

export interface IeltsReadinessReport {
  readyToPublish: boolean;
  blockingCount: number;
  warningCount: number;
  totalActionableCount: number;
  issues: IeltsReadinessIssue[];
  skillSummaries: Record<IeltsSkillKey, SkillReadinessSummary>;
}

export function evaluateIeltsTestReadiness(input: {
  title: string;
  description?: string;
  sections: Array<
    Pick<
      IeltsBuilderSection,
      "skill" | "audioMode" | "audioFileId" | "instructions" | "transcript"
    > & {
      groups: Array<
        Pick<
          IeltsBuilderGroup,
          "title" | "instructions" | "passageText" | "audioFileId" | "promptMeta"
        > & {
          questions: Array<
            Pick<
              IeltsBuilderQuestion,
              "questionNumber" | "type" | "prompt" | "acceptedAnswersText" | "points" | "explanation"
            > & {
              options: Array<{ key: string; label: string }>;
            }
          >;
        }
      >;
    }
  >;
}): IeltsReadinessReport {
  const issues: IeltsReadinessIssue[] = [];
  const emptySummary = (): SkillReadinessSummary => ({
    present: false,
    questionCount: 0,
    totalPoints: 0,
    missingAnswerKeys: 0,
    emptyPrompts: 0,
    hasAudio: false,
    missingAudioParts: 0,
    totalGroups: 0,
    blockingCount: 0,
    warningCount: 0,
  });

  const skillSummaries: Record<IeltsSkillKey, SkillReadinessSummary> = {
    LISTENING: emptySummary(),
    READING: emptySummary(),
    WRITING: emptySummary(),
    SPEAKING: emptySummary(),
  };

  const trimmedTitle = input.title.trim();
  if (trimmedTitle.length < IELTS_BUILDER_LIMITS.titleMin) {
    issues.push({
      id: "title-short",
      severity: "error",
      code: "TITLE_TOO_SHORT",
    });
  } else if (trimmedTitle.length > IELTS_BUILDER_LIMITS.titleMax) {
    issues.push({
      id: "title-long",
      severity: "error",
      code: "TITLE_TOO_LONG",
      count: trimmedTitle.length,
      total: IELTS_BUILDER_LIMITS.titleMax,
    });
  }

  if ((input.description ?? "").length > IELTS_BUILDER_LIMITS.descriptionMax) {
    issues.push({
      id: "desc-long",
      severity: "error",
      code: "SCHEMA_LIMIT",
      detail: "description",
    });
  }

  for (const sec of input.sections) {
    const summary = skillSummaries[sec.skill];
    summary.present = true;
    summary.totalGroups = sec.groups.length;
    const isObjective = sec.skill === "LISTENING" || sec.skill === "READING";

    if ((sec.instructions ?? "").length > IELTS_BUILDER_LIMITS.sectionInstructionsMax) {
      issues.push({
        id: `${sec.skill}-instr-limit`,
        severity: "error",
        code: "SCHEMA_LIMIT",
        skill: sec.skill,
        detail: "sectionInstructions",
      });
      summary.blockingCount += 1;
    }

    if (
      sec.skill === "LISTENING" &&
      (sec.transcript ?? "").length > IELTS_BUILDER_LIMITS.transcriptMax
    ) {
      issues.push({
        id: `${sec.skill}-transcript-limit`,
        severity: "error",
        code: "SCHEMA_LIMIT",
        skill: sec.skill,
        detail: "transcript",
      });
      summary.blockingCount += 1;
    }

    if (sec.groups.length > IELTS_BUILDER_LIMITS.maxGroupsPerSection) {
      issues.push({
        id: `${sec.skill}-groups-limit`,
        severity: "error",
        code: "SCHEMA_LIMIT",
        skill: sec.skill,
        detail: "groups",
      });
      summary.blockingCount += 1;
    }

    if (sec.skill === "LISTENING") {
      if ((sec.audioMode ?? "SINGLE") === "PER_SECTION") {
        const missingParts = sec.groups.filter((g) => !g.audioFileId).length;
        summary.missingAudioParts = missingParts;
        summary.hasAudio = sec.groups.length > 0 && missingParts === 0;
        if (missingParts > 0) {
          const firstMissingIdx = sec.groups.findIndex((g) => !g.audioFileId);
          issues.push({
            id: "listening-missing-part-audio",
            severity: "warning",
            code: "MISSING_PART_AUDIO",
            skill: "LISTENING",
            groupIndex: firstMissingIdx >= 0 ? firstMissingIdx : 0,
            count: missingParts,
            total: sec.groups.length,
          });
          summary.warningCount += 1;
        }
      } else {
        summary.hasAudio = Boolean(sec.audioFileId);
        if (!sec.audioFileId) {
          issues.push({
            id: "listening-missing-audio",
            severity: "warning",
            code: "MISSING_AUDIO",
            skill: "LISTENING",
            groupIndex: 0,
          });
          summary.warningCount += 1;
        }
      }
    }

    let firstMissingKeyGroupIdx = -1;
    let firstEmptyPromptGroupIdx = -1;
    let firstInvalidOptGroupIdx = -1;
    let firstInvalidOptQIdx = -1;
    let invalidOptCount = 0;
    let objectiveMarkSpanCount = 0;
    const seenQNums = new Set<number>();
    let duplicateQNumCount = 0;
    let firstDupGroupIdx = -1;

    sec.groups.forEach((grp, gi) => {
      if (grp.questions.length > IELTS_BUILDER_LIMITS.maxQuestionsPerGroup) {
        issues.push({
          id: `${sec.skill}-g${gi}-q-limit`,
          severity: "error",
          code: "SCHEMA_LIMIT",
          skill: sec.skill,
          groupIndex: gi,
          detail: "questions",
        });
        summary.blockingCount += 1;
      }

      if (grp.passageText.length > IELTS_BUILDER_LIMITS.passageMax) {
        issues.push({
          id: `${sec.skill}-g${gi}-passage-limit`,
          severity: "error",
          code: "SCHEMA_LIMIT",
          skill: sec.skill,
          groupIndex: gi,
          detail: "passage",
        });
        summary.blockingCount += 1;
      }

      if (sec.skill === "READING" && isPlaceholderOrEmptyPassage(grp.passageText)) {
        issues.push({
          id: `reading-empty-passage-${gi}`,
          severity: "warning",
          code: "EMPTY_PASSAGE",
          skill: "READING",
          groupIndex: gi,
          partLabel: grp.title.trim() || String(gi + 1),
        });
        summary.warningCount += 1;
      }

      grp.questions.forEach((q, qi) => {
        summary.questionCount += 1;
        if (isObjective) {
          objectiveMarkSpanCount += getQuestionMarkSpan(q);
        }
        const pts = Number(q.points);
        summary.totalPoints +=
          Number.isFinite(pts) && pts > 0 ? pts : isObjective ? 1 : 9;

        const promptTrimmed = q.prompt.trim();
        const isWritingWithPassage =
          sec.skill === "WRITING" && grp.passageText.trim().length > 0;
        if (!promptTrimmed && !isWritingWithPassage) {
          summary.emptyPrompts += 1;
          if (firstEmptyPromptGroupIdx < 0) firstEmptyPromptGroupIdx = gi;
        }

        if (isObjective) {
          if (Number.isFinite(q.questionNumber) && q.questionNumber > 0) {
            const span = getQuestionNumberSpan(q, q.questionNumber);
            let hasOverlap = false;
            for (const num of span.numbers) {
              if (seenQNums.has(num)) {
                hasOverlap = true;
              } else {
                seenQNums.add(num);
              }
            }
            if (hasOverlap) {
              duplicateQNumCount += 1;
              if (firstDupGroupIdx < 0) firstDupGroupIdx = gi;
            }
          }

          if (hasEditableOptionBank(q.type, q.options)) {
            const validOpts = q.options
              .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
              .filter((o) => o.key && o.label);
            const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
            if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
              invalidOptCount += 1;
              if (firstInvalidOptGroupIdx < 0) {
                firstInvalidOptGroupIdx = gi;
                firstInvalidOptQIdx = qi;
              }
            }
          }

          if (!isQuestionAnswerKeyValidForOptions(q.type, q.acceptedAnswersText, q.options)) {
            summary.missingAnswerKeys += 1;
            if (firstMissingKeyGroupIdx < 0) firstMissingKeyGroupIdx = gi;
          }
        }
      });
    });

    if (invalidOptCount > 0) {
      issues.push({
        id: `${sec.skill}-invalid-options`,
        severity: "error",
        code: "INVALID_OPTIONS",
        skill: sec.skill,
        groupIndex: firstInvalidOptGroupIdx,
        questionIndex: firstInvalidOptQIdx,
        count: invalidOptCount,
      });
      summary.blockingCount += 1;
    }

    if (summary.emptyPrompts > 0) {
      issues.push({
        id: `${sec.skill}-empty-prompts`,
        severity: "error",
        code: "EMPTY_PROMPTS",
        skill: sec.skill,
        groupIndex: firstEmptyPromptGroupIdx,
        count: summary.emptyPrompts,
      });
      summary.blockingCount += 1;
    }

    if (summary.missingAnswerKeys > 0) {
      issues.push({
        id: `${sec.skill}-missing-keys`,
        severity: "warning",
        code: "MISSING_ANSWER_KEYS",
        skill: sec.skill,
        groupIndex: firstMissingKeyGroupIdx,
        count: summary.missingAnswerKeys,
      });
      summary.warningCount += 1;
    }

    if (duplicateQNumCount > 0) {
      issues.push({
        id: `${sec.skill}-dup-qnum`,
        severity: "warning",
        code: "DUPLICATE_QUESTION_NUMBERS",
        skill: sec.skill,
        groupIndex: firstDupGroupIdx,
        count: duplicateQNumCount,
      });
      summary.warningCount += 1;
    }

    if (sec.skill === "WRITING" && summary.questionCount > 2) {
      issues.push({
        id: "writing-extra-tasks",
        severity: "warning",
        code: "EXTRA_WRITING_TASKS",
        skill: "WRITING",
        groupIndex: 0,
        count: summary.questionCount,
      });
      summary.warningCount += 1;
    }

    if (isObjective && objectiveMarkSpanCount !== 40) {
      issues.push({
        id: `${sec.skill}-benchmark`,
        severity: "info",
        code: "QUESTION_COUNT_BENCHMARK",
        skill: sec.skill,
        count: objectiveMarkSpanCount,
        total: 40,
      });
    }
  }

  const blockingCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  return {
    readyToPublish: blockingCount === 0 && warningCount === 0,
    blockingCount,
    warningCount,
    totalActionableCount: blockingCount + warningCount,
    issues,
    skillSummaries,
  };
}
