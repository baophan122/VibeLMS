import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { canViewVocabDeck } from "@/lib/vocab/deck-access";

const ScoreSchema = z.object({
  mode: z.enum(["MATCH", "DICTATION"]),
  bestMs: z.number().int().positive().max(600_000).optional(),
  bestAccuracy: z.number().min(0).max(100).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { deckId } = await context.params;
    const body = await request.json();
    const parsed = ScoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid score payload" }, { status: 400 });
    }

    const deck = await prisma.vocabDeck.findUnique({
      where: { id: deckId },
      select: { authorId: true, visibility: true, classroomId: true },
    });
    if (!deck) throw new AuthError(404, "Vocabulary deck not found");
    const isClassroomMember =
      user.role !== "ADMIN" &&
      deck.authorId !== user.id &&
      deck.visibility === "CLASSROOM" &&
      deck.classroomId
        ? Boolean(
            await prisma.classroomMember.findUnique({
              where: {
                classroomId_studentId: { classroomId: deck.classroomId, studentId: user.id },
              },
              select: { id: true },
            }),
          )
        : false;
    if (
      !canViewVocabDeck({
        role: user.role,
        userId: user.id,
        deckAuthorId: deck.authorId,
        visibility: deck.visibility,
        isClassroomMember,
      })
    ) {
      throw new AuthError(403, "Forbidden");
    }

    const existing = await prisma.vocabBestScore.findUnique({
      where: { userId_deckId_mode: { userId: user.id, deckId, mode: parsed.data.mode } },
    });

    const nextBestMs =
      parsed.data.bestMs != null
        ? existing?.bestMs != null
          ? Math.min(existing.bestMs, parsed.data.bestMs)
          : parsed.data.bestMs
        : existing?.bestMs ?? null;

    const nextBestAcc =
      parsed.data.bestAccuracy != null
        ? existing?.bestAccuracy != null
          ? Math.max(existing.bestAccuracy, parsed.data.bestAccuracy)
          : parsed.data.bestAccuracy
        : existing?.bestAccuracy ?? null;

    const saved = await prisma.vocabBestScore.upsert({
      where: { userId_deckId_mode: { userId: user.id, deckId, mode: parsed.data.mode } },
      update: { bestMs: nextBestMs, bestAccuracy: nextBestAcc },
      create: {
        userId: user.id,
        deckId,
        mode: parsed.data.mode,
        bestMs: nextBestMs,
        bestAccuracy: nextBestAcc,
      },
    });
    return NextResponse.json({ bestScore: saved });
  } catch (error) {
    return handleApiError(error);
  }
}
