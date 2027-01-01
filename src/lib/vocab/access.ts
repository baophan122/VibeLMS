import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";
import type { SessionUser } from "@/lib/auth/session";

export async function assertDeckWriteAccess(
  user: Pick<SessionUser, "id" | "role">,
  deckId: string,
) {
  const deck = await prisma.vocabDeck.findUnique({
    where: { id: deckId },
    select: {
      id: true,
      authorId: true,
      visibility: true,
      classroomId: true,
      targetStudentId: true,
      classroom: { select: { teacherId: true } },
    },
  });
  if (!deck) throw new AuthError(404, "Deck not found");

  const canWrite =
    user.role === "ADMIN" ||
    deck.authorId === user.id ||
    (user.role === "TEACHER" &&
      deck.visibility === "CLASSROOM" &&
      deck.classroom?.teacherId === user.id);

  if (!canWrite) {
    throw new AuthError(403, "Only the deck owner or classroom teacher can modify cards in this deck");
  }
  return deck;
}
