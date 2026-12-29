import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { GradingQueueClient, type QueueItem } from "@/components/grading/GradingQueueClient";

export default async function GradingQueuePage() {
  const [user, { t }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getServerMessages(),
  ]);

  const [submissions, attempts] = await Promise.all([
    prisma.exerciseSubmission.findMany({
      where: {
        status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED", "REVISION_REQUESTED"] },
        ...(user.role === "TEACHER"
          ? { assignment: teacherOwnedAssignmentWhere(user.id) }
          : {}),
      },
      orderBy: { submittedAt: "asc" },
      take: 100,
      select: {
        id: true,
        status: true,
        submittedAt: true,
        overallScore: true,
        maxScore: true,
        student: { select: { name: true, email: true } },
        assignment: {
          select: { title: true, classroom: { select: { title: true } } },
        },
      },
    }),
    prisma.ieltsAttempt.findMany({
      where: {
        status: { in: ["SUBMITTED", "IN_REVIEW", "GRADED", "REVISION_REQUESTED"] },
        ...(user.role === "TEACHER"
          ? {
              OR: [
                { test: { authorId: user.id } },
                { assignment: { classroom: { teacherId: user.id } } },
              ],
            }
          : {}),
      },
      orderBy: { submittedAt: "asc" },
      take: 100,
      select: {
        id: true,
        status: true,
        submittedAt: true,
        listeningBand: true,
        readingBand: true,
        writingBand: true,
        speakingBand: true,
        student: { select: { name: true, email: true } },
        test: { select: { title: true, module: true } },
      },
    }),
  ]);

  const items: QueueItem[] = [
    ...attempts.map((a) => ({
      id: a.id,
      kind: "IELTS" as const,
      href: `/grading/ielts/${a.id}`,
      status: a.status,
      studentName: a.student.name,
      studentEmail: a.student.email,
      title: a.test.title,
      contextLabel: `IELTS ${a.test.module === "ACADEMIC" ? "Academic" : "GT"}`,
      submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
      bands: {
        l: a.listeningBand,
        r: a.readingBand,
        w: a.writingBand,
        s: a.speakingBand,
      },
    })),
    ...submissions.map((s) => ({
      id: s.id,
      kind: "EXERCISE" as const,
      href: `/grading/exercise/${s.id}`,
      status: s.status,
      studentName: s.student.name,
      studentEmail: s.student.email,
      title: s.assignment.title,
      contextLabel: s.assignment.classroom?.title ?? "1-on-1",
      submittedAt: s.submittedAt ? s.submittedAt.toISOString() : null,
      scoreLabel: s.overallScore != null ? `${s.overallScore}/${s.maxScore ?? "—"}` : undefined,
    })),
  ];

  const counts = {
    pending: items.filter((i) => i.status === "SUBMITTED").length,
    inReview: items.filter((i) => i.status === "IN_REVIEW").length,
    graded: items.filter((i) => i.status === "GRADED").length,
  };

  return (
    <div>
      <PageHeader
        eyebrow={t.grading.eyebrow}
        title={t.grading.title}
        subtitle={t.grading.subtitle}
      />
      <GradingQueueClient items={items} counts={counts} />
    </div>
  );
}
