import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { computeClassroomVocabSummary } from "@/lib/vocab/teacher-progress";
import { getVocabLogLookbackDate } from "@/lib/vocab/streak";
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
              _count: { select: { exerciseSubmissions: true } },
              ieltsAttempts: {
                where: { status: "GRADED" },
                orderBy: { gradedAt: "desc" },
                take: 1,
                select: { overallBand: true },
              },
            },
          },
        },
      },
    },
  });

  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  const studentIds = classroom.members.map((m) => m.student.id);
  const vocabDeckFilter = { OR: [{ classroomId }, { visibility: "PUBLIC_TEMPLATE" }] };
  const [vocabProgressRows, vocabReviewLogs] =
    studentIds.length > 0
      ? await Promise.all([
          prisma.vocabProgress.findMany({
            where: { userId: { in: studentIds }, card: { deck: vocabDeckFilter } },
            select: { userId: true, reps: true, isMastered: true, lastReviewAt: true },
          }),
          prisma.vocabReviewLog.findMany({
            where: {
              userId: { in: studentIds },
              deck: vocabDeckFilter,
              reviewedAt: { gte: getVocabLogLookbackDate() },
            },
            select: { userId: true, reviewedAt: true },
          }),
        ])
      : [[], []];

  const vocabSummary = computeClassroomVocabSummary({
    studentIds,
    progressRows: vocabProgressRows,
    reviewLogs: vocabReviewLogs,
  });

  return (
    <div>
      <Link
        href={`/classrooms/${classroomId}`}
        className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {t.classrooms.backToClassPrefix} {classroom.title}
      </Link>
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
            latestBand: m.student.ieltsAttempts[0]?.overallBand ?? null,
            submissionCount: m.student._count.exerciseSubmissions,
            vocabMastered: vs?.masteredCards ?? 0,
            vocabReviews7d: vs?.reviews7d ?? 0,
            vocabStreak: vs?.currentStreak ?? 0,
          };
        })}
      />
    </div>
  );
}
