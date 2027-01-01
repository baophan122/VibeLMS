import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import {
  localizeAutoCardDefinition,
  localizeAutoDeckTitle,
  localizeAutoVocabDeck,
} from "@/lib/i18n/auto-content";
import { getTeacherStudents, userCanViewVocabDeck } from "@/lib/auth/student-category";
import { getVocabLogLookbackDate } from "@/lib/vocab/streak";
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

  const [classrooms, directStudents] =
    canEdit && user.role !== "STUDENT"
      ? await Promise.all([
          prisma.classroom.findMany({
            where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
            orderBy: { title: "asc" },
            select: { id: true, title: true, isIeltsClass: true },
          }),
          getTeacherStudents(user),
        ])
      : [[], []];

  const isDeckClassroomTeacher =
    user.role === "TEACHER" &&
    deck.visibility === "CLASSROOM" &&
    deck.classroom?.teacherId === user.id;
  const isStudentDeckTeacher =
    user.role === "TEACHER" &&
    deck.author.role === "STUDENT" &&
    (deck.author.assignedTeacherId === user.id ||
      deck.author.memberships.some((m) => m.classroom.teacherId === user.id));
  const canViewProgress =
    (canEdit || isDeckClassroomTeacher || isStudentDeckTeacher) && user.role !== "STUDENT";
  let studentProgress: DeckStudentProgressRow[] | undefined;
  let mostMissedWords: MissedWordRow[] | undefined;

  if (canViewProgress) {
    const [allProgress, allLogs, allBestScores, classroomMembers] = await Promise.all([
      prisma.vocabProgress.findMany({
        where: { card: { deckId: deck.id } },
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
        where: { deckId: deck.id, reviewedAt: { gte: getVocabLogLookbackDate() } },
        select: { userId: true, cardId: true, rating: true, reviewedAt: true },
      }),
      prisma.vocabBestScore.findMany({
        where: { deckId: deck.id },
        select: { userId: true, mode: true, bestMs: true, bestAccuracy: true },
      }),
      deck.classroomId
        ? prisma.classroomMember.findMany({
            where: { classroomId: deck.classroomId },
            select: {
              student: {
                select: { id: true, name: true, email: true, avatarColor: true, avatarFileId: true, role: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    let students = classroomMembers
      .map((m) => m.student)
      .filter((s) => s.role === "STUDENT");

    let scopedProgress = allProgress;
    let scopedLogs = allLogs;
    let scopedBestScores = allBestScores;

    if (!deck.classroomId) {
      if (deck.author.role === "STUDENT") {
        students = deck.author.isActive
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
          : [];
      } else if (deck.visibility === "DIRECT_STUDENT" && deck.targetStudentId) {
        students = await prisma.user.findMany({
          where: { id: deck.targetStudentId, role: "STUDENT", isActive: true },
          select: { id: true, name: true, email: true, avatarColor: true, avatarFileId: true, role: true },
        });
      } else if (deck.visibility === "IELTS_STUDENTS") {
        students = await prisma.user.findMany({
          where: {
            AND: [
              { role: "STUDENT", isActive: true },
              ...(user.role === "ADMIN"
                ? []
                : [
                    {
                      OR: [
                        { assignedTeacherId: user.id },
                        { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
                      ],
                    },
                  ]),
              {
                OR: [
                  { ieltsAccessEnabled: true },
                  { memberships: { some: { classroom: { isIeltsClass: true, isArchived: false } } } },
                ],
              },
            ],
          },
          select: { id: true, name: true, email: true, avatarColor: true, avatarFileId: true, role: true },
        });
      } else if (
        deck.visibility === "COMMUNICATION_STUDENTS" ||
        deck.visibility === "GENERAL_STUDENTS"
      ) {
        students = await prisma.user.findMany({
          where: {
            AND: [
              { role: "STUDENT", isActive: true, ieltsAccessEnabled: false },
              ...(user.role === "ADMIN"
                ? []
                : [
                    {
                      OR: [
                        { assignedTeacherId: user.id },
                        { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
                      ],
                    },
                  ]),
              {
                NOT: {
                  memberships: {
                    some: { classroom: { isIeltsClass: true, isArchived: false } },
                  },
                },
              },
            ],
          },
          select: { id: true, name: true, email: true, avatarColor: true, avatarFileId: true, role: true },
        });
      } else {
        const learnerIds = [
          ...new Set([
            ...allProgress.map((p) => p.userId),
            ...allLogs.map((l) => l.userId),
            ...allBestScores.map((b) => b.userId),
          ]),
        ];
        if (learnerIds.length > 0) {
          students = await prisma.user.findMany({
            where: {
              id: { in: learnerIds },
              role: "STUDENT",
              ...(user.role === "ADMIN"
                ? {}
                : {
                    OR: [
                      { assignedTeacherId: user.id },
                      { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
                    ],
                  }),
            },
            select: { id: true, name: true, email: true, avatarColor: true, avatarFileId: true, role: true },
          });
        }
      }
      if (user.role !== "ADMIN") {
        const allowedStudentIds = new Set(students.map((s) => s.id));
        scopedProgress = allProgress.filter((p) => allowedStudentIds.has(p.userId));
        scopedLogs = allLogs.filter((l) => allowedStudentIds.has(l.userId));
        scopedBestScores = allBestScores.filter((b) => allowedStudentIds.has(b.userId));
      }
    }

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
    });
    studentProgress = computed.rows;
    mostMissedWords = computed.mostMissedWords;
  }

  const matchBest = deck.bestScores.find((b) => b.mode === "MATCH")?.bestMs ?? null;
  const dictBest = deck.bestScores.find((b) => b.mode === "DICTATION")?.bestAccuracy ?? null;

  const userMissedLogs = await prisma.vocabReviewLog.findMany({
    where: { userId: user.id, deckId: deck.id, rating: 1 },
    distinct: ["cardId"],
    select: { cardId: true },
  });
  const missedSet = new Set(userMissedLogs.map((l) => l.cardId));
  const hardCount = deck.cards.filter(
    (c) => (c.progress[0]?.lapses ?? 0) >= 1 || missedSet.has(c.id),
  ).length;

  const editableDecks = await prisma.vocabDeck.findMany({
    where: {
      id: { not: deck.id },
      ...(user.role === "ADMIN" ? {} : { authorId: user.id }),
    },
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });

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
        isMastered: c.progress[0]?.isMastered ?? false,
        reps: c.progress[0]?.reps ?? 0,
      }))}
    />
  );
}
