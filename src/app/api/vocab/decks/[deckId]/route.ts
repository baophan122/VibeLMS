import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError, AuthError } from "@/lib/auth/guards";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { safeJsonParse } from "@/lib/ielts/sanitizer";
import { resolveDeckVisibility, type DeckVisibility } from "@/lib/vocab/deck-access";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

const PatchDeckSchema = z.object({
  title: z.string().min(2).max(120).trim().optional(),
  description: z.string().max(600).optional(),
  levelLabel: z.string().max(60).optional(),
  topicTag: z.string().max(40).optional(),
  newCardsPerDay: z.number().int().min(1).max(200).optional(),
  visibility: z.enum(["PRIVATE", "CLASSROOM", "GENERAL_STUDENTS", "PUBLIC_TEMPLATE"]).optional(),
  classroomId: z.string().nullable().optional(),
});

async function assertDeckAccess(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  deckId: string,
  write = false,
) {
  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    select: { id: true, authorId: true, visibility: true, classroomId: true },
  });
  if (!deck) throw new AuthError(404, "Vocabulary deck not found");
  if (user.role === "ADMIN" || deck.authorId === user.id) return deck;
  if (write) throw new AuthError(403, "Only the deck owner can edit this deck");
  const canRead = await userCanViewVocabDeck(user, deck);
  if (canRead) return deck;
  throw new AuthError(403, "Forbidden");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    await assertDeckAccess(user, deckId, false);

    const deck = await prisma.vocabDeck.findUnique({
      where: { id: deckId },
      include: {
        author: { select: { name: true } },
        classroom: { select: { id: true, title: true } },
        cards: {
          orderBy: { orderIndex: "asc" },
          include: {
            progress: { where: { userId: user.id }, take: 1 },
          },
        },
        bestScores: { where: { userId: user.id } },
      },
    });
    if (!deck) throw new AuthError(404, "Deck not found");

    return NextResponse.json({
      deck: {
        ...deck,
        cards: deck.cards.map((c) => ({
          ...c,
          collocations: safeJsonParse<string[]>(c.collocationsJson, []),
          synonyms: safeJsonParse<string[]>(c.synonymsJson, []),
          progress: c.progress[0] ?? null,
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    const existing = await assertDeckAccess(user, deckId, true);

    const body = await request.json();
    const parsed = PatchDeckSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid deck update" }, { status: 400 });
    }

    const { visibility, classroomId, ...rest } = parsed.data;
    const updateData: {
      title?: string;
      description?: string;
      levelLabel?: string;
      topicTag?: string;
      newCardsPerDay?: number;
      visibility?: DeckVisibility;
      classroomId?: string | null;
    } = { ...rest };

    if (visibility !== undefined || classroomId !== undefined) {
      const targetVisibility = (visibility ?? existing.visibility) as DeckVisibility;
      const targetClassroomId =
        classroomId !== undefined ? classroomId : existing.classroomId;
      const resolved = resolveDeckVisibility({
        role: user.role,
        visibility: targetVisibility,
        classroomId: targetClassroomId,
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
      updateData.visibility = resolved.visibility;
      updateData.classroomId = resolved.classroomId;
    }

    const deck = await prisma.vocabDeck.update({
      where: { id: deckId },
      data: updateData,
      include: { classroom: { select: { id: true, title: true } } },
    });
    return NextResponse.json({ deck });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;
    await assertDeckAccess(user, deckId, true);
    await prisma.vocabDeck.delete({ where: { id: deckId } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
