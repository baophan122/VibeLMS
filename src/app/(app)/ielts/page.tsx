import Link from "next/link";
import { Award, Plus, Headphones, BookOpen, PenTool, Mic, ArrowRight, Lock } from "lucide-react";
import { Badge, Card, Heading, Text } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { userHasIeltsAccess } from "@/lib/auth/ielts-access";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { buildVisibleIeltsTestsWhere } from "@/lib/auth/audience";
import { getServerMessages } from "@/lib/i18n/server";
import { BandBadge, PageHeader, StatusBadge } from "@/components/ui";
import { formatAudienceBadgeLabel } from "@/components/ui/AudienceSelector";
import { IeltsHubImportButton } from "@/components/ielts/IeltsHubImportButton";
import { IeltsDeleteTestButton } from "@/components/ielts/IeltsDeleteTestButton";
import { IeltsAssignButton } from "@/components/ielts/IeltsAssignButton";
import { formatDateShort } from "@/lib/utils";

const SKILL_ICON = {
  LISTENING: Headphones,
  READING: BookOpen,
  WRITING: PenTool,
  SPEAKING: Mic,
} as const;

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
  const isStaff = user.role === "TEACHER" || user.role === "ADMIN";
  const skillLabel: Record<string, string> = {
    LISTENING: t.ielts.skillListening,
    READING: t.ielts.skillReading,
    WRITING: t.ielts.skillWriting,
    SPEAKING: t.ielts.skillSpeaking,
  };

  const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;

  const [tests, myAttempts, ieltsClassrooms] = await Promise.all([
    prisma.ieltsTest.findMany({
      where: buildVisibleIeltsTestsWhere(user, studentCtx),
      orderBy: { createdAt: "desc" },
      include: {
        audienceClassroom: { select: { title: true } },
        audienceStudent: { select: { name: true } },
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
        test: { select: { title: true, module: true } },
      },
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

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow={t.ielts.eyebrow}
        title={t.ielts.title}
        subtitle={t.ielts.subtitle}
        actions={
          isStaff ? (
            <div className="flex flex-wrap items-center gap-2">
              <IeltsHubImportButton />
              <Link
                href="/ielts/new"
                className="vibe-btn-primary"
              >
                <Plus className="h-4 w-4" /> {t.ielts.createMockTest}
              </Link>
            </div>
          ) : undefined
        }
      />

      {tests.length === 0 ? (
        <Card variation="outlined" padding="2.5rem" className="text-center">
          <Award className="mx-auto mb-3 h-8 w-8 text-vibe-dim" />
          <Heading level={5} className="font-bold">
            {t.ielts.emptyTestsTitle}
          </Heading>
          <p className="mt-1.5 text-sm text-vibe-sub">{t.ielts.emptyTestsDesc}</p>
          {isStaff && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <IeltsHubImportButton />
              <Link href="/ielts/new" className="vibe-btn-primary">
                <Plus className="h-4 w-4" /> {t.ielts.createMockTest}
              </Link>
            </div>
          )}
        </Card>
      ) : (
      <div className="grid gap-5 md:grid-cols-2">
        {tests.map((test) => {
          const totalMins = Math.round(
            test.sections.reduce((sum, s) => sum + s.durationSec, 0) / 60,
          );
          return (
            <Card key={test.id} variation="outlined" padding="1.5rem" className="flex flex-col justify-between transition hover:shadow-md">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge size="small" variation="info">
                      {test.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule}
                    </Badge>
                    {isStaff && test.audienceScope && test.audienceScope !== "ALL" && (
                      <Badge
                        size="small"
                        variation={test.audienceScope === "PRIVATE" ? "warning" : undefined}
                      >
                        {formatAudienceBadgeLabel(
                          test.audienceScope,
                          test.audienceClassroom?.title,
                          test.audienceStudent?.name,
                          t,
                        )}
                      </Badge>
                    )}
                  </div>
                  <span className="font-mono text-xs text-vibe-sub">
                    ~{totalMins} {t.ielts.minsUnit} · {test.sections.length} {t.ielts.skillsUnit}
                  </span>
                </div>
                <Heading level={4} className="font-extrabold">
                  {test.title}
                </Heading>
                <Text variation="secondary" fontSize="0.85rem" marginTop="0.4rem" className="block">
                  {test.description}
                </Text>

                <div className="mt-4 flex flex-wrap gap-2">
                  {test.sections.map((s) => {
                    const Icon = SKILL_ICON[s.skill as keyof typeof SKILL_ICON] ?? Award;
                    const qCount = s.groups.reduce((sum, g) => sum + g._count.questions, 0);
                    return (
                      <span
                        key={s.skill}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink"
                      >
                        <Icon className="h-3.5 w-3.5 text-[#0E7490]" />
                        {skillLabel[s.skill] ?? s.skill.charAt(0) + s.skill.slice(1).toLowerCase()} ({qCount})
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
                <span className="text-xs text-vibe-dim">{test._count.attempts} {t.ielts.totalAttemptsUnit}</span>
                <div className="flex flex-wrap items-center gap-2.5">
                  {isStaff && test.status === "PUBLISHED" && ieltsClassrooms.length > 0 && (
                    <IeltsAssignButton
                      testId={test.id}
                      testTitle={test.title}
                      classrooms={ieltsClassrooms}
                    />
                  )}
                  {user.role === "ADMIN" || test.authorId === user.id ? (
                    <>
                      <a
                        href={`/api/ielts/tests/${test.id}/export`}
                        className="text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
                      >
                        {t.ielts.exportTestBtn}
                      </a>
                      <Link
                        href={`/ielts/${test.id}/edit`}
                        className="text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
                      >
                        {t.common.edit}
                      </Link>
                      <IeltsDeleteTestButton testId={test.id} testTitle={test.title} />
                    </>
                  ) : null}
                  <Link
                    href={`/ielts/${test.id}`}
                    className="vibe-btn-primary vibe-btn-sm"
                  >
                    {t.ielts.openTestLobby} <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      )}

      {myAttempts.length > 0 && (
        <div>
          <Heading level={4} className="mb-3 font-bold">
            {t.ielts.attemptHistory}
          </Heading>
          <div className="space-y-2.5">
            {myAttempts.map((a) => (
              <Link
                key={a.id}
                href={a.status === "IN_PROGRESS" ? `/ielts/run/${a.id}` : `/ielts/attempts/${a.id}/report`}
                className="block"
              >
                <Card variation="outlined" padding="1rem" className="transition hover:border-[#0E7490]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold">{a.test.title}</div>
                      <div className="text-xs text-vibe-sub">
                        {a.mode === "EXAM" ? t.ielts.examModeShort : t.ielts.practiceModeShort} · {formatDateShort(a.startedAt, locale)}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <BandBadge band={a.listeningBand} label="L" />
                      <BandBadge band={a.readingBand} label="R" />
                      <BandBadge band={a.writingBand} label="W" />
                      <BandBadge band={a.speakingBand} label="S" />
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
