import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";

function csvCell(val: string | null | undefined): string {
  const raw = (val ?? "").replace(/\r?\n/g, " ");
  const s = /^[=+\-@\t]/.test(raw) ? `'${raw}` : raw;
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { deckId } = await context.params;

    const deck = await prisma.vocabDeck.findUnique({
      where: { id: deckId },
      include: { cards: { orderBy: { orderIndex: "asc" } } },
    });
    if (!deck) throw new AuthError(404, "Deck not found");

    const canRead =
      user.role === "ADMIN" ||
      deck.authorId === user.id ||
      deck.visibility === "PUBLIC_TEMPLATE";
    if (!canRead && deck.visibility === "CLASSROOM" && deck.classroomId) {
      const member = await prisma.classroomMember.findUnique({
        where: { classroomId_studentId: { classroomId: deck.classroomId, studentId: user.id } },
        select: { id: true },
      });
      if (!member) throw new AuthError(403, "Forbidden");
    } else if (!canRead) {
      throw new AuthError(403, "Forbidden");
    }

    const rows = [
      "term,definition,exampleSentence,ipa,partOfSpeech,ipaUs",
      ...deck.cards.map((c) =>
        [
          csvCell(c.term),
          csvCell(c.definition),
          csvCell(c.exampleSentence),
          csvCell(c.ipa),
          csvCell(c.partOfSpeech),
          csvCell(c.ipaUs),
        ].join(","),
      ),
    ];

    const safeName = deck.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "vocab-deck";
    const csv = "\uFEFF" + rows.join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeName}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
