import { describe, expect, it } from "vitest";
import {
  computeScopedSectionDurationSec,
  filterSectionsForAttempt,
  normalizeSelectedGroupIds,
  parseAssignedGroupIdsForTest,
  parseSelectedGroupIds,
  resolveAttemptScopeForAssignment,
  resolveSelectedGroupIds,
  resolveWritingTasksMinWords,
} from "@/lib/ielts/attempt-scope";

const SAMPLE_SECTIONS = [
  {
    skill: "LISTENING",
    durationSec: 1800,
    audioMode: "SINGLE",
    groups: [
      { id: "l-p1", questionCount: 10 },
      { id: "l-p2", questionCount: 10 },
      { id: "l-p3", questionCount: 10 },
      { id: "l-p4", questionCount: 10 },
    ],
  },
  {
    skill: "READING",
    durationSec: 3600,
    groups: [
      { id: "r-p1", questionCount: 13 },
      { id: "r-p2", questionCount: 13 },
      { id: "r-p3", questionCount: 14 },
    ],
  },
  {
    skill: "WRITING",
    durationSec: 3600,
    groups: [
      { id: "w-t1", questionCount: 1, promptMeta: { recommendedMinutes: 20 } },
      { id: "w-t2", questionCount: 1, promptMeta: { recommendedMinutes: 40 } },
    ],
  },
  {
    skill: "SPEAKING",
    durationSec: 840,
    groups: [
      { id: "s-p1", questionCount: 3 },
      { id: "s-p2", questionCount: 1 },
      { id: "s-p3", questionCount: 3 },
    ],
  },
];

describe("IELTS partial section/part attempt scoping", () => {
  it("normalizes null or full group selection to non-partial full test", () => {
    expect(resolveSelectedGroupIds(SAMPLE_SECTIONS, null)).toEqual({
      ok: true,
      isPartial: false,
      selectedGroupIds: null,
    });

    const allIds = SAMPLE_SECTIONS.flatMap((s) => s.groups.map((g) => g.id));
    expect(normalizeSelectedGroupIds(SAMPLE_SECTIONS, [...allIds].reverse())).toEqual({
      ok: true,
      isPartial: false,
      selectedGroupIds: null,
    });
  });

  it("rejects empty arrays and unknown group IDs", () => {
    const empty = resolveSelectedGroupIds(SAMPLE_SECTIONS, []);
    expect(empty.ok).toBe(false);

    const unknown = resolveSelectedGroupIds(SAMPLE_SECTIONS, ["l-p1", "non-existent"]);
    expect(unknown.ok).toBe(false);
  });

  it("deduplicates and preserves canonical section/part order for partial selections", () => {
    const res = resolveSelectedGroupIds(SAMPLE_SECTIONS, ["r-p3", "l-p2", "l-p2", "l-p4"]);
    expect(res).toEqual({
      ok: true,
      isPartial: true,
      selectedGroupIds: ["l-p2", "l-p4", "r-p3"],
    });
  });

  it("scales durations realistically for Listening, Reading, and Writing partial selections", () => {
    // Listening (Practice or unspecified mode): 2 of 4 parts (20/40Q) -> 15 min (900s)
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[0], [
        SAMPLE_SECTIONS[0].groups[1],
        SAMPLE_SECTIONS[0].groups[3],
      ]),
    ).toBe(900);

    // Reading: Passage 1 only (13/40Q of 60m) -> 20 min (1200s)
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[1], [SAMPLE_SECTIONS[1].groups[0]]),
    ).toBe(1200);

    // Writing: Task 1 only (20m) and Task 2 only (40m)
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[2], [SAMPLE_SECTIONS[2].groups[0]]),
    ).toBe(1200);
    expect(
      computeScopedSectionDurationSec(SAMPLE_SECTIONS[2], [SAMPLE_SECTIONS[2].groups[1]]),
    ).toBe(2400);
  });

  it("preserves full Listening duration in Exam Mode for SINGLE-track audio while still scaling PER_SECTION and Practice", () => {
    const singleTrackListening = SAMPLE_SECTIONS[0];
    const perSectionListening = { ...SAMPLE_SECTIONS[0], audioMode: "PER_SECTION" };

    // SINGLE-track Listening + EXAM mode -> MUST keep full 1800s so Part 4 audio does not cut off early
    expect(
      computeScopedSectionDurationSec(
        singleTrackListening,
        [singleTrackListening.groups[3]],
        { mode: "EXAM" },
      ),
    ).toBe(1800);

    // filterSectionsForAttempt propagates mode into Listening duration
    const filteredExam = filterSectionsForAttempt(
      SAMPLE_SECTIONS,
      JSON.stringify(["l-p4", "r-p1"]),
      { mode: "EXAM" },
    );
    expect(filteredExam.sections[0].durationSec).toBe(1800);
    expect(filteredExam.sections[1].durationSec).toBe(1200);

    // SINGLE-track Listening + PRACTICE mode (seekable) -> still scales down (10/40Q -> 8 min = 480s)
    expect(
      computeScopedSectionDurationSec(
        singleTrackListening,
        [singleTrackListening.groups[3]],
        { mode: "PRACTICE" },
      ),
    ).toBe(480);

    // PER_SECTION Listening + EXAM mode -> still scales down (10/40Q -> 8 min = 480s)
    expect(
      computeScopedSectionDurationSec(
        perSectionListening,
        [perSectionListening.groups[3]],
        { mode: "EXAM" },
      ),
    ).toBe(480);
  });

  it("filters sections & groups and falls back cleanly on invalid or obsolete JSON", () => {
    const filtered = filterSectionsForAttempt(
      SAMPLE_SECTIONS,
      JSON.stringify(["l-p2", "l-p3", "w-t2"]),
    );
    expect(filtered.isPartial).toBe(true);
    expect(filtered.selectedGroupCount).toBe(3);
    expect(filtered.totalGroupCount).toBe(12);
    expect(filtered.sections.map((s) => s.skill)).toEqual(["LISTENING", "WRITING"]);
    expect(filtered.sections[0].groups.map((g) => g.id)).toEqual(["l-p2", "l-p3"]);
    expect(filtered.sections[0].durationSec).toBe(900);
    expect(filtered.sections[1].groups.map((g) => g.id)).toEqual(["w-t2"]);
    expect(filtered.sections[1].durationSec).toBe(2400);

    // Obsolete group IDs fall back gracefully to full test instead of crashing
    const fallback = filterSectionsForAttempt(SAMPLE_SECTIONS, JSON.stringify(["deleted-group"]));
    expect(fallback.isPartial).toBe(false);
    expect(fallback.sections.length).toBe(4);

    expect(parseSelectedGroupIds(null)).toBeNull();
    expect(parseSelectedGroupIds("not-json")).toBeNull();
  });

  it("enforces full-test and teacher-scoped partial IELTS assignments in Exam & Practice modes", () => {
    const allIds = SAMPLE_SECTIONS.flatMap((s) => s.groups.map((g) => g.id));

    // parseAssignedGroupIdsForTest normalizes full/empty/stale to null and orders partial sets canonically
    expect(parseAssignedGroupIdsForTest(SAMPLE_SECTIONS, null)).toBeNull();
    expect(parseAssignedGroupIdsForTest(SAMPLE_SECTIONS, JSON.stringify(allIds))).toBeNull();
    expect(parseAssignedGroupIdsForTest(SAMPLE_SECTIONS, JSON.stringify(["stale-id"]))).toBeNull();
    expect(
      parseAssignedGroupIdsForTest(SAMPLE_SECTIONS, JSON.stringify(["r-p2", "l-p1", "stale-id"])),
    ).toEqual(["l-p1", "r-p2"]);

    // 1. Assigned Exam Mode (Full test): rejects partial selection, forces full test
    const fullExamPartialAttempt = resolveAttemptScopeForAssignment({
      sections: SAMPLE_SECTIONS,
      assignmentId: "assign-1",
      assignedGroupIdsJson: null,
      mode: "EXAM",
      requestedGroupIds: ["l-p1"],
    });
    expect(fullExamPartialAttempt).toEqual({
      ok: false,
      error: "Full test completion is required for this Exam assignment.",
    });

    const fullExamOmitted = resolveAttemptScopeForAssignment({
      sections: SAMPLE_SECTIONS,
      assignmentId: "assign-1",
      assignedGroupIdsJson: null,
      mode: "EXAM",
      requestedGroupIds: undefined,
    });
    expect(fullExamOmitted).toEqual({ ok: true, isPartial: false, selectedGroupIds: null });

    const fullExamAllIds = resolveAttemptScopeForAssignment({
      sections: SAMPLE_SECTIONS,
      assignmentId: "assign-1",
      assignedGroupIdsJson: null,
      mode: "EXAM",
      requestedGroupIds: allIds,
    });
    expect(fullExamAllIds).toEqual({ ok: true, isPartial: false, selectedGroupIds: null });

    // 2. Assigned Exam Mode (Partial assignment): rejects narrowing/alteration, forces exact assignedIds
    const assignedPartialJson = JSON.stringify(["r-p1", "r-p2"]);
    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "EXAM",
        requestedGroupIds: ["r-p1"],
      }).ok,
    ).toBe(false);

    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "EXAM",
        requestedGroupIds: ["r-p1", "r-p2", "r-p3"],
      }).ok,
    ).toBe(false);

    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "EXAM",
        requestedGroupIds: ["r-p2", "r-p1"],
      }),
    ).toEqual({ ok: true, isPartial: true, selectedGroupIds: ["r-p1", "r-p2"] });

    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "EXAM",
        requestedGroupIds: undefined,
      }),
    ).toEqual({ ok: true, isPartial: true, selectedGroupIds: ["r-p1", "r-p2"] });

    // 3. Assigned Practice Mode (Partial assignment): defaults to assignedIds, allows subset, rejects outside
    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "PRACTICE",
        requestedGroupIds: undefined,
      }),
    ).toEqual({ ok: true, isPartial: true, selectedGroupIds: ["r-p1", "r-p2"] });

    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "PRACTICE",
        requestedGroupIds: ["r-p2"],
      }),
    ).toEqual({ ok: true, isPartial: true, selectedGroupIds: ["r-p2"] });

    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "PRACTICE",
        requestedGroupIds: ["r-p1", "l-p1"],
      }).ok,
    ).toBe(false);

    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: "assign-2",
        assignedGroupIdsJson: assignedPartialJson,
        mode: "PRACTICE",
        requestedGroupIds: allIds,
      }).ok,
    ).toBe(false);

    // 4. Self-study (unassigned): keeps free custom section selection in Exam Mode
    expect(
      resolveAttemptScopeForAssignment({
        sections: SAMPLE_SECTIONS,
        assignmentId: null,
        assignedGroupIdsJson: null,
        mode: "EXAM",
        requestedGroupIds: ["l-p1"],
      }),
    ).toEqual({ ok: true, isPartial: true, selectedGroupIds: ["l-p1"] });
  });

  it("resolves fallback minWords=250 for Task-2-only partial Writing attempts", () => {
    const task2ByLabel = resolveWritingTasksMinWords([
      { label: "Writing Task 2", taskNumber: null, minWords: null },
    ]);
    expect(task2ByLabel[0]?.slot).toBe(2);
    expect(task2ByLabel[0]?.minWords).toBe(250);

    const task2ByMeta = resolveWritingTasksMinWords([
      { label: "Essay", taskNumber: 2, minWords: null },
    ]);
    expect(task2ByMeta[0]?.slot).toBe(2);
    expect(task2ByMeta[0]?.minWords).toBe(250);

    const task1Only = resolveWritingTasksMinWords([
      { label: "Writing Task 1", taskNumber: null, minWords: null },
    ]);
    expect(task1Only[0]?.slot).toBe(1);
    expect(task1Only[0]?.minWords).toBe(150);

    const explicitOverride = resolveWritingTasksMinWords([
      { label: "Writing Task 2", taskNumber: 2, minWords: 300 },
    ]);
    expect(explicitOverride[0]?.minWords).toBe(300);

    const bothTasks = resolveWritingTasksMinWords([
      { label: "Task 1", taskNumber: 1, minWords: null },
      { label: "Task 2", taskNumber: 2, minWords: null },
    ]);
    expect(bothTasks.map((t) => t.minWords)).toEqual([150, 250]);
  });
});
