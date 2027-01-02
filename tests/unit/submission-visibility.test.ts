import { describe, it, expect } from "vitest";
import {
  canTeacherAccessIeltsAttempt,
  filterRevisionsForViewer,
  getGradingVisibility,
  redactExerciseSubmissionForViewer,
  redactIeltsAttemptForViewer,
  teacherOwnedIeltsAttemptWhere,
} from "@/lib/grading/submission-visibility";

function makeSubmission(status: string) {
  return {
    id: "sub_1",
    status,
    objectiveScore: 8,
    objectiveMax: 10,
    manualScore: 6,
    manualMax: 10,
    overallScore: 14,
    maxScore: 20,
    rubricScoresJson: JSON.stringify({
      taskAchievement: 7,
      coherenceCohesion: 7,
      lexicalResource: 6.5,
      grammaticalRange: 6.5,
    }),
    overallFeedback: "Private draft feedback before publishing",
    correctedFileId: "file_corrected",
    correctedFile: { id: "file_corrected", originalName: "marked.pdf" },
    answers: [
      {
        id: "ans_1",
        questionId: "q_1",
        autoScore: 1,
        overrideScore: 0.5,
        overrideNote: "Draft teacher note",
      },
    ],
    annotations: [
      {
        id: "ann_1",
        comment: "Draft inline comment",
        replyAudioFileId: "file_audio_1",
      },
    ],
    revisions: [
      {
        id: "rev_draft",
        action: "DRAFT_SAVED",
        note: "Halfway graded",
        snapshotJson: JSON.stringify({ overallScore: 14 }),
      },
      {
        id: "rev_pub",
        action: "PUBLISHED",
        note: "Finalized",
        snapshotJson: JSON.stringify({ overallScore: 14 }),
      },
    ],
  };
}

function makeAttempt(status: string) {
  return {
    id: "att_1",
    status,
    listeningRaw: 32,
    listeningBand: 7.5,
    readingRaw: 30,
    readingBand: 7.0,
    writingT1Band: 6.5,
    writingT2Band: 7.0,
    writingBand: 7.0,
    speakingBand: 6.5,
    overallBand: 7.0,
    rubricScoresJson: JSON.stringify({ task1: { taskAchievement: 6.5 } }),
    overallFeedback: "Draft examiner summary",
    correctedFileId: "file_ielts_marked",
    correctedFile: { id: "file_ielts_marked", originalName: "ielts-marked.pdf" },
    responses: [
      {
        id: "resp_1",
        questionId: "iq_1",
        autoIsCorrect: true,
        autoScore: 1,
        overrideScore: 0,
        overrideNote: "Draft override",
      },
    ],
    annotations: [{ id: "iann_1", comment: "Draft writing annotation" }],
    revisions: [
      {
        id: "irev_draft",
        action: "DRAFT_SAVED",
        note: "Still reviewing",
        snapshotJson: JSON.stringify({ writingBand: 7 }),
      },
      {
        id: "irev_rev",
        action: "REVISION_REQUESTED",
        note: "Please re-record part 2",
        snapshotJson: JSON.stringify({ speakingBand: 6.5 }),
      },
    ],
  };
}

describe("submission and attempt grading visibility", () => {
  it("redacts all unpublished draft grading data and ungraded auto-scores from students while IN_REVIEW", () => {
    const redacted = redactExerciseSubmissionForViewer(makeSubmission("IN_REVIEW"), false);
    expect(redacted.objectiveScore).toBeNull();
    expect(redacted.overallScore).toBeNull();
    expect(redacted.maxScore).toBeNull();
    expect(redacted.manualScore).toBeNull();
    expect(redacted.manualMax).toBeNull();
    expect(redacted.rubricScoresJson).toBeNull();
    expect(redacted.overallFeedback).toBeNull();
    expect(redacted.correctedFileId).toBeNull();
    expect(redacted.correctedFile).toBeNull();
    expect(redacted.annotations).toEqual([]);
    expect(redacted.revisions).toEqual([]);
    expect(redacted.answers[0].autoScore).toBeNull();
    expect(redacted.answers[0].overrideScore).toBeNull();
    expect(redacted.answers[0].overrideNote).toBeNull();
  });

  it("hides per-question verdicts when assignment.showAnswerKey is false even on GRADED", () => {
    const sub = {
      ...makeSubmission("GRADED"),
      assignment: { showAnswerKey: false },
    };
    const redacted = redactExerciseSubmissionForViewer(sub, false);
    expect(redacted.overallScore).toBe(14);
    expect(redacted.answers[0].autoScore).toBeNull();
    expect(redacted.answers[0].overrideScore).toBeNull();
    expect(redacted.answers[0].overrideNote).toBeNull();
  });

  it("reveals feedback and annotations on REVISION_REQUESTED while keeping draft scores and DRAFT_SAVED hidden", () => {
    const redacted = redactExerciseSubmissionForViewer(
      makeSubmission("REVISION_REQUESTED"),
      false,
    );
    expect(redacted.overallScore).toBeNull();
    expect(redacted.rubricScoresJson).toBeNull();
    expect(redacted.answers[0].overrideScore).toBeNull();
    expect(redacted.overallFeedback).toBe("Private draft feedback before publishing");
    expect(redacted.correctedFileId).toBe("file_corrected");
    expect(redacted.annotations).toHaveLength(1);
    expect(redacted.revisions.map((r) => r.action)).toEqual(["PUBLISHED"]);
    expect(redacted.revisions[0].snapshotJson).toBeNull();
  });

  it("reveals published scores on GRADED while still hiding DRAFT_SAVED revisions and snapshots", () => {
    const redacted = redactExerciseSubmissionForViewer(makeSubmission("GRADED"), false);
    expect(redacted.overallScore).toBe(14);
    expect(redacted.maxScore).toBe(20);
    expect(redacted.rubricScoresJson).not.toBeNull();
    expect(redacted.overallFeedback).toBe("Private draft feedback before publishing");
    expect(redacted.answers[0].overrideScore).toBe(0.5);
    expect(redacted.annotations).toHaveLength(1);
    expect(redacted.revisions).toHaveLength(1);
    expect(redacted.revisions[0].action).toBe("PUBLISHED");
    expect(redacted.revisions[0].snapshotJson).toBeNull();
  });

  it("preserves full visibility for teachers on IN_REVIEW drafts", () => {
    const full = redactExerciseSubmissionForViewer(makeSubmission("IN_REVIEW"), true);
    expect(full.overallScore).toBe(14);
    expect(full.overallFeedback).toBe("Private draft feedback before publishing");
    expect(full.revisions).toHaveLength(2);
    expect(full.revisions[0].snapshotJson).toContain("14");
  });

  it("redacts unpublished IELTS manual bands and draft feedback while IN_REVIEW but preserves objective bands", () => {
    const redacted = redactIeltsAttemptForViewer(makeAttempt("IN_REVIEW"), false);
    expect(redacted.listeningBand).toBe(7.5);
    expect(redacted.readingBand).toBe(7.0);
    expect(redacted.writingT1Band).toBeNull();
    expect(redacted.writingT2Band).toBeNull();
    expect(redacted.writingBand).toBeNull();
    expect(redacted.speakingBand).toBeNull();
    expect(redacted.overallBand).toBeNull();
    expect(redacted.rubricScoresJson).toBeNull();
    expect(redacted.overallFeedback).toBeNull();
    expect(redacted.correctedFileId).toBeNull();
    expect(redacted.annotations).toEqual([]);
    expect(redacted.revisions).toEqual([]);
    expect(redacted.responses[0].overrideScore).toBeNull();
    expect(redacted.responses[0].overrideNote).toBeNull();
    expect(redacted.responses[0].autoIsCorrect).toBeNull();
    expect(redacted.responses[0].autoScore).toBeNull();
  });

  it("strips autoIsCorrect and autoScore on IELTS responses when !revealAnswerKey even on GRADED", () => {
    const hidden = redactIeltsAttemptForViewer(makeAttempt("GRADED"), false, false);
    expect(hidden.overallBand).toBe(7.0);
    expect(hidden.responses[0].autoIsCorrect).toBeNull();
    expect(hidden.responses[0].autoScore).toBeNull();
    expect(hidden.responses[0].overrideScore).toBeNull();
    expect(hidden.responses[0].overrideNote).toBeNull();

    // When revealAnswerKey is true on SUBMITTED PRACTICE, autoIsCorrect/autoScore show while unpublished override stays hidden
    const practiceRevealed = redactIeltsAttemptForViewer(makeAttempt("IN_REVIEW"), false, true);
    expect(practiceRevealed.responses[0].autoIsCorrect).toBe(true);
    expect(practiceRevealed.responses[0].autoScore).toBe(1);
    expect(practiceRevealed.responses[0].overrideScore).toBeNull();
    expect(practiceRevealed.responses[0].overrideNote).toBeNull();

    // Fallback without explicit flag respects assignment.showAnswerKey on GRADED
    const fallbackHidden = redactIeltsAttemptForViewer(
      { ...makeAttempt("GRADED"), mode: "EXAM", assignment: { showAnswerKey: false } },
      false,
    );
    expect(fallbackHidden.responses[0].autoIsCorrect).toBeNull();
    expect(fallbackHidden.responses[0].autoScore).toBeNull();

    // Teachers always retain full response verdicts even if revealAnswerKey is false
    const teacherView = redactIeltsAttemptForViewer(makeAttempt("IN_REVIEW"), true, false);
    expect(teacherView.responses[0].autoIsCorrect).toBe(true);
    expect(teacherView.responses[0].autoScore).toBe(1);
    expect(teacherView.responses[0].overrideScore).toBe(0);
  });

  it("filters revisions consistently via filterRevisionsForViewer", () => {
    const vis = getGradingVisibility("GRADED", false);
    const filtered = filterRevisionsForViewer(
      [
        { action: "DRAFT_SAVED", snapshotJson: '{"a":1}' },
        { action: "PUBLISHED", snapshotJson: '{"a":2}' },
      ],
      vis,
    );
    expect(filtered).toEqual([{ action: "PUBLISHED", snapshotJson: null }]);
  });

  it("isolates template test authors from other teachers' private classroom IELTS attempts", () => {
    const assignedAttempt = {
      assignmentId: "ia_1",
      test: { authorId: "teacher_author" },
      assignment: { classroom: { teacherId: "teacher_class" } },
    };
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_author", role: "TEACHER" }, assignedAttempt),
    ).toBe(false);
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_class", role: "TEACHER" }, assignedAttempt),
    ).toBe(true);
    expect(
      canTeacherAccessIeltsAttempt({ id: "admin_1", role: "ADMIN" }, assignedAttempt),
    ).toBe(true);

    const unassignedAttempt = {
      assignmentId: null,
      test: { authorId: "teacher_author" },
      assignment: null,
    };
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_author", role: "TEACHER" }, unassignedAttempt),
    ).toBe(true);
  });

  it("routes unassigned 1-on-1 and deleted-assignment IELTS attempts to the student's teacher instead of the shared test author", () => {
    // 1-on-1 student taught by teacher_1on1 taking teacher_author's shared test
    const oneOnOneAttempt = {
      assignmentId: null,
      studentId: "stu_1on1",
      test: { authorId: "teacher_author" },
      assignment: null,
      student: {
        role: "STUDENT",
        assignedTeacherId: "teacher_1on1",
        memberships: [],
      },
    };
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_1on1", role: "TEACHER" }, oneOnOneAttempt),
    ).toBe(true);
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_author", role: "TEACHER" }, oneOnOneAttempt),
    ).toBe(false);
    expect(
      canTeacherAccessIeltsAttempt({ id: "admin_1", role: "ADMIN" }, oneOnOneAttempt),
    ).toBe(true);

    // Classroom student whose assignment was deleted (assignmentId: null) still belongs to active classroom teacher
    const deletedAssignmentAttempt = {
      assignmentId: null,
      studentId: "stu_class",
      test: { authorId: "teacher_author" },
      assignment: null,
      student: {
        role: "STUDENT",
        assignedTeacherId: null,
        memberships: [{ classroom: { teacherId: "teacher_class", isArchived: false } }],
      },
    };
    expect(
      canTeacherAccessIeltsAttempt(
        { id: "teacher_class", role: "TEACHER" },
        deletedAssignmentAttempt,
      ),
    ).toBe(true);
    expect(
      canTeacherAccessIeltsAttempt(
        { id: "teacher_author", role: "TEACHER" },
        deletedAssignmentAttempt,
      ),
    ).toBe(false);

    // Student with only archived classroom & no assigned teacher falls back to test author
    const archivedOnlyAttempt = {
      assignmentId: null,
      studentId: "stu_archived",
      test: { authorId: "teacher_author" },
      assignment: null,
      student: {
        role: "STUDENT",
        assignedTeacherId: null,
        memberships: [{ classroom: { teacherId: "teacher_old", isArchived: true } }],
      },
    };
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_old", role: "TEACHER" }, archivedOnlyAttempt),
    ).toBe(false);
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_author", role: "TEACHER" }, archivedOnlyAttempt),
    ).toBe(true);

    // Teacher taking another teacher's shared test themselves retains access while test author does not
    const teacherSelfAttempt = {
      assignmentId: null,
      studentId: "teacher_taker",
      test: { authorId: "teacher_author" },
      assignment: null,
      student: {
        role: "TEACHER",
        assignedTeacherId: null,
        memberships: [],
      },
    };
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_taker", role: "TEACHER" }, teacherSelfAttempt),
    ).toBe(true);
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_author", role: "TEACHER" }, teacherSelfAttempt),
    ).toBe(false);

    const where = teacherOwnedIeltsAttemptWhere("teacher_1on1");
    expect(where.OR).toHaveLength(5);
    expect(where.OR[0]).toEqual({ ownerTeacherId: "teacher_1on1" });
    expect(where.OR[1]).toEqual({ assignment: { classroom: { teacherId: "teacher_1on1" } } });
    expect(where.OR[2]).toMatchObject({ ownerTeacherId: null, assignmentId: null, studentId: "teacher_1on1" });
    expect(where.OR[3]).toMatchObject({ ownerTeacherId: null, assignmentId: null });
    expect(where.OR[4]).toMatchObject({ ownerTeacherId: null, assignmentId: null });

    // Snapshotted ownerTeacherId overrides dynamic student teacher reassignment
    const snapshottedAttempt = {
      assignmentId: null,
      ownerTeacherId: "teacher_original",
      studentId: "stu_1on1",
      test: { authorId: "teacher_author" },
      assignment: null,
      student: {
        role: "STUDENT",
        assignedTeacherId: "teacher_new",
        memberships: [],
      },
    };
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_original", role: "TEACHER" }, snapshottedAttempt),
    ).toBe(true);
    expect(
      canTeacherAccessIeltsAttempt({ id: "teacher_new", role: "TEACHER" }, snapshottedAttempt),
    ).toBe(false);
  });
});
