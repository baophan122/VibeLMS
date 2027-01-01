export const OBJECTIVE_QUESTION_TYPES = new Set([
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
]);

export const MANUAL_QUESTION_TYPES = new Set(["FREE_WRITING", "SPEAKING_AUDIO", "FILE_UPLOAD"]);

const UK_US_SPELLING_PAIRS: readonly (readonly [string, string])[] = [
  ["colour", "color"],
  ["favour", "favor"],
  ["honour", "honor"],
  ["labour", "labor"],
  ["neighbour", "neighbor"],
  ["centre", "center"],
  ["theatre", "theater"],
  ["metre", "meter"],
  ["litre", "liter"],
  ["fibre", "fiber"],
  ["analyse", "analyze"],
  ["organise", "organize"],
  ["realise", "realize"],
  ["recognise", "recognize"],
  ["apologise", "apologize"],
  ["criticise", "criticize"],
  ["minimise", "minimize"],
  ["maximise", "maximize"],
  ["travelling", "traveling"],
  ["travelled", "traveled"],
  ["cancelled", "canceled"],
  ["labelled", "labeled"],
  ["modelling", "modeling"],
  ["programme", "program"],
  ["catalogue", "catalog"],
  ["dialogue", "dialog"],
  ["defence", "defense"],
  ["offence", "offense"],
  ["licence", "license"],
  ["practise", "practice"],
  ["behaviour", "behavior"],
  ["flavour", "flavor"],
  ["humour", "humor"],
  ["rumour", "rumor"],
  ["globalisation", "globalization"],
  ["urbanisation", "urbanization"],
  ["organisation", "organization"],
  ["modernisation", "modernization"],
  ["specialise", "specialize"],
  ["emphasise", "emphasize"],
  ["utilising", "utilizing"],
  ["ageing", "aging"],
  ["judgement", "judgment"],
  ["acknowledgement", "acknowledgment"],
  ["enquiry", "inquiry"],
  ["grey", "gray"],
  ["fulfil", "fulfill"],
  ["enrol", "enroll"],
  ["skilful", "skillful"],
];

const SPELLING_CANONICAL_MAP = new Map<string, string>();
for (const [uk, us] of UK_US_SPELLING_PAIRS) {
  SPELLING_CANONICAL_MAP.set(uk, us);
  SPELLING_CANONICAL_MAP.set(us, us);
}

export function normalizeTextAnswer(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\r\n/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;:!?]+$/g, "")
    .trim()
    .toLowerCase();
}

export function canonicalizeSpelling(normalized: string): string {
  return normalized
    .split(" ")
    .map((word) => SPELLING_CANONICAL_MAP.get(word) ?? word)
    .join(" ");
}

export function countWords(text: string | null | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export interface GradeableQuestion {
  type: string;
  points: number;
  maxWords?: number | null;
  acceptedAnswers: string[];
}

export interface StudentAnswerInput {
  responseText?: string | null;
  selectedOptions?: string[] | null;
}

export interface AutoGradeResult {
  isObjective: boolean;
  isCorrect: boolean | null;
  score: number | null;
  maxScore: number;
  reason?: string;
}

function canonicalizeVerdict(type: string, normalized: string): string {
  if (type === "TRUE_FALSE_NOT_GIVEN") {
    if (normalized === "t" || normalized === "true") return "true";
    if (normalized === "f" || normalized === "false") return "false";
    if (
      normalized === "ng" ||
      normalized === "n/g" ||
      normalized === "not given" ||
      normalized === "notgiven" ||
      normalized === "not_given"
    ) {
      return "not given";
    }
  } else if (type === "YES_NO_NOT_GIVEN") {
    if (normalized === "y" || normalized === "yes") return "yes";
    if (normalized === "n" || normalized === "no") return "no";
    if (
      normalized === "ng" ||
      normalized === "n/g" ||
      normalized === "not given" ||
      normalized === "notgiven" ||
      normalized === "not_given"
    ) {
      return "not given";
    }
  }
  return normalized;
}

export function gradeQuestionAnswer(
  question: GradeableQuestion,
  answer: StudentAnswerInput,
): AutoGradeResult {
  if (!OBJECTIVE_QUESTION_TYPES.has(question.type)) {
    return {
      isObjective: false,
      isCorrect: null,
      score: null,
      maxScore: question.points,
    };
  }

  const accepted =
    question.type === "MULTIPLE_CHOICE"
      ? question.acceptedAnswers
          .flatMap((a) => a.split(/[,;|]/))
          .map((a) => normalizeTextAnswer(a))
          .filter(Boolean)
      : question.acceptedAnswers
          .map((a) => canonicalizeVerdict(question.type, normalizeTextAnswer(a)))
          .filter(Boolean);
  if (accepted.length === 0) {
    return {
      isObjective: true,
      isCorrect: false,
      score: 0,
      maxScore: question.points,
      reason: "No answer key configured",
    };
  }

  if (question.type === "MULTIPLE_CHOICE") {
    const expectedSet = new Set(accepted);
    const chosen = (answer.selectedOptions ?? [])
      .map((s) => normalizeTextAnswer(s))
      .filter(Boolean);
    const chosenSet = new Set(chosen);
    if (chosenSet.size === 0) {
      return {
        isObjective: true,
        isCorrect: false,
        score: 0,
        maxScore: question.points,
        reason: "Unanswered",
      };
    }
    const isExactMatch =
      expectedSet.size === chosenSet.size && [...expectedSet].every((v) => chosenSet.has(v));
    if (isExactMatch) {
      return {
        isObjective: true,
        isCorrect: true,
        score: question.points,
        maxScore: question.points,
      };
    }
    if (expectedSet.size > 1 && question.points >= expectedSet.size) {
      const correctCount = [...chosenSet].filter((v) => expectedSet.has(v)).length;
      const excessCount = Math.max(0, chosenSet.size - expectedSet.size);
      const credited = Math.max(0, correctCount - excessCount);
      const partialScore =
        Math.round((credited / expectedSet.size) * question.points * 100) / 100;
      return {
        isObjective: true,
        isCorrect: false,
        score: partialScore,
        maxScore: question.points,
        reason: partialScore > 0 ? "Partially correct selection" : "Incorrect selection",
      };
    }
    return {
      isObjective: true,
      isCorrect: false,
      score: 0,
      maxScore: question.points,
      reason: "Incorrect selection",
    };
  }

  // Single-select choice types
  if (
    question.type === "SINGLE_CHOICE" ||
    question.type === "TRUE_FALSE_NOT_GIVEN" ||
    question.type === "YES_NO_NOT_GIVEN" ||
    question.type === "MATCHING_HEADINGS" ||
    question.type === "MATCHING_INFO"
  ) {
    const raw =
      (answer.selectedOptions && answer.selectedOptions[0]) ?? answer.responseText ?? "";
    const normalized = canonicalizeVerdict(question.type, normalizeTextAnswer(raw));
    if (!normalized) {
      return {
        isObjective: true,
        isCorrect: false,
        score: 0,
        maxScore: question.points,
        reason: "Unanswered",
      };
    }
    const isMatch = accepted.includes(normalized);
    return {
      isObjective: true,
      isCorrect: isMatch,
      score: isMatch ? question.points : 0,
      maxScore: question.points,
      reason: isMatch ? undefined : "Incorrect answer",
    };
  }

  // Text completion / short answer types
  const rawText = answer.responseText ?? "";
  const normalized = normalizeTextAnswer(rawText);
  if (!normalized) {
    return {
      isObjective: true,
      isCorrect: false,
      score: 0,
      maxScore: question.points,
      reason: "Unanswered",
    };
  }

  if (question.maxWords && question.maxWords > 0) {
    const words = countWords(normalized);
    if (words > question.maxWords) {
      return {
        isObjective: true,
        isCorrect: false,
        score: 0,
        maxScore: question.points,
        reason: `Exceeded word limit (${words}/${question.maxWords} words)`,
      };
    }
  }

  const canonical = canonicalizeSpelling(normalized);
  const isMatch = accepted.some((acc) => acc === normalized || canonicalizeSpelling(acc) === canonical);

  return {
    isObjective: true,
    isCorrect: isMatch,
    score: isMatch ? question.points : 0,
    maxScore: question.points,
    reason: isMatch ? undefined : "Does not match accepted answer",
  };
}
