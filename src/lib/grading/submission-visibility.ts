import { canRevealIeltsAnswerKey } from "@/lib/ielts/exam-policy";

export interface GradingVisibility {
  /** Whether published manual scores, rubrics, and teacher overrides may be shown. */
  showPublishedScores: boolean;
  /** Whether teacher feedback, annotations, corrected file, and non-draft revisions may be shown. */
  showTeacherFeedback: boolean;
  /** Whether internal draft revisions (DRAFT_SAVED) and snapshot payloads may be shown. */
  showDraftHistory: boolean;
}

export const STUDENT_VISIBLE_FEEDBACK_STATUSES = ["GRADED", "REVISION_REQUESTED"] as const;

export function canTeacherAccessIeltsAttempt(
  user: { id: string; role: string },
  attempt: {
    assignmentId: string | null;
    ownerTeacherId?: string | null;
    studentId?: string | null;
    test: { authorId: string };
    assignment?: { classroom: { teacherId: string } } | null;
    student?: {
      role?: string | null;
      assignedTeacherId?: string | null;
      memberships?: Array<{
        classroom: { teacherId: string; isArchived?: boolean };
      }>;
    } | null;
  },
): boolean {
  if (user.role === "ADMIN") return true;
  if (user.role !== "TEACHER") return false;
  if (attempt.ownerTeacherId) {
    if (attempt.ownerTeacherId === user.id) return true;
    if (attempt.assignmentId && attempt.assignment?.classroom.teacherId === user.id) {
      return true;
    }
    return false;
  }
  if (attempt.assignmentId) {
    return attempt.assignment?.classroom.teacherId === user.id;
  }
  if (attempt.studentId && attempt.studentId === user.id) {
    return true;
  }
  const assignedTeacherId = attempt.student?.assignedTeacherId ?? null;
  const activeClassroomTeacherIds = (attempt.student?.memberships ?? [])
    .filter((m) => m.classroom.isArchived !== true)
    .map((m) => m.classroom.teacherId);
  if (assignedTeacherId || activeClassroomTeacherIds.length > 0) {
    return (
      assignedTeacherId === user.id ||
      activeClassroomTeacherIds.includes(user.id)
    );
  }
  if (attempt.student?.role && attempt.student.role !== "STUDENT") {
    return false;
  }
  return attempt.test.authorId === user.id;
}

export function teacherOwnedIeltsAttemptWhere(teacherId: string) {
  return {
    OR: [
      { ownerTeacherId: teacherId },
      { assignment: { classroom: { teacherId } } },
      { ownerTeacherId: null, assignmentId: null, studentId: teacherId },
      {
        ownerTeacherId: null,
        assignmentId: null,
        student: {
          OR: [
            { assignedTeacherId: teacherId },
            {
              memberships: {
                some: { classroom: { teacherId, isArchived: false } },
              },
            },
          ],
        },
      },
      {
        ownerTeacherId: null,
        assignmentId: null,
        test: { authorId: teacherId },
        student: {
          role: "STUDENT",
          assignedTeacherId: null,
          memberships: { none: { classroom: { isArchived: false } } },
        },
      },
    ],
  };
}

export function getGradingVisibility(status: string, isTeacher: boolean): GradingVisibility {
  if (isTeacher) {
    return {
      showPublishedScores: true,
      showTeacherFeedback: true,
      showDraftHistory: true,
    };
  }
  return {
    showPublishedScores: status === "GRADED",
    showTeacherFeedback: status === "GRADED" || status === "REVISION_REQUESTED",
    showDraftHistory: false,
  };
}

export function filterRevisionsForViewer<
  T extends { action: string; snapshotJson?: string | null },
>(revisions: T[], visibility: GradingVisibility): T[] {
  if (!visibility.showTeacherFeedback) return [];
  if (visibility.showDraftHistory) return revisions;
  return revisions
    .filter((r) => r.action !== "DRAFT_SAVED")
    .map((r) => ("snapshotJson" in r ? { ...r, snapshotJson: null } : r));
}

export function redactExerciseSubmissionForViewer<
  TAnswer extends {
    autoIsCorrect?: boolean | null;
    autoScore?: number | null;
    overrideScore?: number | null;
    overrideNote?: string | null;
  },
  TAnnotation,
  TRevision extends { action: string; snapshotJson?: string | null },
  TSub extends {
    status: string;
    objectiveScore?: number | null;
    manualScore?: number | null;
    manualMax?: number | null;
    overallScore?: number | null;
    maxScore?: number | null;
    rubricScoresJson?: string | null;
    overallFeedback?: string | null;
    correctedFileId?: string | null;
    correctedFile?: unknown;
    assignment?: { showAnswerKey?: boolean } | null;
    answers: TAnswer[];
    annotations: TAnnotation[];
    revisions: TRevision[];
  },
>(submission: TSub, isTeacher: boolean): TSub & { visibility: GradingVisibility } {
  const visibility = getGradingVisibility(submission.status, isTeacher);
  if (isTeacher) {
    return { ...submission, visibility };
  }

  const revealItemVerdicts =
    visibility.showPublishedScores && (submission.assignment?.showAnswerKey ?? true);

  return {
    ...submission,
    objectiveScore: visibility.showPublishedScores ? submission.objectiveScore : null,
    manualScore: visibility.showPublishedScores ? submission.manualScore : null,
    manualMax: visibility.showPublishedScores ? submission.manualMax : null,
    overallScore: visibility.showPublishedScores ? submission.overallScore : null,
    maxScore: visibility.showPublishedScores ? submission.maxScore : null,
    rubricScoresJson: visibility.showPublishedScores ? submission.rubricScoresJson : null,
    overallFeedback: visibility.showTeacherFeedback ? submission.overallFeedback : null,
    correctedFileId: visibility.showTeacherFeedback ? submission.correctedFileId : null,
    correctedFile: visibility.showTeacherFeedback ? submission.correctedFile : null,
    answers: revealItemVerdicts
      ? submission.answers
      : submission.answers.map((a) => ({
          ...a,
          autoIsCorrect: null,
          autoScore: null,
          overrideScore: null,
          overrideNote: null,
        })),
    annotations: visibility.showTeacherFeedback ? submission.annotations : [],
    revisions: filterRevisionsForViewer(submission.revisions, visibility),
    visibility,
  };
}

export function redactIeltsAttemptForViewer<
  TResponse extends {
    autoIsCorrect?: boolean | null;
    autoScore?: number | null;
    overrideScore?: number | null;
    overrideNote?: string | null;
  },
  TAnnotation,
  TRevision extends { action: string; snapshotJson?: string | null },
  TAttempt extends {
    status: string;
    mode?: string | null;
    writingT1Band?: number | null;
    writingT2Band?: number | null;
    writingBand?: number | null;
    speakingBand?: number | null;
    overallBand?: number | null;
    rubricScoresJson?: string | null;
    overallFeedback?: string | null;
    correctedFileId?: string | null;
    correctedFile?: unknown;
    assignment?: { showAnswerKey?: boolean } | null;
    responses: TResponse[];
    annotations: TAnnotation[];
    revisions: TRevision[];
  },
>(
  attempt: TAttempt,
  isTeacher: boolean,
  revealAnswerKey?: boolean,
): TAttempt & { visibility: GradingVisibility } {
  const visibility = getGradingVisibility(attempt.status, isTeacher);
  if (isTeacher) {
    return { ...attempt, visibility };
  }

  const shouldRevealAnswerKey =
    revealAnswerKey !== undefined
      ? revealAnswerKey
      : canRevealIeltsAnswerKey({
          isTeacher,
          status: attempt.status,
          mode: attempt.mode ?? "EXAM",
          showAnswerKey: attempt.assignment?.showAnswerKey ?? true,
        });

  return {
    ...attempt,
    writingT1Band: visibility.showPublishedScores ? attempt.writingT1Band : null,
    writingT2Band: visibility.showPublishedScores ? attempt.writingT2Band : null,
    writingBand: visibility.showPublishedScores ? attempt.writingBand : null,
    speakingBand: visibility.showPublishedScores ? attempt.speakingBand : null,
    overallBand: visibility.showPublishedScores ? attempt.overallBand : null,
    rubricScoresJson: visibility.showPublishedScores ? attempt.rubricScoresJson : null,
    overallFeedback: visibility.showTeacherFeedback ? attempt.overallFeedback : null,
    correctedFileId: visibility.showTeacherFeedback ? attempt.correctedFileId : null,
    correctedFile: visibility.showTeacherFeedback ? attempt.correctedFile : null,
    responses: attempt.responses.map((r) => ({
      ...r,
      ...(shouldRevealAnswerKey ? {} : { autoIsCorrect: null, autoScore: null }),
      ...(visibility.showPublishedScores && shouldRevealAnswerKey
        ? {}
        : { overrideScore: null, overrideNote: null }),
    })),
    annotations: visibility.showTeacherFeedback ? attempt.annotations : [],
    revisions: filterRevisionsForViewer(attempt.revisions, visibility),
    visibility,
  };
}
