import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";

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
