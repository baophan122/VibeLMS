import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import {
  buildVisibleVocabDecksWhere,
  getStudentCategoryContext,
  getTeacherStudents,
} from "@/lib/auth/student-category";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getStartOfDayInTimeZone } from "@/lib/time/timezone";
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { localizeAutoVocabDeck } from "@/lib/i18n/auto-content";
import { computeStudyStreaks, getVocabLogLookbackDate } from "@/lib/vocab/streak";
import { isVocabProgressMastered } from "@/lib/vocab/fsrs7";
import { EmptyState } from "@/components/ui";
import { VocabHubClient } from "@/components/vocab/VocabHubClient";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
  return { title: resolveNavLabel(settings.navVocabLabel, "vocab", locale) };
}

export default async function VocabPage() {
  const [user, settings, { t, locale }] = await Promise.all([
    requireUserPage(),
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

  const nowDate = new Date();
  const now = nowDate.getTime();
  const startOfToday = getStartOfDayInTimeZone(nowDate, settings.timezone);
  const lookbackDate = getVocabLogLookbackDate();
  const [studentCtx, classrooms, directStudents, reviewLogs, totalReviewCount, meGoal, todayNewLogs] =
    await Promise.all([
      user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
      user.role === "STUDENT"
        ? Promise.resolve([])
        : prisma.classroom.findMany({
            where: user.role === "ADMIN" ? { isArchived: false } : { teacherId: user.id, isArchived: false },
            orderBy: { title: "asc" },
            select: { id: true, title: true, isIeltsClass: true },
          }),
      getTeacherStudents(user),
      prisma.vocabReviewLog.findMany({
        where: { userId: user.id, reviewedAt: { gte: lookbackDate } },
        orderBy: { reviewedAt: "asc" },
        select: { reviewedAt: true },
      }),
      prisma.vocabReviewLog.count({ where: { userId: user.id } }),
      user.role === "STUDENT"
        ? prisma.user.findUnique({
            where: { id: user.id },
            select: { weeklyReviewGoal: true, weeklyDaysGoal: true },
          })
        : Promise.resolve(null),
      prisma.vocabReviewLog.findMany({
        where: {
          userId: user.id,
          reviewedAt: { gte: startOfToday },
          previousProgressJson: "null",
        },
        distinct: ["cardId"],
        select: { deckId: true, cardId: true },
      }),
    ]);

  const cutoff7d = now - 7 * 24 * 3600 * 1000;
  const recentReviews7d = reviewLogs.filter((l) => l.reviewedAt.getTime() >= cutoff7d).length;
  const streakStats = computeStudyStreaks(
    reviewLogs.map((l) => l.reviewedAt),
    nowDate,
    84,
    totalReviewCount,
    settings.timezone,
  );

  const decks = await prisma.vocabDeck.findMany({
    where: buildVisibleVocabDecksWhere(user, studentCtx),
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      authorId: true,
      title: true,
      description: true,
      levelLabel: true,
      topicTag: true,
      visibility: true,
      newCardsPerDay: true,
      author: { select: { name: true } },
      classroom: { select: { title: true, isIeltsClass: true, teacherId: true } },
      targetStudent: { select: { id: true, name: true } },
      _count: { select: { cards: true } },
    },
  });

  const deckIds = decks.map((d) => d.id);
  const progressRows =
    deckIds.length > 0
      ? await prisma.vocabProgress.findMany({
          where: {
            userId: user.id,
            reps: { gt: 0 },
            card: { deckId: { in: deckIds } },
          },
          select: {
            reps: true,
            dueAt: true,
            isMastered: true,
            card: { select: { deckId: true } },
          },
        })
      : [];

  const statsByDeck = new Map<string, { studied: number; dueReviews: number; mastered: number }>();
  for (const p of progressRows) {
    const deckId = p.card.deckId;
    let entry = statsByDeck.get(deckId);
    if (!entry) {
      entry = { studied: 0, dueReviews: 0, mastered: 0 };
      statsByDeck.set(deckId, entry);
    }
    entry.studied++;
    if (isVocabProgressMastered(p)) entry.mastered++;
    if (p.dueAt.getTime() <= now) entry.dueReviews++;
  }

  const newReviewedTodayByDeck = new Map<string, number>();
  for (const l of todayNewLogs) {
    newReviewedTodayByDeck.set(l.deckId, (newReviewedTodayByDeck.get(l.deckId) ?? 0) + 1);
  }

  const vocabTitle = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
  return (
    <VocabHubClient
      role={user.role}
      pageTitle={vocabTitle}
      defaultNewCardsPerDay={settings.defaultNewCardsPerDay}
      classrooms={classrooms}
      directStudents={directStudents}
      weeklyGoal={
        meGoal
          ? {
              reviewGoal: meGoal.weeklyReviewGoal,
              daysGoal: meGoal.weeklyDaysGoal,
              reviews7d: streakStats.learningRates?.d7.reviews ?? recentReviews7d,
              activeDays7d: streakStats.learningRates?.d7.activeDays ?? 0,
            }
          : undefined
      }
      recentReviews7d={recentReviews7d}
      streakStats={streakStats}
      decks={decks.map((d) => {
        const deckStats = statsByDeck.get(d.id);
        const studiedCount = deckStats?.studied ?? 0;
        const dueReviews = deckStats?.dueReviews ?? 0;
        const masteredCount = deckStats?.mastered ?? 0;
        const unseenCards = Math.max(0, d._count.cards - studiedCount);
        const deckNewRemaining = Math.max(
          0,
          d.newCardsPerDay - (newReviewedTodayByDeck.get(d.id) ?? 0),
        );
        const allottedNew = Math.min(unseenCards, deckNewRemaining);
        const dueCount = dueReviews + allottedNew;
        const localizedDeck = localizeAutoVocabDeck(
          {
            title: d.title,
            description: d.description,
            levelLabel: d.levelLabel,
            topicTag: d.topicTag,
          },
          locale,
        );
        return {
          id: d.id,
          title: localizedDeck.title,
          description: localizedDeck.description,
          levelLabel: localizedDeck.levelLabel,
          topicTag: localizedDeck.topicTag,
          visibility: d.visibility,
          classroomTitle: d.classroom?.title ?? null,
          classroomIsIelts: d.classroom?.isIeltsClass ?? false,
          targetStudentName: d.targetStudent?.name ?? null,
          authorName: d.author.name,
          totalCards: d._count.cards,
          dueCount,
          masteredCount,
          canDelete: user.role === "ADMIN" || d.authorId === user.id,
        };
      })}
    />
  );
}
