import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Lock } from "lucide-react";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { canStudentAccessIeltsTestByAudience } from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { TestLobbyClient } from "@/components/ielts/TestLobbyClient";

export default async function IeltsLobbyPage({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}) {
  const user = await requireUserPage();
  const { testId } = await params;
  const { assignmentId } = await searchParams;

  const test = await prisma.ieltsTest.findUnique({
    where: { id: testId },
    include: {
      audienceClassroom: { select: { teacherId: true } },
      sections: {
        orderBy: { orderIndex: "asc" },
        include: {
          audioFile: {
            select: { audioTranscript: { select: { status: true } } },
          },
          groups: {
            select: {
              _count: { select: { questions: true } },
              audioFile: {
                select: { audioTranscript: { select: { status: true } } },
              },
            },
          },
        },
      },
    },
  });
  const teacherTargeted =
    user.role === "TEACHER" &&
    test?.status === "PUBLISHED" &&
    test.audienceScope === "CLASSROOM" &&
    test.audienceClassroom?.teacherId === user.id;
  if (
    !test ||
    (user.role === "STUDENT" && test.status !== "PUBLISHED") ||
    (user.role === "TEACHER" &&
      test.authorId !== user.id &&
      !(test.status === "PUBLISHED" && test.isTemplate) &&
      !teacherTargeted)
  ) {
    notFound();
  }

  const [rawAssign, settings, { t }, hasIeltsAccess] = await Promise.all([
    assignmentId
      ? prisma.ieltsAssignment.findFirst({
          where: { id: assignmentId, testId: test.id, classroom: { isArchived: false } },
          select: {
            id: true,
            allowExam: true,
            allowPractice: true,
            openAt: true,
            dueAt: true,
            maxAttempts: true,
            classroomId: true,
            classroom: { select: { teacherId: true } },
          },
        })
      : user.role === "STUDENT"
        ? prisma.ieltsAssignment.findFirst({
            where: {
              testId: test.id,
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
              openAt: true,
              dueAt: true,
              maxAttempts: true,
              classroomId: true,
              classroom: { select: { teacherId: true } },
            },
          })
        : Promise.resolve(null),
    getSiteSettings(),
    getServerMessages(),
    userHasIeltsAccess(user),
  ]);

  let assign: {
    id: string;
    allowExam: boolean;
    allowPractice: boolean;
    openAt: Date | null;
    dueAt: Date | null;
    maxAttempts: number;
  } | null = null;
  if (rawAssign) {
    if (user.role === "ADMIN" || rawAssign.classroom.teacherId === user.id) {
      assign = rawAssign;
    } else if (user.role === "STUDENT") {
      const member = await prisma.classroomMember.findUnique({
        where: {
          classroomId_studentId: { classroomId: rawAssign.classroomId, studentId: user.id },
        },
        select: { id: true },
      });
      if (member) assign = rawAssign;
    }
  }

  if (!hasIeltsAccess) {
    return (
      <Card variation="outlined" padding="2.5rem" className="mx-auto max-w-lg text-center">
        <Lock className="mx-auto mb-3 h-8 w-8 text-vibe-dim" />
        <Heading level={4} className="font-bold">
          {t.ielts.ieltsLockedTitle}
        </Heading>
        <p className="mt-2 text-sm text-vibe-sub">{t.ielts.ieltsLockedBody}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/classrooms" className="vibe-btn-secondary px-4 py-2 text-xs">
            {t.ielts.joinIeltsClass}
          </Link>
          <Link href="/exercises" className="vibe-btn-primary px-4 py-2 text-xs">
            {t.ielts.goToExercises}
          </Link>
        </div>
      </Card>
    );
  }

  if (user.role === "STUDENT") {
    const studentCtx = await getStudentCategoryContext(user.id);
    if (!canStudentAccessIeltsTestByAudience(user, test, studentCtx, Boolean(assign))) {
      notFound();
    }
  }

  const canEdit = user.role === "ADMIN" || (user.role === "TEACHER" && test.authorId === user.id);
  const [inProgressAttempts, attemptsUsed] = await Promise.all([
    prisma.ieltsAttempt.findMany({
      where: {
        testId: test.id,
        assignmentId: assign?.id ?? null,
        studentId: user.id,
        status: "IN_PROGRESS",
      },
      select: { mode: true },
    }),
    assign
      ? prisma.ieltsAttempt.count({
          where: {
            assignmentId: assign.id,
            studentId: user.id,
          },
        })
      : Promise.resolve(0),
  ]);
  const resumableModes = Array.from(
    new Set(inProgressAttempts.map((a) => a.mode as "EXAM" | "PRACTICE")),
  );
  const listeningSec = test.sections.find((s) => s.skill === "LISTENING");
  const hasListeningDictation = Boolean(
    listeningSec &&
      (listeningSec.audioMode === "PER_SECTION"
        ? listeningSec.groups.some((g) => g.audioFile?.audioTranscript?.status === "READY")
        : listeningSec.audioFile?.audioTranscript?.status === "READY"),
  );
  const canOpenDictation =
    hasListeningDictation &&
    (user.role !== "STUDENT" ||
      ((assign?.allowPractice ?? true) &&
        settings.enableIeltsPracticeMode &&
        !resumableModes.includes("EXAM")));

  return (
    <div className="space-y-4">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2">
        <Link
          href="/ielts"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t.ielts.backToLibrary}
        </Link>
        {canEdit && (
          <Link
            href={`/ielts/${test.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-surface px-3 py-1.5 text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
          >
            <Pencil className="h-3.5 w-3.5" /> {t.ielts.editTestAudio}
          </Link>
        )}
      </div>
      <TestLobbyClient
        testId={test.id}
        assignmentId={assign?.id ?? null}
        title={test.title}
        description={test.description}
        module={test.module}
        allowExam={assign?.allowExam ?? true}
        allowPractice={(assign?.allowPractice ?? true) && settings.enableIeltsPracticeMode}
        openAt={assign?.openAt ? assign.openAt.toISOString() : null}
        dueAt={assign?.dueAt ? assign.dueAt.toISOString() : null}
        attemptsUsed={assign ? attemptsUsed : undefined}
        maxAttempts={assign?.maxAttempts}
        isStaff={user.role !== "STUDENT"}
        resumableModes={resumableModes}
        dictationHref={canOpenDictation ? `/ielts/${test.id}/dictation` : null}
        sections={test.sections.map((s) => ({
          skill: s.skill,
          durationSec: s.durationSec,
          questionCount: s.groups.reduce((sum, g) => sum + g._count.questions, 0),
        }))}
      />
    </div>
  );
}
