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

export async function userHasIeltsAccess(user: IeltsAccessUser): Promise<boolean> {
  if (user.role === "ADMIN" || user.role === "TEACHER") return true;
  const membership = await prisma.classroomMember.findFirst({
    where: {
      studentId: user.id,
      classroom: { isIeltsClass: true, isArchived: false },
    },
    select: { id: true },
  });
  return Boolean(membership);
}
