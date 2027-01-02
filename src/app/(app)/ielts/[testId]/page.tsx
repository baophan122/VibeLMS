import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Eye, Pencil, Lock } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import {
  canManageIeltsTest,
  canStudentAccessIeltsTestByAudience,
  canTeacherUseIeltsTest,
} from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { parseAssignedGroupIdsForTest, parseSelectedGroupIds } from "@/lib/ielts/attempt-scope";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { TestLobbyClient } from "@/components/ielts/TestLobbyClient";
import { IeltsAssignButton } from "@/components/ielts/IeltsAssignButton";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}): Promise<Metadata> {
  const [user, settings, { locale }, { testId }, { assignmentId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
    searchParams,
  ]);
  const fallback = resolveNavLabel(settings.navIeltsLabel, "ielts", locale);
  if (!user) return { title: fallback };

  const [test, studentCtx] = await Promise.all([
    prisma.ieltsTest.findUnique({
      where: { id: testId },
      select: {
        id: true,
        title: true,
        status: true,
        authorId: true,
        audienceScope: true,
        audienceClassroomId: true,
        audienceStudentId: true,
      },
    }),
    user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
  ]);

  if (
    !test ||
    (user.role === "STUDENT" && test.status !== "PUBLISHED") ||
    (user.role === "TEACHER" && !canTeacherUseIeltsTest(user, test))
  ) {
    return { title: fallback };
  }

  if (user.role === "STUDENT") {
    if (!studentCtx?.isIeltsStudent) return { title: fallback };
    let hasAssign = false;
    if (studentCtx.classroomIds.length > 0) {
      const assign = assignmentId
        ? await prisma.ieltsAssignment.findFirst({
            where: {
              id: assignmentId,
              testId,
              classroomId: { in: studentCtx.classroomIds },
              classroom: { isArchived: false },
            },
            select: { id: true },
          })
        : await prisma.ieltsAssignment.findFirst({
            where: {
              testId,
              classroomId: { in: studentCtx.classroomIds },
              classroom: { isArchived: false },
            },
            select: { id: true },
          });
      hasAssign = Boolean(assign);
    }
    if (!canStudentAccessIeltsTestByAudience(user, test, studentCtx, hasAssign)) {
      return { title: fallback };
    }
  }

  return { title: test.title };
}

export default async function IeltsLobbyPage({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}) {
  const [user, { testId }, { assignmentId }, settings, { t }] = await Promise.all([
    requireUserPage(),
    params,
    searchParams,
    getSiteSettings(),
    getServerMessages(),
  ]);

  const isStaff = user.role !== "STUDENT";
  const [test, studentCtx, rawAssign, inProgressForTest, ieltsClassrooms] = await Promise.all([
    prisma.ieltsTest.findUnique({
      where: { id: testId },
      include: {
        audienceClassroom: { select: { teacherId: true } },
        assignments: {
          where: user.role === "ADMIN" ? undefined : { classroom: { teacherId: user.id } },
          select: { classroom: { select: { title: true, teacherId: true } } },
        },
        sections: {
          orderBy: { orderIndex: "asc" },
          include: {
            audioFile: {
              select: { audioTranscript: { select: { status: true } } },
            },
            groups: {
              orderBy: { orderIndex: "asc" },
              select: {
                id: true,
                title: true,
                promptMetaJson: true,
                _count: { select: { questions: true } },
                audioFile: {
                  select: { audioTranscript: { select: { status: true } } },
                },
              },
            },
          },
        },
      },
    }),
    user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
    assignmentId
      ? prisma.ieltsAssignment.findFirst({
          where: { id: assignmentId, testId, classroom: { isArchived: false } },
          select: {
            id: true,
            allowExam: true,
            allowPractice: true,
            lockSections: true,
            openAt: true,
            dueAt: true,
            maxAttempts: true,
            assignedGroupIdsJson: true,
            classroomId: true,
            classroom: { select: { teacherId: true } },
            attempts: {
              where: { studentId: user.id },
              select: { id: true },
            },
          },
        })
      : user.role === "STUDENT"
        ? prisma.ieltsAssignment.findFirst({
            where: {
              testId,
              classroom: {
                isArchived: false,
                members: { some: { studentId: user.id } },
              },
            },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              allowExam: true,
              allowPractice: true,
              lockSections: true,
              openAt: true,
              dueAt: true,
              maxAttempts: true,
              assignedGroupIdsJson: true,
              classroomId: true,
              classroom: { select: { teacherId: true } },
              attempts: {
                where: { studentId: user.id },
                select: { id: true },
              },
            },
          })
        : Promise.resolve(null),
    prisma.ieltsAttempt.findMany({
      where: {
        testId,
        studentId: user.id,
        status: "IN_PROGRESS",
      },
      orderBy: { startedAt: "desc" },
      select: { mode: true, assignmentId: true, selectedGroupIdsJson: true },
    }),
    isStaff
      ? prisma.classroom.findMany({
          where: {
            isArchived: false,
            isIeltsClass: true,
            ...(user.role === "ADMIN" ? {} : { teacherId: user.id }),
          },
          orderBy: { title: "asc" },
          select: { id: true, title: true },
        })
      : Promise.resolve([]),
  ]);

  if (
    !test ||
    (user.role === "STUDENT" && test.status !== "PUBLISHED") ||
    (user.role === "TEACHER" && !canTeacherUseIeltsTest(user, test))
  ) {
    notFound();
  }

  const hasIeltsAccess = user.role !== "STUDENT" ? true : Boolean(studentCtx?.isIeltsStudent);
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

  let assign: {
    id: string;
    allowExam: boolean;
    allowPractice: boolean;
    lockSections: boolean;
    openAt: Date | null;
    dueAt: Date | null;
    maxAttempts: number;
    assignedGroupIdsJson: string | null;
    attempts: Array<{ id: string }>;
  } | null = null;
  if (rawAssign) {
    if (user.role === "ADMIN" || rawAssign.classroom.teacherId === user.id) {
      assign = rawAssign;
    } else if (
      user.role === "STUDENT" &&
      studentCtx?.classroomIds.includes(rawAssign.classroomId)
    ) {
      assign = rawAssign;
    }
  }

  if (
    user.role === "STUDENT" &&
    !canStudentAccessIeltsTestByAudience(user, test, studentCtx, Boolean(assign))
  ) {
    notFound();
  }

  const canEdit = canManageIeltsTest(user, test);
  const targetAssignId = assign?.id ?? null;
  const attemptsUsed = assign ? assign.attempts.length : 0;
  const resumableAttempts = inProgressForTest.filter((a) => a.assignmentId === targetAssignId);
  const resumableModes = Array.from(
    new Set(resumableAttempts.map((a) => a.mode as "EXAM" | "PRACTICE")),
  );
  const resumableSelectedGroupsByMode: Partial<Record<"EXAM" | "PRACTICE", string[] | null>> = {};
  for (const a of resumableAttempts) {
    const m = a.mode as "EXAM" | "PRACTICE";
    if (!(m in resumableSelectedGroupsByMode)) {
      resumableSelectedGroupsByMode[m] = parseSelectedGroupIds(a.selectedGroupIdsJson);
    }
  }
  const listeningSec = test.sections.find((s) => s.skill === "LISTENING");
  const hasListeningDictation = Boolean(
    listeningSec &&
      (listeningSec.audioMode === "PER_SECTION"
        ? listeningSec.groups.some((g) => g.audioFile?.audioTranscript?.status === "READY")
        : listeningSec.audioFile?.audioTranscript?.status === "READY"),
  );
  const isEmbargoed = Boolean(assign?.openAt && assign.openAt.getTime() > Date.now());
  const canOpenDictation =
    hasListeningDictation &&
    (user.role !== "STUDENT" ||
      ((assign?.allowPractice ?? true) &&
        settings.enableIeltsPracticeMode &&
        !resumableModes.includes("EXAM") &&
        !isEmbargoed));

  const assignedGroupIds = assign
    ? parseAssignedGroupIdsForTest(test.sections, assign.assignedGroupIdsJson)
    : null;
  const totalTestGroups = test.sections.reduce((sum, s) => sum + s.groups.length, 0);
  const assignableSections =
    totalTestGroups > 1
      ? test.sections.map((s) => ({
          id: s.id,
          skill: s.skill,
          groups: s.groups.map((g) => ({ id: g.id, title: g.title })),
        }))
      : undefined;

  const assignedClassroomNames = Array.from(
    new Set(
      test.assignments
        .filter((a) => user.role === "ADMIN" || a.classroom.teacherId === user.id)
        .map((a) => a.classroom.title),
    ),
  );

  return (
    <div className="space-y-4">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
        <Link href="/ielts" className="vibe-btn-ghost vibe-btn-sm">
          <ArrowLeft className="h-3.5 w-3.5" /> {t.ielts.backToLibrary}
        </Link>
        {isStaff && (
          <div className="flex flex-wrap items-center gap-2">
            {test.status === "PUBLISHED" && ieltsClassrooms.length > 0 && (
              <IeltsAssignButton
                testId={test.id}
                testTitle={test.title}
                classrooms={ieltsClassrooms}
                defaultClassroomId={test.audienceClassroomId}
                assignedClassroomNames={assignedClassroomNames}
                audienceScope={test.audienceScope}
                sections={assignableSections}
              />
            )}
            <Link href={`/ielts/${test.id}/preview`} className="vibe-btn-secondary vibe-btn-sm">
              <Eye className="h-3.5 w-3.5" /> {t.ielts.previewAsStudentBtn}
            </Link>
            {canEdit && (
              <Link href={`/ielts/${test.id}/edit`} className="vibe-btn-secondary vibe-btn-sm">
                <Pencil className="h-3.5 w-3.5" /> {t.ielts.editTestAudio}
              </Link>
            )}
          </div>
        )}
      </div>
      <TestLobbyClient
        testId={test.id}
        assignmentId={assign?.id ?? null}
        assignedGroupIds={assignedGroupIds}
        title={test.title}
        description={test.description}
        module={test.module}
        allowExam={assign?.allowExam ?? true}
        allowPractice={(assign?.allowPractice ?? true) && settings.enableIeltsPracticeMode}
        lockSections={Boolean(assign?.lockSections)}
        openAt={assign?.openAt ? assign.openAt.toISOString() : null}
        dueAt={assign?.dueAt ? assign.dueAt.toISOString() : null}
        attemptsUsed={assign ? attemptsUsed : undefined}
        maxAttempts={assign?.maxAttempts}
        isStaff={isStaff}
        resumableModes={resumableModes}
        resumableSelectedGroupsByMode={resumableSelectedGroupsByMode}
        dictationHref={canOpenDictation ? `/ielts/${test.id}/dictation` : null}
        sections={test.sections.map((s) => ({
          skill: s.skill,
          durationSec: s.durationSec,
          audioMode: s.audioMode,
          questionCount: s.groups.reduce((sum, g) => sum + g._count.questions, 0),
          groups: s.groups.map((g) => {
            const meta = safeJsonParse<{ recommendedMinutes?: number } | null>(
              g.promptMetaJson,
              null,
            );
            return {
              id: g.id,
              title: g.title,
              questionCount: g._count.questions,
              promptMeta:
                typeof meta?.recommendedMinutes === "number"
                  ? { recommendedMinutes: meta.recommendedMinutes }
                  : null,
            };
          }),
        }))}
      />
    </div>
  );
}
