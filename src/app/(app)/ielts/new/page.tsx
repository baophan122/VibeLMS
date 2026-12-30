import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getTeacherStudents } from "@/lib/auth/student-category";
import { IeltsTestBuilder } from "@/components/ielts/IeltsTestBuilder";

export default async function NewIeltsTestPage() {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const [classrooms, students] = await Promise.all([
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
      orderBy: { title: "asc" },
      select: { id: true, title: true, isIeltsClass: true },
    }),
    getTeacherStudents(user),
  ]);
  return <IeltsTestBuilder classrooms={classrooms} students={students} />;
}
