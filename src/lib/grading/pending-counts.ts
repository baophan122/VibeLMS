import { cache } from "react";
import { prisma } from "@/lib/db";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { teacherOwnedIeltsAttemptWhere } from "@/lib/grading/submission-visibility";

export interface PendingGradingCounts {
  pendingSubCount: number;
  pendingAttemptCount: number;
  total: number;
}

/**
 * Request-scoped React.cache helper shared across AppLayout, DashboardPage,
 * and staff Profile pages to avoid running identical pending-grading count queries twice.
 */
export const getPendingGradingCounts = cache(
  async (
    userId: string,
    role: "ADMIN" | "TEACHER" | "STUDENT",
  ): Promise<PendingGradingCounts> => {
    if (role === "STUDENT") {
      return { pendingSubCount: 0, pendingAttemptCount: 0, total: 0 };
    }
    const isTeacher = role === "TEACHER";
    const [pendingSubCount, pendingAttemptCount] = await Promise.all([
      prisma.exerciseSubmission.count({
        where: {
          status: { in: ["SUBMITTED", "IN_REVIEW"] },
          ...(isTeacher ? { assignment: teacherOwnedAssignmentWhere(userId) } : {}),
        },
      }),
      prisma.ieltsAttempt.count({
        where: {
          status: { in: ["SUBMITTED", "IN_REVIEW"] },
          ...(isTeacher ? teacherOwnedIeltsAttemptWhere(userId) : {}),
        },
      }),
    ]);

    return {
      pendingSubCount,
      pendingAttemptCount,
      total: pendingSubCount + pendingAttemptCount,
    };
  },
);
