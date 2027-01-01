import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import {
  assertTeacherCanTargetStudent,
  buildVisibleVocabDecksWhere,
  getStudentCategoryContext,
} from "@/lib/auth/student-category";
import { getSiteSettings } from "@/lib/settings/site-settings";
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
    const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;

    const decks = await prisma.vocabDeck.findMany({
      where: buildVisibleVocabDecksWhere(user, studentCtx),
      orderBy: { updatedAt: "desc" },
      include: {
        author: { select: { name: true } },
        classroom: { select: { id: true, title: true } },
        cards: {
          select: {
            id: true,
            progress: {
              where: { userId: user.id },
              select: { state: true, dueAt: true, isMastered: true, reps: true },
            },
          },
        },
        bestScores: {
          where: { userId: user.id },
          select: { mode: true, bestMs: true, bestAccuracy: true },
        },
      },
    });

    const nowDate = new Date();
    const now = nowDate.getTime();
    const startOfToday = new Date(
      Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth(), nowDate.getUTCDate()),
    );
    const [settings, todayNewLogs] = await Promise.all([
      getSiteSettings(),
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
    const newReviewedTodayByDeck = new Map<string, number>();
    for (const l of todayNewLogs) {
      newReviewedTodayByDeck.set(l.deckId, (newReviewedTodayByDeck.get(l.deckId) ?? 0) + 1);
    }
    let remainingGlobalNewQuota = Math.max(0, settings.defaultNewCardsPerDay - todayNewLogs.length);

    return NextResponse.json({
      decks: decks.map((d) => {
        let dueReviews = 0;
        let newCount = 0;
        let masteredCount = 0;
        for (const c of d.cards) {
          const p = c.progress[0];
          if (!p || p.reps === 0) {
            newCount++;
          } else {
            if (p.isMastered) masteredCount++;
            if (p.dueAt.getTime() <= now) dueReviews++;
          }
        }
        const deckNewRemaining = Math.max(
          0,
          d.newCardsPerDay - (newReviewedTodayByDeck.get(d.id) ?? 0),
        );
        const allottedNew = Math.min(newCount, deckNewRemaining, remainingGlobalNewQuota);
        remainingGlobalNewQuota = Math.max(0, remainingGlobalNewQuota - allottedNew);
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
          totalCards: d.cards.length,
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
    const body = await request.json();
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
