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
 * `lockSections` is enabled in EXAM mode and `targetSkill` is invalid or precedes `currentSkill`.
 */
export function isSectionLockedBack(params: {
  orderedSkills: readonly string[];
  currentSkill: string;
  targetSkill: string;
  lockSections: boolean;
  mode: string;
}): boolean {
  if (!params.lockSections || params.mode !== "EXAM") return false;
  const targetIdx = params.orderedSkills.indexOf(params.targetSkill);
  if (targetIdx === -1) return true;
  const curIdx = params.orderedSkills.indexOf(params.currentSkill);
  if (curIdx === -1) return false;
  return targetIdx < curIdx;
}

/**
 * Returns true if mutating a response in `responseSkill` is forbidden under strict
 * `lockSections` in EXAM mode:
 * - Never allows editing skills strictly earlier than `currentSkill`.
 * - Never allows writing ahead into future skills beyond the active/target skill
 *   (prevents modifying Reading/Writing while staying parked on Listening).
 */
export function isSectionResponseForbidden(params: {
  orderedSkills: readonly string[];
  currentSkill: string;
  nextSkill?: string;
  responseSkill: string;
  lockSections: boolean;
  mode: string;
}): boolean {
  if (!params.lockSections || params.mode !== "EXAM") return false;
  const curIdx = params.orderedSkills.indexOf(params.currentSkill);
  const respIdx = params.orderedSkills.indexOf(params.responseSkill);
  if (curIdx === -1 || respIdx === -1) return true;
  if (respIdx < curIdx) return true;
  const effectiveSkill = params.nextSkill ?? params.currentSkill;
  const effectiveIdx = params.orderedSkills.indexOf(effectiveSkill);
  if (effectiveIdx === -1) return true;
  if (effectiveIdx === curIdx) {
    return respIdx !== curIdx;
  }
  return respIdx !== curIdx && respIdx !== effectiveIdx;
}

/**
 * Single authoritative rule for when IELTS answer keys / explanations can be
 * revealed to a viewer. Never leaks answer keys while IN_PROGRESS or REVISION_REQUESTED,
 * and always respects `showAnswerKey === false` on classroom assignments.
 */
export function canRevealIeltsAnswerKey(params: {
  isTeacher: boolean;
  status: string;
  mode: string;
  showAnswerKey: boolean;
}): boolean {
  if (params.isTeacher) return true;
  if (params.status === "IN_PROGRESS" || params.status === "REVISION_REQUESTED") return false;
  if (!params.showAnswerKey) return false;
  if (params.mode === "PRACTICE") return true;
  return params.status === "GRADED";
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

/**
 * Resolves a stored answer key string (e.g. "C" or "A, C" or "C / D") against a question's
 * option list to include human-readable labels in review reports (e.g. "C — Too expensive").
 * Preserves bare keys when options are empty or key-only (e.g. map letters A–I).
 */
export function formatOptionAnswerDisplay(
  rawAnswer: string | null | undefined,
  options: readonly { key: string; label: string }[] | null | undefined,
): string {
  const trimmed = rawAnswer?.trim() ?? "";
  if (!trimmed || !options || options.length === 0) return trimmed;

  const byUpperKey = new Map<string, { key: string; label: string }>();
  for (const opt of options) {
    const k = opt.key.trim();
    const l = opt.label.trim();
    if (!k || !l) continue;
    if (!byUpperKey.has(k.toUpperCase())) {
      byUpperKey.set(k.toUpperCase(), { key: k, label: l });
    }
  }
  if (byUpperKey.size === 0) return trimmed;

  const formatSingle = (tok: string): string => {
    const hit = byUpperKey.get(tok.toUpperCase());
    if (!hit) return tok;
    if (hit.key.toLowerCase() === hit.label.toLowerCase()) return hit.key;
    return `${hit.key} — ${hit.label}`;
  };

  if (trimmed.includes(" / ")) {
    return trimmed
      .split(" / ")
      .map((part) => formatSingle(part.trim()))
      .join(" / ");
  }
  if (trimmed.includes(", ")) {
    return trimmed
      .split(", ")
      .map((part) => formatSingle(part.trim()))
      .join(", ");
  }
  return formatSingle(trimmed);
}
