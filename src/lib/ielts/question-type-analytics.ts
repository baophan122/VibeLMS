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

export interface QuestionPerformanceInput {
  type: string;
  skill?: string | null;
  points: number;
  autoIsCorrect: boolean | null;
  overrideScore: number | null;
}

export interface QuestionTypeStat {
  type: string;
  total: number;
  correct: number;
  wrong: number;
  accuracyPct: number;
  skills: string[];
}

export function isObjectiveQuestionCorrect(input: {
  points: number;
  autoIsCorrect: boolean | null;
  overrideScore: number | null;
}): boolean {
  if (input.overrideScore !== null && input.overrideScore !== undefined) {
    const pts = input.points > 0 ? input.points : 1;
    return input.overrideScore >= pts - 1e-6;
  }
  return input.autoIsCorrect === true;
}

/**
 * Aggregates objective question performance by IELTS/Exercise question type,
 * sorted weakest-first so learners and teachers immediately spot problem types.
 */
export function computeQuestionTypeBreakdown(
  items: QuestionPerformanceInput[],
): QuestionTypeStat[] {
  const buckets = new Map<
    string,
    { total: number; correct: number; skills: Set<string> }
  >();

  for (const item of items) {
    if (!OBJECTIVE_QUESTION_TYPES.has(item.type)) continue;
    // Ignore unanswered/ungraded rows where neither autoIsCorrect nor overrideScore exists
    if (item.autoIsCorrect === null && item.overrideScore === null) continue;

    let bucket = buckets.get(item.type);
    if (!bucket) {
      bucket = { total: 0, correct: 0, skills: new Set<string>() };
      buckets.set(item.type, bucket);
    }
    bucket.total += 1;
    if (isObjectiveQuestionCorrect(item)) {
      bucket.correct += 1;
    }
    if (item.skill) {
      bucket.skills.add(item.skill);
    }
  }

  return Array.from(buckets.entries())
    .map(([type, b]) => {
      const wrong = b.total - b.correct;
      const accuracyPct = b.total > 0 ? Math.round((b.correct / b.total) * 100) : 0;
      return {
        type,
        total: b.total,
        correct: b.correct,
        wrong,
        accuracyPct,
        skills: Array.from(b.skills).sort(),
      };
    })
    .sort((a, b) => a.accuracyPct - b.accuracyPct || b.wrong - a.wrong || b.total - a.total);
}

export function formatQuestionTypeLabel(
  type: string,
  locale: "en" | "vi",
): string {
  const map: Record<string, { en: string; vi: string }> = {
    SINGLE_CHOICE: { en: "Single Choice", vi: "Trắc nghiệm 1 đáp án" },
    MULTIPLE_CHOICE: { en: "Multiple Choice", vi: "Trắc nghiệm nhiều đáp án" },
    TRUE_FALSE_NOT_GIVEN: { en: "True / False / Not Given", vi: "True / False / Not Given" },
    YES_NO_NOT_GIVEN: { en: "Yes / No / Not Given", vi: "Yes / No / Not Given" },
    MATCHING_HEADINGS: { en: "Matching Headings", vi: "Nối tiêu đề (Headings)" },
    MATCHING_INFO: { en: "Matching Information", vi: "Nối thông tin" },
    FILL_BLANK: { en: "Fill in the Blank", vi: "Điền vào chỗ trống" },
    SHORT_ANSWER: { en: "Short Answer", vi: "Trả lời ngắn" },
    SENTENCE_COMPLETION: { en: "Sentence Completion", vi: "Hoàn thành câu" },
    SUMMARY_COMPLETION: { en: "Summary Completion", vi: "Hoàn thành đoạn tóm tắt" },
    TABLE_COMPLETION: { en: "Table Completion", vi: "Hoàn thành bảng" },
    DIAGRAM_LABEL: { en: "Diagram / Map Labelling", vi: "Ghi nhãn biểu đồ / bản đồ" },
  };
  const entry = map[type];
  if (entry) return entry[locale];
  return type.replace(/_/g, " ");
}
