import { cache } from "react";
import { prisma } from "@/lib/db";

export interface IeltsAccessUser {
  id: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
}

/**
 * Pure access rule:
 * - ADMIN and TEACHER can always access IELTS Practice (to author, preview, or grade).
 * - STUDENT can access IELTS Practice if enrolled in an active IELTS class
 *   OR explicitly granted 1-on-1 IELTS mode by an administrator.
 */
export function canAccessIeltsPractice(
  role: IeltsAccessUser["role"],
  enrolledInIeltsClass: boolean,
  ieltsAccessEnabled = false,
): boolean {
  if (role === "ADMIN" || role === "TEACHER") return true;
  return enrolledInIeltsClass || ieltsAccessEnabled;
}

const checkStudentIeltsAccess = cache(async (studentId: string): Promise<boolean> => {
  const row = await prisma.user.findUnique({
    where: { id: studentId },
    select: {
      ieltsAccessEnabled: true,
      memberships: {
        where: { classroom: { isIeltsClass: true, isArchived: false } },
        take: 1,
        select: { id: true },
      },
    },
  });
  return Boolean(row?.ieltsAccessEnabled || (row?.memberships.length ?? 0) > 0);
});

export async function userHasIeltsAccess(user: IeltsAccessUser): Promise<boolean> {
  if (user.role === "ADMIN" || user.role === "TEACHER") return true;
  return checkStudentIeltsAccess(user.id);
}
