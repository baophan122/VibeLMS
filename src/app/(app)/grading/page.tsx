import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { teacherOwnedAssignmentWhere } from "@/lib/auth/student-category";
import { teacherOwnedIeltsAttemptWhere } from "@/lib/grading/submission-visibility";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { PageHeader } from "@/components/ui";
import { GradingQueueClient, type QueueItem } from "@/components/grading/GradingQueueClient";

const ACTIVE_QUEUE_STATUSES = ["SUBMITTED", "IN_REVIEW", "REVISION_REQUESTED"] as const;
const ALL_QUEUE_STATUSES = ["SUBMITTED", "IN_REVIEW", "GRADED", "REVISION_REQUESTED"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navGradingLabel, "grading", locale) };
}

export default async function GradingQueuePage() {
  const [user, { t }] = await Promise.all([
    requireRolePage(["TEACHER", "ADMIN"]),
    getServerMessages(),
  ]);

  const submissionScope =
    user.role === "TEACHER"
      ? { assignment: teacherOwnedAssignmentWhere(user.id) }
      : {};
  const attemptScope =
    user.role === "TEACHER" ? teacherOwnedIeltsAttemptWhere(user.id) : {};

  const submissionSelect = {
    id: true,
    status: true,
    submittedAt: true,
    overallScore: true,
    maxScore: true,
    student: { select: { name: true, email: true } },
    assignment: {
      select: { title: true, classroom: { select: { title: true } } },
    },
  } as const;

  const attemptSelect = {
    id: true,
    status: true,
    submittedAt: true,
    listeningBand: true,
    readingBand: true,
    writingBand: true,
    speakingBand: true,
    student: { select: { name: true, email: true } },
    test: { select: { title: true, module: true } },
  } as const;

  // Query active (ungraded) items separately from recent graded history so
  // accumulating older GRADED records can never starve pending submissions.
  const [
    activeSubmissions,
    recentGradedSubmissions,
    activeAttempts,
    recentGradedAttempts,
    submissionStatusCounts,
    attemptStatusCounts,
  ] = await Promise.all([
    prisma.exerciseSubmission.findMany({
      where: {
        ...submissionScope,
        status: { in: [...ACTIVE_QUEUE_STATUSES] },
      },
      orderBy: { submittedAt: "asc" },
      take: 200,
      select: submissionSelect,
    }),
    prisma.exerciseSubmission.findMany({
      where: {
        ...submissionScope,
        status: "GRADED",
      },
      orderBy: [{ gradedAt: "desc" }, { submittedAt: "desc" }],
      take: 50,
      select: submissionSelect,
    }),
    prisma.ieltsAttempt.findMany({
      where: {
        ...attemptScope,
        status: { in: [...ACTIVE_QUEUE_STATUSES] },
      },
      orderBy: { submittedAt: "asc" },
      take: 200,
      select: attemptSelect,
    }),
    prisma.ieltsAttempt.findMany({
      where: {
        ...attemptScope,
        status: "GRADED",
      },
      orderBy: [{ gradedAt: "desc" }, { submittedAt: "desc" }],
      take: 50,
      select: attemptSelect,
    }),
    prisma.exerciseSubmission.groupBy({
      by: ["status"],
      where: {
        ...submissionScope,
        status: { in: [...ALL_QUEUE_STATUSES] },
      },
      _count: { _all: true },
    }),
    prisma.ieltsAttempt.groupBy({
      by: ["status"],
      where: {
        ...attemptScope,
        status: { in: [...ALL_QUEUE_STATUSES] },
      },
      _count: { _all: true },
    }),
  ]);

  const submissions = [...activeSubmissions, ...recentGradedSubmissions];
  const attempts = [...activeAttempts, ...recentGradedAttempts];

  const items: QueueItem[] = [
    ...attempts.map((a) => ({
      id: a.id,
      kind: "IELTS" as const,
      href: `/grading/ielts/${a.id}`,
      status: a.status,
      studentName: a.student.name,
      studentEmail: a.student.email,
      title: a.test.title,
      contextLabel: a.test.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule,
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
      contextLabel: s.assignment.classroom?.title ?? t.roles.oneOnOne,
      submittedAt: s.submittedAt ? s.submittedAt.toISOString() : null,
      scoreLabel: s.overallScore != null ? `${s.overallScore}/${s.maxScore ?? "—"}` : undefined,
    })),
  ];

  const countByStatus = new Map<string, number>();
  for (const row of [...submissionStatusCounts, ...attemptStatusCounts]) {
    countByStatus.set(row.status, (countByStatus.get(row.status) ?? 0) + row._count._all);
  }

  const counts = {
    pending: countByStatus.get("SUBMITTED") ?? 0,
    inReview: countByStatus.get("IN_REVIEW") ?? 0,
    revisionRequested: countByStatus.get("REVISION_REQUESTED") ?? 0,
    graded: countByStatus.get("GRADED") ?? 0,
    total:
      (countByStatus.get("SUBMITTED") ?? 0) +
      (countByStatus.get("IN_REVIEW") ?? 0) +
      (countByStatus.get("GRADED") ?? 0) +
      (countByStatus.get("REVISION_REQUESTED") ?? 0),
  };

  const loadedGradedCount = recentGradedSubmissions.length + recentGradedAttempts.length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.grading.eyebrow}
        title={t.grading.title}
        subtitle={t.grading.subtitle}
      />
      <GradingQueueClient items={items} counts={counts} loadedGradedCount={loadedGradedCount} />
    </div>
  );
}
