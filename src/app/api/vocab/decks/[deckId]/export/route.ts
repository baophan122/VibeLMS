import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { userCanViewVocabDeck } from "@/lib/auth/student-category";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";
import { escapeCsvCell } from "@/lib/server/csv";

export async function GET(
  _request: Request,
  context: { params: Promise<{ deckId: string }> },
) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const { deckId } = await context.params;

    const deck = await prisma.vocabDeck.findUnique({
      where: { id: deckId },
      include: { cards: { orderBy: { orderIndex: "asc" } } },
    });
    if (!deck) throw new AuthError(404, "Deck not found");

    const canRead = await userCanViewVocabDeck(user, deck);
    if (!canRead) throw new AuthError(403, "Forbidden");

    const rows = [
      "term,definition,exampleSentence,ipa,partOfSpeech,ipaUs,exampleTranslation",
      ...deck.cards.map((c) =>
        [
          escapeCsvCell(c.term),
          escapeCsvCell(c.definition),
          escapeCsvCell(c.exampleSentence),
          escapeCsvCell(c.ipa),
          escapeCsvCell(c.partOfSpeech),
          escapeCsvCell(c.ipaUs),
          escapeCsvCell(c.exampleTranslation),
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
