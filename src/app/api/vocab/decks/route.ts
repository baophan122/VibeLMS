import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { getStudentCategoryContext } from "@/lib/auth/student-category";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { resolveDeckVisibility } from "@/lib/vocab/deck-access";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const CreateDeckSchema = z.object({
  title: z.string().min(2).max(120).trim(),
  description: z.string().max(600).optional().default(""),
  levelLabel: z.string().max(60).optional().default("General"),
  topicTag: z.string().max(40).optional().default("Vocabulary"),
  classroomId: z.string().nullable().optional(),
  visibility: z
    .enum(["PRIVATE", "CLASSROOM", "GENERAL_STUDENTS", "PUBLIC_TEMPLATE"])
    .optional()
    .default("PRIVATE"),
  newCardsPerDay: z.number().int().min(1).max(200).optional(),
});

export async function GET() {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const studentCtx = user.role === "STUDENT" ? await getStudentCategoryContext(user.id) : null;
    const classroomIds = studentCtx?.classroomIds ?? [];

    const decks = await prisma.vocabDeck.findMany({
      where:
        user.role === "ADMIN"
          ? {}
          : {
              OR: [
                { authorId: user.id },
                { visibility: "PUBLIC_TEMPLATE" },
                ...(user.role === "TEACHER"
                  ? [{ visibility: "CLASSROOM", classroom: { teacherId: user.id, isArchived: false } }]
                  : []),
                ...(classroomIds.length > 0
                  ? [{ visibility: "CLASSROOM", classroomId: { in: classroomIds } }]
                  : []),
                ...(studentCtx && !studentCtx.isIeltsStudent && studentCtx.assignedTeacherId
                  ? [{ visibility: "GENERAL_STUDENTS", authorId: studentCtx.assignedTeacherId }]
                  : []),
              ],
            },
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

    const now = Date.now();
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
        const dueCount = dueReviews + Math.min(newCount, d.newCardsPerDay);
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

    const deck = await prisma.vocabDeck.create({
      data: {
        authorId: user.id,
        classroomId: resolved.classroomId,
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
