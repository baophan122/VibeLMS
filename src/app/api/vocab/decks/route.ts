import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  requireUserApi,
  requireClassroomAccess,
  readJsonBody,
  handleApiError,
  AuthError,
} from "@/lib/auth/guards";
import {
  assertTeacherCanTargetStudent,
  buildVisibleVocabDecksWhere,
  getStudentCategoryContext,
} from "@/lib/auth/student-category";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getStartOfDayInTimeZone } from "@/lib/time/timezone";
import { isVocabProgressMastered } from "@/lib/vocab/fsrs7";
import { resolveDeckVisibility } from "@/lib/vocab/deck-access";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const CreateDeckSchema = z.object({
  title: z.string().min(2).max(120).trim(),
  description: z.string().max(600).optional().default(""),
  levelLabel: z.string().max(60).optional().default("General"),
  topicTag: z.string().max(40).optional().default("Vocabulary"),
  classroomId: z.string().nullable().optional(),
  targetStudentId: z.string().nullable().optional(),
  visibility: z
    .enum([
      "PRIVATE",
      "CLASSROOM",
      "DIRECT_STUDENT",
      "PUBLIC_TEMPLATE",
      "IELTS_STUDENTS",
      "COMMUNICATION_STUDENTS",
    ])
    .optional()
    .default("PRIVATE"),
  newCardsPerDay: z.number().int().min(1).max(200).optional(),
});

export async function GET() {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);

    const nowDate = new Date();
    const now = nowDate.getTime();
    const settings = await getSiteSettings();
    const startOfToday = getStartOfDayInTimeZone(nowDate, settings.timezone);

    const [studentCtx, todayNewLogs] = await Promise.all([
      user.role === "STUDENT" ? getStudentCategoryContext(user.id) : Promise.resolve(null),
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

    const decks = await prisma.vocabDeck.findMany({
      where: buildVisibleVocabDecksWhere(user, studentCtx),
      orderBy: { updatedAt: "desc" },
      take: 300,
      select: {
        id: true,
        title: true,
        description: true,
        levelLabel: true,
        topicTag: true,
        visibility: true,
        newCardsPerDay: true,
        authorId: true,
        author: { select: { name: true } },
        classroom: { select: { id: true, title: true } },
        _count: { select: { cards: true } },
        bestScores: {
          where: { userId: user.id },
          select: { mode: true, bestMs: true, bestAccuracy: true },
        },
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

    return NextResponse.json({
      decks: decks.map((d) => {
        const deckStats = statsByDeck.get(d.id);
        const studiedCount = deckStats?.studied ?? 0;
        const dueReviews = deckStats?.dueReviews ?? 0;
        const masteredCount = deckStats?.mastered ?? 0;
        const newCount = Math.max(0, d._count.cards - studiedCount);
        const deckNewRemaining = Math.max(
          0,
          d.newCardsPerDay - (newReviewedTodayByDeck.get(d.id) ?? 0),
        );
        const allottedNew = Math.min(newCount, deckNewRemaining);
        const dueCount = dueReviews + allottedNew;
        return {
          id: d.id,
          title: d.title,
          description: d.description,
          levelLabel: d.levelLabel,
          topicTag: d.topicTag,
          visibility: d.visibility,
          classroom: d.classroom,
          authorId: d.authorId,
          authorName: d.author.name,
          totalCards: d._count.cards,
          dueCount,
          newCount,
          masteredCount,
          bestScores: d.bestScores,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const body = await readJsonBody(request);
    const parsed = CreateDeckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid deck" },
        { status: 400 },
      );
    }

    const d = parsed.data;
    const settings = await getSiteSettings();
    const resolved = resolveDeckVisibility({
      role: user.role,
      visibility: user.role === "STUDENT" ? "PRIVATE" : d.visibility,
      classroomId: d.classroomId ?? null,
      targetStudentId: d.targetStudentId ?? null,
    });
    if (!resolved.ok) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    }
    if (resolved.visibility === "CLASSROOM" && resolved.classroomId) {
      const cls = await requireClassroomAccess(user, resolved.classroomId, "manage");
      if (cls.isArchived) {
        throw new AuthError(400, "Cannot share a vocabulary deck with an archived classroom.");
      }
    }
    if (resolved.visibility === "DIRECT_STUDENT" && resolved.targetStudentId) {
      await assertTeacherCanTargetStudent(
        user,
        resolved.targetStudentId,
        "You can only assign personal decks to your own students.",
      );
    }

    const deck = await prisma.vocabDeck.create({
      data: {
        authorId: user.id,
        classroomId: resolved.classroomId,
        targetStudentId: resolved.targetStudentId,
        title: d.title,
        description: d.description,
        levelLabel: d.levelLabel,
        topicTag: d.topicTag,
        visibility: resolved.visibility,
        newCardsPerDay: d.newCardsPerDay ?? settings.defaultNewCardsPerDay,
      },
    });
    return NextResponse.json({ deck }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
