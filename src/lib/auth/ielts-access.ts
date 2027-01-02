import { getStudentCategoryContext } from "@/lib/auth/student-category";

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

async function checkStudentIeltsAccess(studentId: string): Promise<boolean> {
  const ctx = await getStudentCategoryContext(studentId);
  return ctx.isIeltsStudent;
}

export async function userHasIeltsAccess(user: IeltsAccessUser): Promise<boolean> {
  if (user.role === "ADMIN" || user.role === "TEACHER") return true;
  return checkStudentIeltsAccess(user.id);
}
