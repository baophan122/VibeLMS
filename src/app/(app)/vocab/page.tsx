import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { computeStudyStreaks } from "@/lib/vocab/streak";
import { Card, Heading } from "@/components/ui/amplify";
import { VocabHubClient } from "@/components/vocab/VocabHubClient";

export default async function VocabPage() {
  const user = await requireUserPage();
  const settings = await getSiteSettings();

  if (!settings.enableVocabSection && user.role !== "ADMIN") {
    return (
      <Card variation="outlined" padding="2rem" className="mx-auto max-w-xl text-center">
        <Heading level={4} className="font-bold">
          {settings.navVocabLabel} is currently disabled
        </Heading>
        <p className="mt-2 text-sm text-vibe-sub">
          Your administrator has temporarily turned off Vocabulary Studio.
        </p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-bold text-[#1D4E89] underline">
          Return to Dashboard →
        </Link>
      </Card>
    );
  }

  const [memberships, classrooms, reviewLogs] = await Promise.all([
    prisma.classroomMember.findMany({
      where: { studentId: user.id },
      select: { classroomId: true },
    }),
    user.role === "STUDENT"
      ? Promise.resolve([])
      : prisma.classroom.findMany({
          where: user.role === "ADMIN" ? {} : { teacherId: user.id },
          orderBy: { title: "asc" },
          select: { id: true, title: true, isIeltsClass: true },
        }),
    prisma.vocabReviewLog.findMany({
      where: { userId: user.id },
      orderBy: { reviewedAt: "asc" },
      select: { reviewedAt: true },
    }),
  ]);

  const cutoff7d = Date.now() - 7 * 24 * 3600 * 1000;
  const recentReviews7d = reviewLogs.filter((l) => l.reviewedAt.getTime() >= cutoff7d).length;
  const streakStats = computeStudyStreaks(reviewLogs.map((l) => l.reviewedAt));

  const classroomIds = memberships.map((m) => m.classroomId);
  const decks = await prisma.vocabDeck.findMany({
    where:
      user.role === "ADMIN"
        ? {}
        : {
            OR: [
              { authorId: user.id },
              { visibility: "PUBLIC_TEMPLATE" },
              ...(classroomIds.length > 0
                ? [{ visibility: "CLASSROOM", classroomId: { in: classroomIds } }]
                : []),
            ],
          },
    orderBy: { updatedAt: "desc" },
    include: {
      author: { select: { name: true } },
      classroom: { select: { title: true, isIeltsClass: true } },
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

  const now = Date.now();
  return (
    <VocabHubClient
      role={user.role}
      classrooms={classrooms}
      recentReviews7d={recentReviews7d}
      streakStats={streakStats}
      decks={decks.map((d) => {
        let dueCount = 0;
        let masteredCount = 0;
        for (const c of d.cards) {
          const p = c.progress[0];
          if (!p || p.reps === 0) dueCount++;
          else {
            if (p.isMastered) masteredCount++;
            if (p.dueAt.getTime() <= now) dueCount++;
          }
        }
        return {
          id: d.id,
          title: d.title,
          description: d.description,
          levelLabel: d.levelLabel,
          topicTag: d.topicTag,
          visibility: d.visibility,
          classroomTitle: d.classroom?.title ?? null,
          classroomIsIelts: d.classroom?.isIeltsClass ?? false,
          authorName: d.author.name,
          totalCards: d.cards.length,
          dueCount,
          masteredCount,
        };
      })}
    />
  );
}
