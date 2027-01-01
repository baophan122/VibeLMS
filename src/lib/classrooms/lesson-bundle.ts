import { z } from "zod";
import { prisma } from "@/lib/db";

export const SessionResourceInputSchema = z.object({
  resourceType: z.enum(["MATERIAL", "VOCAB_DECK", "EXERCISE", "IELTS_TEST"]),
  resourceId: z.string().min(1).max(64),
});

export type SessionResourceType = z.infer<typeof SessionResourceInputSchema>["resourceType"];
export type SessionResourceInput = z.infer<typeof SessionResourceInputSchema>;

export interface SessionResourceItem {
  id: string;
  resourceType: SessionResourceType;
  resourceId: string;
  title: string;
  subtitle: string | null;
  href: string;
}

export const SESSION_RESOURCES_INCLUDE = {
  resources: {
    orderBy: { orderIndex: "asc" as const },
    include: {
      material: { select: { id: true, title: true, kind: true, fileAssetId: true } },
      vocabDeck: { select: { id: true, title: true, topicTag: true } },
      exercise: { select: { id: true, title: true, skill: true } },
      ieltsTest: { select: { id: true, title: true, module: true } },
    },
  },
} as const;

type RawSessionResourceRow = {
  id: string;
  resourceType: string;
  materialId: string | null;
  vocabDeckId: string | null;
  exerciseId: string | null;
  ieltsTestId: string | null;
  material?: { id: string; title: string; kind: string; fileAssetId: string } | null;
  vocabDeck?: { id: string; title: string; topicTag: string } | null;
  exercise?: { id: string; title: string; skill: string } | null;
  ieltsTest?: { id: string; title: string; module: string } | null;
};

export function serializeSessionResources(rows: RawSessionResourceRow[]): SessionResourceItem[] {
  const out: SessionResourceItem[] = [];
  for (const r of rows) {
    if (r.resourceType === "MATERIAL" && r.material) {
      out.push({
        id: r.id,
        resourceType: "MATERIAL",
        resourceId: r.material.id,
        title: r.material.title,
        subtitle: r.material.kind,
        href: `/materials`,
      });
    } else if (r.resourceType === "VOCAB_DECK" && r.vocabDeck) {
      out.push({
        id: r.id,
        resourceType: "VOCAB_DECK",
        resourceId: r.vocabDeck.id,
        title: r.vocabDeck.title,
        subtitle: r.vocabDeck.topicTag || null,
        href: `/vocab/${r.vocabDeck.id}`,
      });
    } else if (r.resourceType === "EXERCISE" && r.exercise) {
      out.push({
        id: r.id,
        resourceType: "EXERCISE",
        resourceId: r.exercise.id,
        title: r.exercise.title,
        subtitle: r.exercise.skill,
        href: `/exercises`,
      });
    } else if (r.resourceType === "IELTS_TEST" && r.ieltsTest) {
      out.push({
        id: r.id,
        resourceType: "IELTS_TEST",
        resourceId: r.ieltsTest.id,
        title: r.ieltsTest.title,
        subtitle: r.ieltsTest.module,
        href: `/ielts/${r.ieltsTest.id}`,
      });
    }
  }
  return out;
}

/**
 * Verifies that every requested SessionResource exists and belongs to (or is visible to)
 * the teacher/admin saving the session, deduplicating entries while preserving order.
 */
export async function validateSessionResourcesForUser(
  user: { id: string; role: "ADMIN" | "TEACHER" | "STUDENT" },
  items: SessionResourceInput[],
): Promise<
  Array<{
    resourceType: SessionResourceType;
    materialId: string | null;
    vocabDeckId: string | null;
    exerciseId: string | null;
    ieltsTestId: string | null;
    orderIndex: number;
  }>
> {
  if (items.length === 0) return [];
  const seen = new Set<string>();
  const deduped: SessionResourceInput[] = [];
  for (const item of items) {
    const key = `${item.resourceType}:${item.resourceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  const matIds = deduped.filter((i) => i.resourceType === "MATERIAL").map((i) => i.resourceId);
  const deckIds = deduped.filter((i) => i.resourceType === "VOCAB_DECK").map((i) => i.resourceId);
  const exIds = deduped.filter((i) => i.resourceType === "EXERCISE").map((i) => i.resourceId);
  const testIds = deduped.filter((i) => i.resourceType === "IELTS_TEST").map((i) => i.resourceId);

  const isAdmin = user.role === "ADMIN";
  const [validMats, validDecks, validExs, validTests] = await Promise.all([
    matIds.length > 0
      ? prisma.learningMaterial.findMany({
          where: {
            id: { in: matIds },
            ...(isAdmin
              ? {}
              : {
                  OR: [
                    { uploaderId: user.id },
                    { classroom: { teacherId: user.id } },
                    { visibility: { in: ["ALL", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"] } },
                  ],
                }),
          },
          select: { id: true },
        })
      : Promise.resolve([]),
    deckIds.length > 0
      ? prisma.vocabDeck.findMany({
          where: {
            id: { in: deckIds },
            ...(isAdmin
              ? {}
              : {
                  OR: [
                    { authorId: user.id },
                    { classroom: { teacherId: user.id } },
                    { visibility: { in: ["PUBLIC_TEMPLATE", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"] } },
                  ],
                }),
          },
          select: { id: true },
        })
      : Promise.resolve([]),
    exIds.length > 0
      ? prisma.exercise.findMany({
          where: {
            id: { in: exIds },
            ...(isAdmin
              ? {}
              : {
                  OR: [
                    { authorId: user.id },
                    { status: "PUBLISHED", audienceScope: { in: ["ALL", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"] } },
                  ],
                }),
          },
          select: { id: true },
        })
      : Promise.resolve([]),
    testIds.length > 0
      ? prisma.ieltsTest.findMany({
          where: {
            id: { in: testIds },
            ...(isAdmin
              ? {}
              : {
                  OR: [
                    { authorId: user.id },
                    { status: "PUBLISHED", isTemplate: true },
                  ],
                }),
          },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const matSet = new Set(validMats.map((r) => r.id));
  const deckSet = new Set(validDecks.map((r) => r.id));
  const exSet = new Set(validExs.map((r) => r.id));
  const testSet = new Set(validTests.map((r) => r.id));

  const validated: Array<{
    resourceType: SessionResourceType;
    materialId: string | null;
    vocabDeckId: string | null;
    exerciseId: string | null;
    ieltsTestId: string | null;
    orderIndex: number;
  }> = [];

  for (const item of deduped) {
    if (item.resourceType === "MATERIAL" && matSet.has(item.resourceId)) {
      validated.push({
        resourceType: "MATERIAL",
        materialId: item.resourceId,
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: null,
        orderIndex: validated.length,
      });
    } else if (item.resourceType === "VOCAB_DECK" && deckSet.has(item.resourceId)) {
      validated.push({
        resourceType: "VOCAB_DECK",
        materialId: null,
        vocabDeckId: item.resourceId,
        exerciseId: null,
        ieltsTestId: null,
        orderIndex: validated.length,
      });
    } else if (item.resourceType === "EXERCISE" && exSet.has(item.resourceId)) {
      validated.push({
        resourceType: "EXERCISE",
        materialId: null,
        vocabDeckId: null,
        exerciseId: item.resourceId,
        ieltsTestId: null,
        orderIndex: validated.length,
      });
    } else if (item.resourceType === "IELTS_TEST" && testSet.has(item.resourceId)) {
      validated.push({
        resourceType: "IELTS_TEST",
        materialId: null,
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: item.resourceId,
        orderIndex: validated.length,
      });
    }
  }
  return validated;
}
