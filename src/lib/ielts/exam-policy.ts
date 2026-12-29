import { safeJsonParse } from "./sanitizer";

export type IeltsWindowCheckResult =
  | { allowed: true }
  | { allowed: false; code: "NOT_OPEN" | "DEADLINE_PASSED"; message: string };

/**
 * Checks whether an IELTS classroom assignment is currently open for starting
 * a new attempt based on optional openAt and dueAt timestamps.
 */
export function evaluateIeltsAssignmentWindow(params: {
  openAt: Date | null | undefined;
  dueAt: Date | null | undefined;
  now?: Date;
}): IeltsWindowCheckResult {
  const now = params.now ?? new Date();
  if (params.openAt && now.getTime() < params.openAt.getTime()) {
    return {
      allowed: false,
      code: "NOT_OPEN",
      message: "This IELTS assignment is not open yet.",
    };
  }
  if (params.dueAt && now.getTime() > params.dueAt.getTime()) {
    return {
      allowed: false,
      code: "DEADLINE_PASSED",
      message: "The deadline for this IELTS assignment has passed.",
    };
  }
  return { allowed: true };
}

/**
 * Returns true if navigating to or mutating `targetSkill` is forbidden because
 * `lockSections` is enabled in EXAM mode and `targetSkill` precedes `currentSkill`.
 */
export function isSectionLockedBack(params: {
  orderedSkills: readonly string[];
  currentSkill: string;
  targetSkill: string;
  lockSections: boolean;
  mode: string;
}): boolean {
  if (!params.lockSections || params.mode !== "EXAM") return false;
  const curIdx = params.orderedSkills.indexOf(params.currentSkill);
  const targetIdx = params.orderedSkills.indexOf(params.targetSkill);
  if (curIdx === -1 || targetIdx === -1) return false;
  return targetIdx < curIdx;
}

/**
 * Single authoritative rule for when IELTS answer keys / explanations can be
 * revealed to a viewer. Never leaks answer keys while IN_PROGRESS.
 */
export function canRevealIeltsAnswerKey(params: {
  isTeacher: boolean;
  status: string;
  mode: string;
  showAnswerKey: boolean;
}): boolean {
  if (params.isTeacher) return true;
  if (params.status === "IN_PROGRESS") return false;
  if (params.mode === "PRACTICE") return true;
  return params.status === "GRADED" && params.showAnswerKey;
}

/**
 * Formats a student's answer cleanly, preferring non-empty selectedOptions
 * and falling back to responseText when selectedOptionsJson is empty or "[]".
 */
export function formatStudentAnswerDisplay(
  selectedOptionsJson: string | null | undefined,
  responseText: string | null | undefined,
): string {
  if (selectedOptionsJson) {
    const selected = safeJsonParse<string[]>(selectedOptionsJson, []).filter(Boolean);
    if (selected.length > 0) return selected.join(", ");
  }
  return responseText?.trim() ?? "";
}

/**
 * Formats accepted answers for student/teacher review:
 * - MULTIPLE_CHOICE requires all listed keys, so join with ", ".
 * - Other objective question types treat entries as equivalent alternatives, so join with " / ".
 */
export function formatExpectedAnswerDisplay(
  questionType: string,
  acceptedAnswers: readonly string[],
): string | null {
  const cleaned = acceptedAnswers.map((a) => a.trim()).filter(Boolean);
  if (cleaned.length === 0) return null;
  if (questionType === "MULTIPLE_CHOICE") {
    return cleaned.join(", ");
  }
  return cleaned.join(" / ");
}
