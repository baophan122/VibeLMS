import { cache } from "react";
import { prisma } from "@/lib/db";

export interface IeltsAccessUser {
  id: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
}

/**
 * Pure access rule:
 * - ADMIN and TEACHER can always access IELTS Practice (to author, preview, or grade).
 * - STUDENT can access IELTS Practice ONLY if enrolled in at least one active IELTS class.
 */
export function canAccessIeltsPractice(
  role: IeltsAccessUser["role"],
  enrolledInIeltsClass: boolean,
): boolean {
  if (role === "ADMIN" || role === "TEACHER") return true;
  return enrolledInIeltsClass;
}

const checkStudentIeltsMembership = cache(async (studentId: string): Promise<boolean> => {
  const membership = await prisma.classroomMember.findFirst({
    where: {
      studentId,
      classroom: { isIeltsClass: true, isArchived: false },
    },
    select: { id: true },
  });
  return Boolean(membership);
});

export async function userHasIeltsAccess(user: IeltsAccessUser): Promise<boolean> {
  if (user.role === "ADMIN" || user.role === "TEACHER") return true;
  return checkStudentIeltsMembership(user.id);
}
