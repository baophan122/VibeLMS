export interface RawQuestionLike {
  id: string;
  groupId: string;
  orderIndex: number;
  questionNumber: number | null;
  type: string;
  prompt: string;
  optionsJson: string | null;
  acceptedAnswersJson: string | null;
  maxWords: number | null;
  points: number;
  explanation: string | null;
}

export interface SanitizedQuestion {
  id: string;
  groupId: string;
  orderIndex: number;
  questionNumber: number | null;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  maxWords: number | null;
  points: number;
  acceptedAnswers?: string[];
  explanation?: string | null;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Strips answer keys and explanations unless explicitly allowed (post-grading with release enabled).
 */
export function sanitizeQuestionForStudent(
  q: RawQuestionLike,
  revealAnswerKey: boolean,
): SanitizedQuestion {
  const base: SanitizedQuestion = {
    id: q.id,
    groupId: q.groupId,
    orderIndex: q.orderIndex,
    questionNumber: q.questionNumber,
    type: q.type,
    prompt: q.prompt,
    options: safeJsonParse<Array<{ key: string; label: string }>>(q.optionsJson, []),
    maxWords: q.maxWords,
    points: q.points,
  };

  if (revealAnswerKey) {
    base.acceptedAnswers = safeJsonParse<string[]>(q.acceptedAnswersJson, []);
    base.explanation = q.explanation;
  }

  return base;
}
