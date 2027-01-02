import { safeJsonParse } from "./sanitizer";
import { resolveWritingTaskSlots, type WritingTaskSlotItem } from "./writing-slots";

export interface ScopableGroup {
  id: string;
  promptMetaJson?: string | null;
  promptMeta?: {
    recommendedMinutes?: number;
    minWords?: number;
    prepSec?: number;
    talkSec?: number;
  } | null;
  questionCount?: number;
  questions?: readonly unknown[];
  _count?: { questions: number };
}

export interface ScopableSection<TGrp extends ScopableGroup = ScopableGroup> {
  skill: string;
  durationSec: number;
  audioMode?: string | null;
  groups: TGrp[];
}

export interface ScopeDurationOptions {
  mode?: "EXAM" | "PRACTICE";
}

export type ResolveSelectedGroupsResult =
  | { ok: true; isPartial: boolean; selectedGroupIds: string[] | null }
  | { ok: false; error: string };

export function getGroupQuestionCount(grp: ScopableGroup): number {
  if (typeof grp.questionCount === "number" && Number.isFinite(grp.questionCount)) {
    return Math.max(0, grp.questionCount);
  }
  if (Array.isArray(grp.questions)) {
    return grp.questions.length;
  }
  if (typeof grp._count?.questions === "number" && Number.isFinite(grp._count.questions)) {
    return Math.max(0, grp._count.questions);
  }
  return 0;
}

function readGroupRecommendedMinutes(grp: ScopableGroup): number | null {
  const meta =
    grp.promptMeta ??
    (grp.promptMetaJson
      ? safeJsonParse<{ recommendedMinutes?: number } | null>(grp.promptMetaJson, null)
      : null);
  const mins = meta?.recommendedMinutes;
  if (typeof mins === "number" && Number.isFinite(mins) && mins > 0) {
    return Math.round(mins);
  }
  return null;
}

/**
 * Computes a realistic duration (in seconds) for a section when only a subset
 * of its parts/passages/tasks are selected.
 * - Full selection keeps the exact configured `section.durationSec`.
 * - Single-track Listening in Exam Mode preserves the full `section.durationSec`
 *   because the audio cannot be seeked and must not auto-submit before later parts play.
 * - Partial Writing uses each selected task's `recommendedMinutes` when present.
 * - Partial Listening/Reading/Speaking scales proportionally by question count
 *   (falling back to part count), rounded to whole minutes (>= 60s).
 */
export function computeScopedSectionDurationSec<TGrp extends ScopableGroup>(
  section: ScopableSection<TGrp>,
  selectedGroups: readonly TGrp[],
  options?: ScopeDurationOptions,
): number {
  if (selectedGroups.length === 0) return 0;
  if (selectedGroups.length >= section.groups.length) return section.durationSec;

  if (
    section.skill === "LISTENING" &&
    section.audioMode === "SINGLE" &&
    options?.mode === "EXAM"
  ) {
    return section.durationSec;
  }

  if (section.skill === "WRITING") {
    const recMins = selectedGroups.map(readGroupRecommendedMinutes);
    if (recMins.every((m): m is number => m !== null)) {
      const totalSec = recMins.reduce((sum, m) => sum + m, 0) * 60;
      return Math.min(section.durationSec, Math.max(60, totalSec));
    }
  }

  const totalQ = section.groups.reduce((sum, g) => sum + getGroupQuestionCount(g), 0);
  const selectedQ = selectedGroups.reduce((sum, g) => sum + getGroupQuestionCount(g), 0);
  const ratio =
    totalQ > 0 && selectedQ > 0
      ? selectedQ / totalQ
      : selectedGroups.length / Math.max(1, section.groups.length);

  const scaledMin = Math.max(1, Math.round((section.durationSec / 60) * ratio));
  return Math.min(section.durationSec, scaledMin * 60);
}

/**
 * Safely parses `IeltsAttempt.selectedGroupIdsJson` or `IeltsAssignment.assignedGroupIdsJson`.
 * Returns `null` for full-test scope (null, empty, or invalid JSON).
 */
export function parseSelectedGroupIds(rawJson: string | null | undefined): string[] | null {
  if (!rawJson) return null;
  const parsed = safeJsonParse<unknown>(rawJson, null);
  if (!Array.isArray(parsed)) return null;
  const ids = parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return ids.length > 0 ? Array.from(new Set(ids)) : null;
}

/**
 * Validates requested group IDs against the test's sections & groups.
 * Normalizes selecting all groups to `{ isPartial: false, selectedGroupIds: null }`.
 */
export function resolveSelectedGroupIds<TGrp extends ScopableGroup>(
  sections: readonly ScopableSection<TGrp>[],
  requestedGroupIds: readonly string[] | null | undefined,
): ResolveSelectedGroupsResult {
  if (requestedGroupIds == null) {
    return { ok: true, isPartial: false, selectedGroupIds: null };
  }
  if (requestedGroupIds.length === 0) {
    return { ok: false, error: "Select at least one section or part to begin." };
  }

  const validGroupOrder: string[] = [];
  for (const sec of sections) {
    for (const grp of sec.groups) {
      validGroupOrder.push(grp.id);
    }
  }
  const validSet = new Set(validGroupOrder);

  for (const id of requestedGroupIds) {
    if (!validSet.has(id)) {
      return { ok: false, error: "One or more selected sections do not belong to this test." };
    }
  }

  const chosenSet = new Set(requestedGroupIds);
  const orderedSelected = validGroupOrder.filter((id) => chosenSet.has(id));
  if (orderedSelected.length === 0) {
    return { ok: false, error: "Select at least one section or part to begin." };
  }
  if (orderedSelected.length === validGroupOrder.length) {
    return { ok: true, isPartial: false, selectedGroupIds: null };
  }
  return { ok: true, isPartial: true, selectedGroupIds: orderedSelected };
}

export const normalizeSelectedGroupIds = resolveSelectedGroupIds;

/**
 * Parses `IeltsAssignment.assignedGroupIdsJson` against the test's current groups.
 * Returns `null` when the assignment covers the full test (or when stored IDs are empty/stale/cover all groups).
 */
export function parseAssignedGroupIdsForTest<TGrp extends ScopableGroup>(
  sections: readonly ScopableSection<TGrp>[],
  assignedGroupIdsJson: string | null | undefined,
): string[] | null {
  const parsed = parseSelectedGroupIds(assignedGroupIdsJson);
  if (!parsed) return null;

  const validGroupOrder: string[] = [];
  for (const sec of sections) {
    for (const grp of sec.groups) {
      validGroupOrder.push(grp.id);
    }
  }
  if (validGroupOrder.length === 0) return null;

  const parsedSet = new Set(parsed);
  const matched = validGroupOrder.filter((id) => parsedSet.has(id));
  if (matched.length === 0 || matched.length === validGroupOrder.length) {
    return null;
  }
  return matched;
}

/**
 * Enforces teacher-configured assignment scope on attempt start:
 * - Self-study (`assignmentId == null`): free custom section selection.
 * - Assigned Exam Mode:
 *   - Full assignment (`assignedIds == null`): rejects any partial/invalid selection and forces full test.
 *   - Partial assignment (`assignedIds != null`): rejects any deviation from `assignedIds` and forces `assignedIds`.
 * - Assigned Practice Mode:
 *   - Partial assignment (`assignedIds != null`): defaults to `assignedIds` when omitted, and rejects any group outside `assignedIds`.
 */
export function resolveAttemptScopeForAssignment<TGrp extends ScopableGroup>(params: {
  sections: readonly ScopableSection<TGrp>[];
  assignmentId: string | null;
  assignedGroupIdsJson?: string | null;
  mode: "EXAM" | "PRACTICE";
  requestedGroupIds: readonly string[] | null | undefined;
}): ResolveSelectedGroupsResult {
  const { sections, assignmentId, assignedGroupIdsJson, mode, requestedGroupIds } = params;

  if (!assignmentId) {
    return resolveSelectedGroupIds(sections, requestedGroupIds);
  }

  const assignedIds = parseAssignedGroupIdsForTest(sections, assignedGroupIdsJson);

  if (mode === "EXAM") {
    if (assignedIds === null) {
      if (requestedGroupIds != null) {
        const req = resolveSelectedGroupIds(sections, requestedGroupIds);
        if (!req.ok || req.isPartial) {
          return {
            ok: false,
            error: "Full test completion is required for this Exam assignment.",
          };
        }
      }
      return { ok: true, isPartial: false, selectedGroupIds: null };
    }

    if (requestedGroupIds != null) {
      const req = resolveSelectedGroupIds(sections, requestedGroupIds);
      const exactMatch =
        req.ok &&
        req.selectedGroupIds !== null &&
        req.selectedGroupIds.length === assignedIds.length &&
        req.selectedGroupIds.every((id, i) => id === assignedIds[i]);
      if (!exactMatch) {
        return {
          ok: false,
          error: "Section selection is fixed by your teacher for this Exam assignment.",
        };
      }
    }
    return { ok: true, isPartial: true, selectedGroupIds: assignedIds };
  }

  if (assignedIds === null) {
    return resolveSelectedGroupIds(sections, requestedGroupIds);
  }

  if (requestedGroupIds == null) {
    return { ok: true, isPartial: true, selectedGroupIds: assignedIds };
  }

  const req = resolveSelectedGroupIds(sections, requestedGroupIds);
  if (!req.ok) {
    return req;
  }

  const assignedSet = new Set(assignedIds);
  if (
    req.selectedGroupIds === null ||
    req.selectedGroupIds.some((id) => !assignedSet.has(id))
  ) {
    return {
      ok: false,
      error: "Selected sections must stay within the parts assigned by your teacher.",
    };
  }

  return { ok: true, isPartial: true, selectedGroupIds: req.selectedGroupIds };
}

/**
 * Resolves fallback `minWords` for IELTS Writing tasks using canonical Task 1 / Task 2 slot detection,
 * so Task-2-only partial attempts default to 250 words instead of 150.
 */
export function resolveWritingTasksMinWords<
  T extends WritingTaskSlotItem & { minWords?: number | null },
>(tasks: T[]): Array<{ item: T; slot: 1 | 2; minWords: number }> {
  const { slots } = resolveWritingTaskSlots(tasks);
  return slots.map(({ item, slot }) => {
    const explicit =
      typeof item.minWords === "number" && Number.isFinite(item.minWords) && item.minWords > 0
        ? item.minWords
        : null;
    return {
      item,
      slot,
      minWords: explicit ?? (slot === 2 ? 250 : 150),
    };
  });
}

/**
 * Filters a test's sections & groups to match an attempt's `selectedGroupIdsJson`
 * and scales section durations proportionally. Gracefully falls back to full sections
 * if `selectedGroupIdsJson` is null or matches no current groups.
 */
export function filterSectionsForAttempt<
  TGrp extends ScopableGroup,
  TSec extends ScopableSection<TGrp>,
>(
  sections: readonly TSec[],
  selectedGroupIdsJson: string | null | undefined,
  options?: ScopeDurationOptions,
): {
  sections: TSec[];
  isPartial: boolean;
  selectedGroupCount: number;
  totalGroupCount: number;
} {
  const totalGroupCount = sections.reduce((sum, s) => sum + s.groups.length, 0);
  const selectedIds = parseSelectedGroupIds(selectedGroupIdsJson);
  if (!selectedIds) {
    return {
      sections: [...sections],
      isPartial: false,
      selectedGroupCount: totalGroupCount,
      totalGroupCount,
    };
  }

  const selectedSet = new Set(selectedIds);
  const scoped: TSec[] = [];
  for (const sec of sections) {
    const matchedGroups = sec.groups.filter((g) => selectedSet.has(g.id));
    if (matchedGroups.length === 0) continue;
    scoped.push({
      ...sec,
      groups: matchedGroups,
      durationSec: computeScopedSectionDurationSec(sec, matchedGroups, options),
    });
  }

  if (scoped.length === 0) {
    return {
      sections: [...sections],
      isPartial: false,
      selectedGroupCount: totalGroupCount,
      totalGroupCount,
    };
  }

  const selectedGroupCount = scoped.reduce((sum, s) => sum + s.groups.length, 0);
  return {
    sections: scoped,
    isPartial: selectedGroupCount < totalGroupCount,
    selectedGroupCount,
    totalGroupCount,
  };
}
