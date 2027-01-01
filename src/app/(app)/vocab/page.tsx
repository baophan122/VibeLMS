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
import { getServerMessages } from "@/lib/i18n/server";
import { resolveNavLabel } from "@/lib/i18n/messages";
import { localizeAutoVocabDeck } from "@/lib/i18n/auto-content";
import { computeStudyStreaks, getVocabLogLookbackDate } from "@/lib/vocab/streak";
import { EmptyState } from "@/components/ui";
import { VocabHubClient } from "@/components/vocab/VocabHubClient";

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

  const lookbackDate = getVocabLogLookbackDate();
  const [studentCtx, classrooms, directStudents, reviewLogs, totalReviewCount, meGoal] = await Promise.all([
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
  ]);

  const cutoff7d = Date.now() - 7 * 24 * 3600 * 1000;
  const recentReviews7d = reviewLogs.filter((l) => l.reviewedAt.getTime() >= cutoff7d).length;
  const streakStats = computeStudyStreaks(
    reviewLogs.map((l) => l.reviewedAt),
    new Date(),
    84,
    totalReviewCount,
  );

  const decks = await prisma.vocabDeck.findMany({
    where: buildVisibleVocabDecksWhere(user, studentCtx),
    orderBy: { updatedAt: "desc" },
    include: {
      author: { select: { name: true } },
      classroom: { select: { title: true, isIeltsClass: true, teacherId: true } },
      targetStudent: { select: { id: true, name: true } },
      cards: {
        select: {
          id: true,
          progress: {
            where: { userId: user.id },
            select: { dueAt: true, isMastered: true, reps: true },
          },
        },
      },
    },
  });

  const nowDate = new Date();
  const now = nowDate.getTime();
  const startOfToday = new Date(
    Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()),
  );
  const todayNewLogs = await prisma.vocabReviewLog.findMany({
    where: {
      userId: user.id,
      reviewedAt: { gte: startOfToday },
      previousProgressJson: "null",
    },
    distinct: ["cardId"],
    select: { deckId: true, cardId: true },
  });
  const newReviewedTodayByDeck = new Map<string, number>();
  for (const l of todayNewLogs) {
    newReviewedTodayByDeck.set(l.deckId, (newReviewedTodayByDeck.get(l.deckId) ?? 0) + 1);
  }

  const vocabTitle = resolveNavLabel(settings.navVocabLabel, "vocab", locale);
  return (
    <VocabHubClient
      role={user.role}
      pageTitle={vocabTitle}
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
        let dueReviews = 0;
        let unseenCards = 0;
        let masteredCount = 0;
        for (const c of d.cards) {
          const p = c.progress[0];
          if (!p || p.reps === 0) unseenCards++;
          else {
            if (p.isMastered) masteredCount++;
            if (p.dueAt.getTime() <= now) dueReviews++;
          }
        }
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
          totalCards: d.cards.length,
          dueCount,
          masteredCount,
          canDelete:
            user.role === "ADMIN" ||
            d.authorId === user.id ||
            (user.role === "TEACHER" &&
              d.visibility === "CLASSROOM" &&
              d.classroom?.teacherId === user.id),
        };
      })}
    />
  );
}
