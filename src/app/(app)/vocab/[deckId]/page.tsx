import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getStartOfDayInTimeZone } from "@/lib/time/timezone";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import {
  localizeAutoCardDefinition,
  localizeAutoDeckTitle,
  localizeAutoVocabDeck,
} from "@/lib/i18n/auto-content";
import { getTeacherStudents, userCanViewVocabDeck } from "@/lib/auth/student-category";
import { getVocabLogLookbackDate } from "@/lib/vocab/streak";
import { isVocabProgressMastered } from "@/lib/vocab/fsrs7";
import type { DeckVisibility } from "@/lib/vocab/deck-access";
import {
  computeDeckStudentProgress,
  type DeckStudentProgressRow,
  type MissedWordRow,
} from "@/lib/vocab/teacher-progress";
import { backfillMissingIpaInDb } from "@/lib/vocab/auto-ipa";
import { BookOpen } from "lucide-react";
import { DeckDetailClient } from "@/components/vocab/DeckDetailClient";
import { EmptyState } from "@/components/ui";
import Link from "next/link";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ deckId: string }>;
}): Promise<Metadata> {
  const [user, settings, { locale }, { deckId }] = await Promise.all([
    getCurrentUser(),
    getSiteSettings(),
    getServerMessages(),
    params,
  ]);
  const fallback = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
  if (!user || (!settings.enableVocabSection && user.role !== "ADMIN")) {
    return { title: fallback };
  }
  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    select: {
      title: true,
      authorId: true,
      visibility: true,
      classroomId: true,
      targetStudentId: true,
      author: {
        select: {
          role: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroom: { select: { teacherId: true } } },
          },
        },
      },
    },
  });
  if (!deck || !(await userCanViewVocabDeck(user, deck))) {
    return { title: fallback };
  }
  return { title: localizeAutoDeckTitle(deck.title, locale) };
}

export default async function VocabDeckPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const [user, { deckId }, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
    params,
    getSiteSettings(),
    getServerMessages(),
  ]);

  if (!settings.enableVocabSection && user.role !== "ADMIN") {
    const vocabLabel = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
    return (
      <div className="mx-auto max-w-xl">
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={t.vocab.sectionDisabledTitle.replace("{section}", vocabLabel)}
          description={t.vocab.sectionDisabledBody}
          action={
            <Link href="/dashboard" className="vibe-btn-secondary">
              {t.vocab.returnToDashboard}
            </Link>
          }
        />
      </div>
    );
  }

  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          email: true,
          avatarColor: true,
          avatarFileId: true,
          role: true,
          isActive: true,
          assignedTeacherId: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            select: { classroom: { select: { teacherId: true } } },
          },
        },
      },
      classroom: { select: { id: true, title: true, teacherId: true } },
      targetStudent: { select: { id: true, name: true } },
      cards: {
        orderBy: { orderIndex: "asc" },
        include: { progress: { where: { userId: user.id }, take: 1 } },
      },
      bestScores: { where: { userId: user.id } },
    },
  });
  if (!deck) notFound();

  const canEdit = user.role === "ADMIN" || deck.authorId === user.id;
  if (!(await userCanViewVocabDeck(user, deck))) {
    notFound();
  }

  const isDeckClassroomTeacher =
    user.role === "TEACHER" &&
    deck.visibility === "CLASSROOM" &&
    deck.classroom?.teacherId === user.id;
  const isStudentDeckTeacher =
    user.role === "TEACHER" &&
    deck.author.role === "STUDENT" &&
    (deck.author.assignedTeacherId === user.id ||
      deck.author.memberships.some((m) => m.classroom.teacherId === user.id));
  const isSharedStaffDeckTeacher =
    user.role === "TEACHER" &&
    deck.author.role !== "STUDENT" &&
    ["PUBLIC_TEMPLATE", "ALL", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"].includes(
      deck.visibility,
    );
  const canViewProgress =
    (canEdit || isDeckClassroomTeacher || isStudentDeckTeacher || isSharedStaffDeckTeacher) &&
    user.role !== "STUDENT";

  const STUDENT_SELECT = {
    id: true,
    name: true,
    email: true,
    avatarColor: true,
    avatarFileId: true,
    role: true,
  } as const;
  type ScopedStudent = {
    id: string;
    name: string;
    email: string;
    avatarColor: string;
    avatarFileId: string | null;
    role: string;
  };
  const teacherStudentScope =
    user.role === "ADMIN"
      ? []
      : [
          {
            OR: [
              { assignedTeacherId: user.id },
              { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
            ],
          },
        ];

  const resolveScopedStudents = async (): Promise<{
    students: ScopedStudent[] | null;
    filterToActiveLearners: boolean;
  }> => {
    if (!canViewProgress) return { students: [], filterToActiveLearners: false };
    if (deck.classroomId) {
      const members = await prisma.classroomMember.findMany({
        where: { classroomId: deck.classroomId },
        select: { student: { select: STUDENT_SELECT } },
      });
      return {
        students: members.map((m) => m.student).filter((s) => s.role === "STUDENT"),
        filterToActiveLearners: false,
      };
    }
    if (deck.author.role === "STUDENT") {
      return {
        students: deck.author.isActive
          ? [
              {
                id: deck.author.id,
                name: deck.author.name,
                email: deck.author.email,
                avatarColor: deck.author.avatarColor,
                avatarFileId: deck.author.avatarFileId,
                role: deck.author.role,
              },
            ]
          : [],
        filterToActiveLearners: false,
      };
    }
    if (deck.visibility === "DIRECT_STUDENT" && deck.targetStudentId) {
      const rows = await prisma.user.findMany({
        where: {
          AND: [{ id: deck.targetStudentId, role: "STUDENT", isActive: true }, ...teacherStudentScope],
        },
        select: STUDENT_SELECT,
      });
      return { students: rows, filterToActiveLearners: false };
    }
    if (deck.visibility === "IELTS_STUDENTS") {
      const rows = await prisma.user.findMany({
        where: {
          AND: [
            { role: "STUDENT", isActive: true },
            ...teacherStudentScope,
            {
              OR: [
                { ieltsAccessEnabled: true },
                { memberships: { some: { classroom: { isIeltsClass: true, isArchived: false } } } },
              ],
            },
          ],
        },
        select: STUDENT_SELECT,
      });
      return { students: rows, filterToActiveLearners: false };
    }
    if (deck.visibility === "COMMUNICATION_STUDENTS" || deck.visibility === "GENERAL_STUDENTS") {
      const rows = await prisma.user.findMany({
        where: {
          AND: [
            { role: "STUDENT", isActive: true, ieltsAccessEnabled: false },
            ...teacherStudentScope,
            {
              NOT: {
                memberships: {
                  some: { classroom: { isIeltsClass: true, isArchived: false } },
                },
              },
            },
          ],
        },
        select: STUDENT_SELECT,
      });
      return { students: rows, filterToActiveLearners: false };
    }
    if (user.role === "ADMIN") {
      return { students: null, filterToActiveLearners: true };
    }
    const rows = await prisma.user.findMany({
      where: {
        AND: [{ role: "STUDENT" }, ...teacherStudentScope],
      },
      select: STUDENT_SELECT,
    });
    return { students: rows, filterToActiveLearners: true };
  };

  const [classrooms, directStudents, userMissedLogs, editableDecks, scopedStudentResult] =
    await Promise.all([
      canEdit && user.role !== "STUDENT"
        ? prisma.classroom.findMany({
            where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
            orderBy: { title: "asc" },
            select: { id: true, title: true, isIeltsClass: true },
          })
        : Promise.resolve([]),
      canEdit && user.role !== "STUDENT" ? getTeacherStudents(user) : Promise.resolve([]),
      prisma.vocabReviewLog.findMany({
        where: { userId: user.id, deckId: deck.id, rating: 1 },
        distinct: ["cardId"],
        select: { cardId: true },
      }),
      prisma.vocabDeck.findMany({
        where: {
          id: { not: deck.id },
          ...(user.role === "ADMIN" ? {} : { authorId: user.id }),
        },
        select: { id: true, title: true },
        orderBy: { updatedAt: "desc" },
        take: 50,
      }),
      resolveScopedStudents(),
    ]);

  let studentProgress: DeckStudentProgressRow[] | undefined;
  let mostMissedWords: MissedWordRow[] | undefined;

  if (canViewProgress) {
    const candidateStudents = scopedStudentResult.students;
    const studentIdFilter =
      candidateStudents !== null ? candidateStudents.map((s) => s.id) : null;
    const shouldQueryActivity = studentIdFilter === null || studentIdFilter.length > 0;
    const userScopeWhere =
      studentIdFilter !== null ? { userId: { in: studentIdFilter } } : {};

    const [scopedProgress, scopedLogs, scopedBestScores] = shouldQueryActivity
      ? await Promise.all([
          prisma.vocabProgress.findMany({
            where: { ...userScopeWhere, card: { deckId: deck.id } },
            select: {
              userId: true,
              cardId: true,
              reps: true,
              dueAt: true,
              lastReviewAt: true,
              isMastered: true,
            },
          }),
          prisma.vocabReviewLog.findMany({
            where: {
              ...userScopeWhere,
              deckId: deck.id,
              reviewedAt: { gte: getVocabLogLookbackDate() },
            },
            select: {
              userId: true,
              cardId: true,
              rating: true,
              reviewedAt: true,
              previousProgressJson: true,
            },
          }),
          prisma.vocabBestScore.findMany({
            where: { ...userScopeWhere, deckId: deck.id },
            select: { userId: true, mode: true, bestMs: true, bestAccuracy: true, updatedAt: true },
          }),
        ])
      : [[], [], []];

    let students: ScopedStudent[];
    if (candidateStudents === null) {
      const learnerIds = [
        ...new Set([
          ...scopedProgress.map((p) => p.userId),
          ...scopedLogs.map((l) => l.userId),
          ...scopedBestScores.map((b) => b.userId),
        ]),
      ];
      students =
        learnerIds.length > 0
          ? await prisma.user.findMany({
              where: { id: { in: learnerIds }, role: "STUDENT" },
              select: STUDENT_SELECT,
            })
          : [];
    } else if (scopedStudentResult.filterToActiveLearners) {
      const activeLearnerIds = new Set([
        ...scopedProgress.map((p) => p.userId),
        ...scopedLogs.map((l) => l.userId),
        ...scopedBestScores.map((b) => b.userId),
      ]);
      students = candidateStudents.filter((s) => activeLearnerIds.has(s.id));
    } else {
      students = candidateStudents;
    }

    const now = new Date();
    const computed = computeDeckStudentProgress({
      totalCards: deck.cards.length,
      students,
      progressRows: scopedProgress,
      reviewLogs: scopedLogs,
      bestScores: scopedBestScores,
      cards: deck.cards.map((c) => ({
        id: c.id,
        term: c.term,
        partOfSpeech: c.partOfSpeech,
      })),
      newCardsPerDay: deck.newCardsPerDay,
      startOfToday: getStartOfDayInTimeZone(now, settings.timezone),
      now,
    });
    studentProgress = computed.rows;
    mostMissedWords = computed.mostMissedWords;
  }

  const matchBest = deck.bestScores.find((b) => b.mode === "MATCH")?.bestMs ?? null;
  const dictBest = deck.bestScores.find((b) => b.mode === "DICTATION")?.bestAccuracy ?? null;

  const missedSet = new Set(userMissedLogs.map((l) => l.cardId));
  const hardCount = deck.cards.filter(
    (c) => (c.progress[0]?.lapses ?? 0) >= 1 || missedSet.has(c.id),
  ).length;

  // Trigger IPA backfill asynchronously so deck page never blocks on Kokoro cold start
  void backfillMissingIpaInDb(deck.cards).catch(() => {});

  const localizedDeck = localizeAutoVocabDeck(
    {
      title: deck.title,
      description: deck.description,
      levelLabel: deck.levelLabel,
      topicTag: deck.topicTag,
    },
    locale,
  );

  return (
    <DeckDetailClient
      role={user.role}
      classrooms={classrooms}
      directStudents={directStudents}
      editableDecks={editableDecks.map((d) => ({
        id: d.id,
        title: localizeAutoDeckTitle(d.title, locale),
      }))}
      deck={{
        id: deck.id,
        title: localizedDeck.title,
        description: localizedDeck.description,
        levelLabel: localizedDeck.levelLabel,
        topicTag: localizedDeck.topicTag,
        visibility: deck.visibility as DeckVisibility,
        classroomId: deck.classroomId,
        classroomTitle: deck.classroom?.title ?? null,
        targetStudentId: deck.targetStudentId,
        targetStudentName: deck.targetStudent?.name ?? null,
        newCardsPerDay: deck.newCardsPerDay,
      }}
      canEdit={canEdit}
      defaultVoice={settings.defaultVoiceAccent}
      bestMatchMs={matchBest}
      bestDictationAcc={dictBest}
      hardCount={hardCount}
      studentProgress={studentProgress}
      mostMissedWords={mostMissedWords}
      initialCards={deck.cards.map((c) => ({
        id: c.id,
        term: c.term,
        partOfSpeech: c.partOfSpeech,
        ipa: c.ipa,
        ipaUs: c.ipaUs,
        definition: localizeAutoCardDefinition(c.definition, locale),
        exampleSentence: c.exampleSentence,
        exampleTranslation: c.exampleTranslation,
        collocations: safeJsonParse<string[]>(c.collocationsJson, []),
        synonyms: safeJsonParse<string[]>(c.synonymsJson, []),
        state: c.progress[0]?.state ?? 0,
        stability: c.progress[0]?.stability ?? 0,
        difficulty: c.progress[0]?.difficulty ?? 0,
        isMastered: c.progress[0] ? isVocabProgressMastered(c.progress[0]) : false,
        reps: c.progress[0]?.reps ?? 0,
      }))}
    />
  );
}
