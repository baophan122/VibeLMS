import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getTeacherStudents } from "@/lib/auth/student-category";
import { ExerciseBuilder } from "@/components/exercises/ExerciseBuilder";

export default async function NewExercisePage() {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const [classrooms, students] = await Promise.all([
    prisma.classroom.findMany({
      where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
      orderBy: { title: "asc" },
      select: { id: true, title: true, isIeltsClass: true },
    }),
    getTeacherStudents(user),
  ]);
  return <ExerciseBuilder mode="create" classrooms={classrooms} students={students} />;
}
