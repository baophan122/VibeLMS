import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";

const CreateDeckSchema = z.object({
  title: z.string().min(2).max(120).trim(),
  description: z.string().max(600).optional().default(""),
  levelLabel: z.string().max(60).optional().default("Band 6.5–7.5"),
  topicTag: z.string().max(40).optional().default("Academic"),
  classroomId: z.string().nullable().optional(),
  visibility: z.enum(["PRIVATE", "CLASSROOM", "PUBLIC_TEMPLATE"]).optional().default("PRIVATE"),
  newCardsPerDay: z.number().int().min(1).max(200).optional(),
});

export async function GET() {
  try {
    const user = await requireUserApi();
    const memberships = await prisma.classroomMember.findMany({
      where: { studentId: user.id },
      select: { classroomId: true },
    });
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
        let dueCount = 0;
        let newCount = 0;
        let masteredCount = 0;
        for (const c of d.cards) {
          const p = c.progress[0];
          if (!p || p.reps === 0) {
            newCount++;
            dueCount++;
          } else {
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
    // Students can only create PRIVATE personal decks
    const visibility = user.role === "STUDENT" ? "PRIVATE" : d.visibility;
    const classroomId = user.role === "STUDENT" ? null : d.classroomId ?? null;

    const deck = await prisma.vocabDeck.create({
      data: {
        authorId: user.id,
        classroomId,
        title: d.title,
        description: d.description,
        levelLabel: d.levelLabel,
        topicTag: d.topicTag,
        visibility,
        newCardsPerDay: d.newCardsPerDay ?? settings.defaultNewCardsPerDay,
      },
    });
    return NextResponse.json({ deck }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
