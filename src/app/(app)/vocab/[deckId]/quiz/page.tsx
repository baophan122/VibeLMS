import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { canViewVocabDeck } from "@/lib/vocab/deck-access";
import { buildClozePrompt } from "@/lib/vocab/cloze";
import { ClozeQuizPrintClient } from "@/components/vocab/ClozeQuizPrintClient";

export default async function VocabQuizPrintPage({
  params,
}: {
  params: Promise<{ deckId: string }>;
}) {
  const [user, settings, { deckId }] = await Promise.all([
    requireUserPage(),
    getSiteSettings(),
    params,
  ]);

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

  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    include: { cards: { orderBy: { orderIndex: "asc" } } },
  });
  if (!deck) notFound();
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
    notFound();
  }

  const items = deck.cards.map((c) => {
    const cloze = buildClozePrompt(c.term, c.exampleSentence);
    return {
      id: c.id,
      before: cloze.before,
      after: cloze.after,
      answer: cloze.answer || c.term,
      partOfSpeech: c.partOfSpeech,
      definition: c.definition,
      foundInSentence: cloze.foundInSentence,
    };
  });

  return (
    <ClozeQuizPrintClient
      deckId={deck.id}
      deckTitle={deck.title}
      brandName={settings.brandName}
      items={items}
    />
  );
}
