export interface DirectAssignmentSubmissionSummary {
  studentId: string;
  status: string;
  attemptNumber: number;
}

export interface DirectAssignmentCandidate {
  targetScope: string;
  targetStudentId: string | null;
  assignedById?: string | null;
  assignedByRole?: string | null;
  submissions: DirectAssignmentSubmissionSummary[];
}

export interface EligibleTrackStudent {
  id: string;
  isIeltsStudent: boolean;
  assignedTeacherId?: string | null;
  classroomTeacherIds?: string[];
}

const SUBMITTED_TERMINAL_STATUSES = new Set(["SUBMITTED", "IN_REVIEW", "GRADED"]);

/**
 * Returns the set of student IDs whose latest submission on an assignment is in a
 * submitted/graded state (excludes IN_PROGRESS drafts and REVISION_REQUESTED).
 */
export function getSubmittedStudentIds(
  submissions: DirectAssignmentSubmissionSummary[],
): Set<string> {
  const latestByStudent = new Map<string, DirectAssignmentSubmissionSummary>();
  for (const sub of submissions) {
    const prev = latestByStudent.get(sub.studentId);
    if (!prev || sub.attemptNumber >= prev.attemptNumber) {
      latestByStudent.set(sub.studentId, sub);
    }
  }
  const submitted = new Set<string>();
  for (const [studentId, latest] of latestByStudent.entries()) {
    if (SUBMITTED_TERMINAL_STATUSES.has(latest.status)) {
      submitted.add(studentId);
    }
  }
  return submitted;
}

/**
 * Determines whether a non-classroom (Direct or Group) assignment is still active
 * and should remain visible in "Active Direct & Group Assignments".
 *
 * - Direct student assignments (`DIRECT_STUDENT`): automatically hidden once that
 *   student has submitted (status SUBMITTED / IN_REVIEW / GRADED). Re-appears if
 *   a teacher requests a revision (`REVISION_REQUESTED`).
 * - Group assignments (`ALL`, `IELTS_STUDENTS`, `COMMUNICATION_STUDENTS`, `GENERAL_STUDENTS`):
 *   automatically hidden once every eligible student in the targeted group has submitted.
 */
export function isDirectAssignmentActive(
  assignment: DirectAssignmentCandidate,
  eligibleStudents: EligibleTrackStudent[],
): boolean {
  const submittedIds = getSubmittedStudentIds(assignment.submissions);

  if (assignment.targetScope === "DIRECT_STUDENT") {
    if (assignment.targetStudentId) {
      return !submittedIds.has(assignment.targetStudentId);
    }
    return submittedIds.size === 0;
  }

  const scopedStudents = eligibleStudents.filter((stu) => {
    if (
      assignment.assignedById &&
      assignment.assignedByRole &&
      assignment.assignedByRole !== "ADMIN"
    ) {
      const taughtByAssigner =
        stu.assignedTeacherId === assignment.assignedById ||
        Boolean(stu.classroomTeacherIds?.includes(assignment.assignedById));
      if (!taughtByAssigner) return false;
    }

    if (assignment.targetScope === "IELTS_STUDENTS") {
      return stu.isIeltsStudent;
    }
    if (
      assignment.targetScope === "COMMUNICATION_STUDENTS" ||
      assignment.targetScope === "GENERAL_STUDENTS"
    ) {
      return !stu.isIeltsStudent;
    }
    return true; // ALL
  });

  if (scopedStudents.length === 0) {
    return submittedIds.size === 0;
  }

  return scopedStudents.some((stu) => !submittedIds.has(stu.id));
}
