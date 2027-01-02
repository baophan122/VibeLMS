import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Lock } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext, getTeacherStudents } from "@/lib/auth/student-category";
import {
  buildVisibleIeltsTestsWhere,
  canManageIeltsTest,
  canTeacherUseIeltsTest,
} from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { BandBadge, PageHeader, StatusBadge } from "@/components/ui";
import { IeltsHubImportButton } from "@/components/ielts/IeltsHubImportButton";
import { IeltsLibraryClient } from "@/components/ielts/IeltsLibraryClient";
import { formatDateShort } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navIeltsLabel, "ielts", locale) };
}

export default async function IeltsLibraryPage() {
  const [user, { t, locale }] = await Promise.all([requireUserPage(), getServerMessages()]);
  const hasIeltsAccess = await userHasIeltsAccess(user);
  if (!hasIeltsAccess) {
    return (
      <Card variation="outlined" padding="2.5rem" className="mx-auto max-w-lg text-center">
        <Lock className="mx-auto mb-3 h-8 w-8 text-vibe-dim" />
        <Heading level={4} className="font-bold">
          {t.ielts.ieltsLockedTitle}
        </Heading>
        <p className="mt-2 text-sm text-vibe-sub">{t.ielts.ieltsLockedBody}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/classrooms" className="vibe-btn-secondary">
            {t.ielts.joinIeltsClass}
          </Link>
          <Link href="/exercises" className="vibe-btn-primary">
            {t.ielts.goToExercises}
          </Link>
        </div>
      </Card>
    );
  }
  const isStaff = user.role === "TEACHER" || user.role === "ADMIN";
  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;

  const [tests, myAttempts, myInProgress, myGradedBands, myAttemptCounts, myAssignedMeta, ieltsClassrooms, directStudents] = await Promise.all([
    prisma.ieltsTest.findMany({
      where: buildVisibleIeltsTestsWhere(user, studentCtx),
      orderBy: { createdAt: "desc" },
      include: {
        audienceClassroom: { select: { title: true } },
        audienceStudent: { select: { name: true } },
        assignments: {
          where: user.role === "ADMIN" ? undefined : { classroom: { teacherId: user.id } },
          select: { classroom: { select: { title: true, teacherId: true } } },
        },
        sections: {
          orderBy: { orderIndex: "asc" },
          select: {
            skill: true,
            durationSec: true,
            groups: { select: { _count: { select: { questions: true } } } },
          },
        },
        _count: { select: { attempts: true } },
      },
    }),
    prisma.ieltsAttempt.findMany({
      where: { studentId: user.id },
      orderBy: { startedAt: "desc" },
      take: 8,
      select: {
        id: true,
        mode: true,
        status: true,
        startedAt: true,
        overallBand: true,
        listeningBand: true,
        readingBand: true,
        writingBand: true,
        speakingBand: true,
        test: {
          select: {
            title: true,
            module: true,
            sections: { orderBy: { orderIndex: "asc" }, select: { skill: true } },
          },
        },
      },
    }),
    prisma.ieltsAttempt.findMany({
      where: { studentId: user.id, status: { in: ["IN_PROGRESS", "REVISION_REQUESTED"] } },
      orderBy: { startedAt: "desc" },
      take: 10,
      select: {
        id: true,
        testId: true,
        mode: true,
        status: true,
        currentSkill: true,
        startedAt: true,
        test: { select: { title: true } },
      },
    }),
    prisma.ieltsAttempt.findMany({
      where: { studentId: user.id, status: "GRADED", overallBand: { not: null } },
      orderBy: [{ gradedAt: "desc" }, { startedAt: "desc" }],
      select: { id: true, testId: true, overallBand: true },
    }),
    !isStaff
      ? prisma.ieltsAttempt.groupBy({
          by: ["testId"],
          where: { studentId: user.id },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    !isStaff && studentCtx && studentCtx.classroomIds.length > 0
      ? prisma.ieltsAssignment.findMany({
          where: {
            classroomId: { in: studentCtx.classroomIds },
            classroom: { isArchived: false },
          },
          select: {
            testId: true,
            maxAttempts: true,
            attempts: {
              where: { studentId: user.id },
              select: { id: true },
            },
          },
        })
      : Promise.resolve([]),
    isStaff
      ? prisma.classroom.findMany({
          where: {
            isArchived: false,
            isIeltsClass: true,
            ...(user.role === "ADMIN" ? {} : { teacherId: user.id }),
          },
          orderBy: { title: "asc" },
          select: { id: true, title: true, isIeltsClass: true },
        })
      : Promise.resolve([]),
    isStaff ? getTeacherStudents(user) : Promise.resolve([]),
  ]);

  const bestBandByTestId: Record<string, number> = {};
  const latestBandByTestId: Record<string, number> = {};
  for (const row of myGradedBands) {
    if (row.overallBand == null) continue;
    if (latestBandByTestId[row.testId] == null) {
      latestBandByTestId[row.testId] = row.overallBand;
    }
    const prev = bestBandByTestId[row.testId];
    if (prev == null || row.overallBand > prev) {
      bestBandByTestId[row.testId] = row.overallBand;
    }
  }

  const myAttemptCountByTestId: Record<string, number> = {};
  for (const row of myAttemptCounts) {
    myAttemptCountByTestId[row.testId] = row._count._all;
  }

  const remainingAttemptsByTestId: Record<string, number> = {};
  for (const assignment of myAssignedMeta) {
    const rem = Math.max(0, assignment.maxAttempts - assignment.attempts.length);
    const prev = remainingAttemptsByTestId[assignment.testId];
    if (prev == null || rem > prev) {
      remainingAttemptsByTestId[assignment.testId] = rem;
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={t.ielts.eyebrow}
        title={t.ielts.title}
        subtitle={t.ielts.subtitle}
        actions={
          isStaff ? (
            <div className="flex flex-wrap items-center gap-2">
              <IeltsHubImportButton
                classrooms={ieltsClassrooms}
                students={directStudents}
              />
              <Link href="/ielts/new" className="vibe-btn-primary">
                <Plus className="h-4 w-4" /> {t.ielts.createMockTest}
              </Link>
            </div>
          ) : undefined
        }
      />

      <IeltsLibraryClient
        tests={tests.map((test) => ({
          id: test.id,
          title: test.title,
          description: test.description,
          module: test.module,
          status: test.status,
          audienceScope: test.audienceScope,
          audienceClassroomId: test.audienceClassroomId,
          audienceClassroomTitle: test.audienceClassroom?.title ?? null,
          audienceStudentName: test.audienceStudent?.name ?? null,
          assignedClassroomNames: Array.from(
            new Set(
              test.assignments
                .filter((a) => user.role === "ADMIN" || a.classroom.teacherId === user.id)
                .map((a) => a.classroom.title),
            ),
          ),
          attemptCount: isStaff ? test._count.attempts : (myAttemptCountByTestId[test.id] ?? 0),
          canEdit: canManageIeltsTest(user, test),
          canDuplicate: canTeacherUseIeltsTest(user, test),
          sections: test.sections.map((s) => ({
            skill: s.skill,
            durationSec: s.durationSec,
            questionCount: s.groups.reduce((sum, g) => sum + g._count.questions, 0),
          })),
        }))}
        inProgressAttempts={myInProgress.map((a) => ({
          id: a.id,
          testId: a.testId,
          testTitle: a.test.title,
          mode: a.mode,
          status: a.status,
          currentSkill: a.currentSkill,
          startedAt: a.startedAt.toISOString(),
        }))}
        bestBandByTestId={bestBandByTestId}
        latestBandByTestId={latestBandByTestId}
        remainingAttemptsByTestId={remainingAttemptsByTestId}
        ieltsClassrooms={ieltsClassrooms}
        isStaff={isStaff}
      />

      {myAttempts.length > 0 && (
        <div>
          <Heading level={4} className="mb-3 font-bold">
            {t.ielts.attemptHistory}
          </Heading>
          <div className="space-y-2.5">
            {myAttempts.map((a) => (
              <Link
                key={a.id}
                href={
                  a.status === "IN_PROGRESS"
                    ? `/ielts/run/${a.id}`
                    : `/ielts/attempts/${a.id}/report`
                }
                className="block"
              >
                <Card variation="outlined" padding="1rem" className="transition hover:border-vibe-teal">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold">{a.test.title}</div>
                      <div className="text-xs text-vibe-sub">
                        {a.mode === "EXAM" ? t.ielts.examModeShort : t.ielts.practiceModeShort} ·{" "}
                        {formatDateShort(a.startedAt, locale)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const skills = new Set(a.test.sections.map((s) => s.skill));
                        const showAll = skills.size === 0;
                        const revealSubjective = isStaff || a.status === "GRADED";
                        return (
                          <>
                            {revealSubjective && a.overallBand != null && (
                              <BandBadge band={a.overallBand} label={t.grading.overallBandLabel} />
                            )}
                            {(showAll || skills.has("LISTENING")) && (
                              <BandBadge band={a.listeningBand} label="L" />
                            )}
                            {(showAll || skills.has("READING")) && (
                              <BandBadge band={a.readingBand} label="R" />
                            )}
                            {(showAll || skills.has("WRITING")) && (
                              <BandBadge band={revealSubjective ? a.writingBand : null} label="W" />
                            )}
                            {(showAll || skills.has("SPEAKING")) && (
                              <BandBadge band={revealSubjective ? a.speakingBand : null} label="S" />
                            )}
                          </>
                        );
                      })()}
                      <StatusBadge status={a.status} />
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
