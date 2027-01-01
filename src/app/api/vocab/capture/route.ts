import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import {
  ALL_AUTO_CAPTURE_DECK_TITLES,
  getAutoCaptureDeckDefaults,
  localizeAutoDeckTitle,
} from "@/lib/i18n/auto-content";
import { lookupIpaBatch } from "@/lib/vocab/auto-ipa";

const CaptureSchema = z.object({
  term: z.string().min(1).max(120).trim(),
  definition: z.string().max(600).optional(),
  exampleSentence: z.string().max(500).optional(),
  sourceAttemptId: z.string().optional(),
});

const IELTS_CAPTURE_SYSTEM_KEY = "IELTS_CAPTURE";

const globalForVocabCapture = globalThis as typeof globalThis & {
  vocabCaptureLocks?: Map<string, Promise<unknown>>;
};
const vocabCaptureLocks =
  globalForVocabCapture.vocabCaptureLocks ?? new Map<string, Promise<unknown>>();
globalForVocabCapture.vocabCaptureLocks = vocabCaptureLocks;

async function withCaptureLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = vocabCaptureLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = previous.then(() => gate);
  vocabCaptureLocks.set(key, chained);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (vocabCaptureLocks.get(key) === chained) {
      vocabCaptureLocks.delete(key);
    }
  }
}

/**
 * Practice-Mode-only quick capture from IELTS Reading/Writing floating tooltip.
 * Automatically creates the student's personal "IELTS Practice Highlights" deck if absent.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const settings = await getSiteSettings();
    if (!settings.enableVocabSection && user.role !== "ADMIN") {
      throw new AuthError(403, "Vocabulary Studio is currently disabled.");
    }
    const body = await request.json();
    const parsed = CaptureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid term" }, { status: 400 });
    }
    if (parsed.data.sourceAttemptId) {
      const attempt = await prisma.ieltsAttempt.findUnique({
        where: { id: parsed.data.sourceAttemptId },
        select: { studentId: true, mode: true },
      });
      if (!attempt || (attempt.studentId !== user.id && user.role !== "ADMIN")) {
        throw new AuthError(403, "Forbidden: invalid source attempt");
      }
      if (attempt.mode !== "PRACTICE") {
        throw new AuthError(403, "Vocabulary capture is only available in Practice Mode");
      }
    }

    const { locale } = await getServerMessages();
    const defaults = getAutoCaptureDeckDefaults(locale);

    // Perform IPA lookup BEFORE opening the SQLite write transaction so we never hold a DB lock during I/O.
    const normTerm = parsed.data.term.trim().replace(/\s+/g, " ").toLowerCase();
    const ipaMap = await lookupIpaBatch([parsed.data.term]);
    const autoIpa = ipaMap.get(normTerm);

    const runCaptureTxn = () =>
      prisma.$transaction(async (tx) => {
        let deck = await tx.vocabDeck.findUnique({
          where: {
            authorId_systemKey: {
              authorId: user.id,
              systemKey: IELTS_CAPTURE_SYSTEM_KEY,
            },
          },
          select: { id: true, title: true },
        });
        if (!deck) {
          const legacy = await tx.vocabDeck.findFirst({
            where: {
              authorId: user.id,
              title: { in: [...ALL_AUTO_CAPTURE_DECK_TITLES] },
            },
            orderBy: { createdAt: "asc" },
            select: { id: true, title: true, systemKey: true },
          });
          if (legacy) {
            if (legacy.systemKey !== IELTS_CAPTURE_SYSTEM_KEY) {
              await tx.vocabDeck.update({
                where: { id: legacy.id },
                data: { systemKey: IELTS_CAPTURE_SYSTEM_KEY },
              });
            }
            deck = { id: legacy.id, title: legacy.title };
          } else {
            deck = await tx.vocabDeck.create({
              data: {
                authorId: user.id,
                systemKey: IELTS_CAPTURE_SYSTEM_KEY,
                title: defaults.title,
                description: defaults.description,
                levelLabel: defaults.levelLabel,
                topicTag: defaults.topicTag,
                visibility: "PRIVATE",
                newCardsPerDay: settings.defaultNewCardsPerDay,
              },
              select: { id: true, title: true },
            });
          }
        }

        const existingCards = await tx.vocabCard.findMany({
          where: { deckId: deck.id },
          select: { id: true, term: true },
        });
        const existing = existingCards.find(
          (c) => c.term.trim().replace(/\s+/g, " ").toLowerCase() === normTerm,
        );
        if (existing) {
          return { deck, cardId: existing.id, alreadySaved: true as const };
        }

        const agg = await tx.vocabCard.aggregate({
          where: { deckId: deck.id },
          _max: { orderIndex: true },
        });
        const orderIndex = (agg._max.orderIndex ?? -1) + 1;
        const card = await tx.vocabCard.create({
          data: {
            deckId: deck.id,
            term: parsed.data.term,
            ipa: autoIpa?.ipa ?? null,
            ipaUs: autoIpa?.ipaUs ?? null,
            definition: parsed.data.definition?.trim() || defaults.placeholderDefinition,
            exampleSentence: parsed.data.exampleSentence?.trim() || null,
            sourceAttemptId: parsed.data.sourceAttemptId ?? null,
            orderIndex,
          },
        });
        return { deck, card, alreadySaved: false as const };
      });

    const outcome = await withCaptureLock(user.id, async () => {
      try {
        return await runCaptureTxn();
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002"
        ) {
          return await runCaptureTxn();
        }
        throw err;
      }
    });

    const localizedDeck = {
      ...outcome.deck,
      title: localizeAutoDeckTitle(outcome.deck.title, locale),
    };

    if (outcome.alreadySaved) {
      return NextResponse.json({
        deck: localizedDeck,
        cardId: outcome.cardId,
        alreadySaved: true,
      });
    }

    return NextResponse.json(
      { deck: localizedDeck, card: outcome.card, alreadySaved: false },
      { status: 201 },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
