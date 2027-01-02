import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { getClassroomVocabSummary } from "@/lib/vocab/teacher-progress";
import { teacherOwnedIeltsAttemptWhere } from "@/lib/grading/submission-visibility";
import { PageHeader } from "@/components/ui";
import { RosterClient } from "@/components/classrooms/RosterClient";

export default async function ClassroomStudentsPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { t }, { classroomId }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getServerMessages(),
    params,
  ]);

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      title: true,
      teacherId: true,
      isIeltsClass: true,
      members: {
        orderBy: { joinedAt: "desc" },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarColor: true,
              avatarFileId: true,
              lastSeenAt: true,
            },
          },
        },
      },
    },
  });

  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  const studentIds = classroom.members.map((m) => m.student.id);
  const [vocabSummary, subGroups, gradedAttempts] = await Promise.all([
    getClassroomVocabSummary({
      classroomId,
      isIeltsClass: classroom.isIeltsClass,
      studentIds,
    }),
    studentIds.length > 0
      ? prisma.exerciseSubmission.groupBy({
          by: ["studentId"],
          where: {
            studentId: { in: studentIds },
            assignment: {
              OR: [
                { classroomId },
                { classroomId: null, assignedById: classroom.teacherId },
              ],
            },
          },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    studentIds.length > 0
      ? prisma.ieltsAttempt.findMany({
          where: {
            studentId: { in: studentIds },
            status: "GRADED",
            ...(user.role === "TEACHER"
              ? teacherOwnedIeltsAttemptWhere(user.id)
              : {
                  OR: [
                    { assignment: { classroomId } },
                    teacherOwnedIeltsAttemptWhere(classroom.teacherId),
                  ],
                }),
          },
          orderBy: { gradedAt: "desc" },
          select: { studentId: true, overallBand: true },
        })
      : Promise.resolve([]),
  ]);

  const subCountByStudent = new Map(subGroups.map((g) => [g.studentId, g._count._all]));
  const latestBandByStudent = new Map<string, number | null>();
  for (const att of gradedAttempts) {
    if (!latestBandByStudent.has(att.studentId)) {
      latestBandByStudent.set(att.studentId, att.overallBand);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.classrooms.rosterEyebrow}
        title={t.classrooms.rosterTitle}
        subtitle={t.classrooms.rosterSubtitle}
      />
      <RosterClient
        classroomId={classroomId}
        initialNowMs={Date.now()}
        initialStudents={classroom.members.map((m) => {
          const vs = vocabSummary.byStudent.get(m.student.id);
          return {
            studentId: m.student.id,
            name: m.student.name,
            email: m.student.email,
            avatarColor: m.student.avatarColor,
            avatarFileId: m.student.avatarFileId,
            lastSeenAt: m.student.lastSeenAt ? m.student.lastSeenAt.toISOString() : null,
            joinedAt: m.joinedAt.toISOString(),
            latestBand: latestBandByStudent.get(m.student.id) ?? null,
            submissionCount: subCountByStudent.get(m.student.id) ?? 0,
            vocabMastered: vs?.masteredCards ?? 0,
            vocabReviews7d: vs?.reviews7d ?? 0,
            vocabStreak: vs?.currentStreak ?? 0,
          };
        })}
      />
    </div>
  );
}
