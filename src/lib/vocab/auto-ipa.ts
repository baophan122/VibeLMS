import { prisma } from "@/lib/db";
import { findKokoroFiles } from "@/lib/vocab/kokoro-config";
import { kokoroPool } from "@/lib/vocab/kokoro-pool";
import { formatEspeakIpa } from "@/lib/vocab/ipa";

export { formatEspeakIpa };

const MAX_CACHE_ENTRIES = 2000;

interface AutoIpaGlobalState {
  ipaMemoryCache: Map<string, { ipa: string | null; ipaUs: string | null }>;
  inFlightIpaBackfills: Map<string, Promise<void>>;
}

const globalForAutoIpa = globalThis as typeof globalThis & {
  __vibeAutoIpaState?: AutoIpaGlobalState;
};

function getAutoIpaState(): AutoIpaGlobalState {
  if (!globalForAutoIpa.__vibeAutoIpaState) {
    globalForAutoIpa.__vibeAutoIpaState = {
      ipaMemoryCache: new Map<string, { ipa: string | null; ipaUs: string | null }>(),
      inFlightIpaBackfills: new Map<string, Promise<void>>(),
    };
  }
  return globalForAutoIpa.__vibeAutoIpaState;
}

function normalizeLookupKey(term: string): string {
  return term.trim().replace(/\s+/g, " ");
}

/**
 * Looks up UK (`ipa`) and US (`ipaUs`) IPA offline using Kokoro's built-in phonemizer.
 * Gracefully returns empty results if Kokoro model files are not available.
 */
export async function lookupIpaBatch(
  terms: string[],
): Promise<Map<string, { ipa: string | null; ipaUs: string | null }>> {
  const { ipaMemoryCache } = getAutoIpaState();
  const result = new Map<string, { ipa: string | null; ipaUs: string | null }>();
  const uniqueMissing: string[] = [];
  const seenMissing = new Set<string>();

  for (const raw of terms) {
    const clean = normalizeLookupKey(raw);
    if (!clean || clean.length > 100) continue;
    const key = clean.toLowerCase();
    const cached = ipaMemoryCache.get(key);
    if (cached) {
      result.set(key, cached);
    } else if (!seenMissing.has(key)) {
      seenMissing.add(key);
      uniqueMissing.push(clean);
    }
  }

  if (uniqueMissing.length === 0) return result;

  const files = findKokoroFiles();
  if (!files) return result;

  try {
    const CHUNK = 80;
    for (let i = 0; i < uniqueMissing.length; i += CHUNK) {
      const batch = uniqueMissing.slice(i, i + CHUNK);
      const rawResults = await kokoroPool.phonemize({
        modelPath: files.modelPath,
        voicesPath: files.voicesPath,
        terms: batch,
      });
      batch.forEach((term, idx) => {
        const pair = rawResults[idx];
        const entry = {
          ipa: formatEspeakIpa(pair?.gb),
          ipaUs: formatEspeakIpa(pair?.us),
        };
        const key = term.toLowerCase();
        if (ipaMemoryCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = ipaMemoryCache.keys().next().value;
          if (oldest !== undefined) ipaMemoryCache.delete(oldest);
        }
        ipaMemoryCache.set(key, entry);
        result.set(key, entry);
      });
    }
  } catch (err) {
    console.error("[Auto-IPA lookup fallback]", err);
  }

  return result;
}

/**
 * Fills any missing `ipa` (UK) and `ipaUs` (US) fields in-place for a batch of cards.
 * Never overwrites user-supplied IPA values.
 */
export async function fillMissingIpaForCards<
  T extends { term: string; ipa?: string | null; ipaUs?: string | null },
>(cards: T[]): Promise<T[]> {
  const needsLookup = cards.filter((c) => !c.ipa || !c.ipaUs);
  if (needsLookup.length === 0) return cards;

  const map = await lookupIpaBatch(needsLookup.map((c) => c.term));
  if (map.size === 0) return cards;

  return cards.map((card) => {
    if (card.ipa && card.ipaUs) return card;
    const found = map.get(normalizeLookupKey(card.term).toLowerCase());
    if (!found) return card;
    return {
      ...card,
      ipa: card.ipa || found.ipa || undefined,
      ipaUs: card.ipaUs || found.ipaUs || undefined,
    };
  });
}

/**
 * Lazily backfills missing IPA values on existing DB cards (up to 40 per load)
 * so existing decks immediately display UK & US IPA without manual editing.
 * Deduplicates concurrent in-flight backfills per card ID to avoid redundant DB/API work.
 */
export async function backfillMissingIpaInDb<
  T extends { id: string; term: string; ipa: string | null; ipaUs: string | null },
>(cards: T[]): Promise<T[]> {
  const { inFlightIpaBackfills } = getAutoIpaState();
  const missing = cards
    .filter((c) => (!c.ipa || !c.ipaUs) && !inFlightIpaBackfills.has(c.id))
    .slice(0, 40);
  if (missing.length === 0) return cards;

  let resolveBatch!: () => void;
  const batchPromise = new Promise<void>((r) => {
    resolveBatch = r;
  });
  for (const c of missing) inFlightIpaBackfills.set(c.id, batchPromise);

  try {
    const map = await lookupIpaBatch(missing.map((c) => c.term));
    if (map.size === 0) return cards;

    const updates: Array<{ id: string; ipa: string | null; ipaUs: string | null }> = [];
    const updatedById = new Map<string, { ipa: string | null; ipaUs: string | null }>();

    for (const card of missing) {
      const found = map.get(normalizeLookupKey(card.term).toLowerCase());
      if (!found) continue;
      const nextIpa = card.ipa || found.ipa;
      const nextIpaUs = card.ipaUs || found.ipaUs;
      if (nextIpa !== card.ipa || nextIpaUs !== card.ipaUs) {
        updates.push({ id: card.id, ipa: nextIpa, ipaUs: nextIpaUs });
        updatedById.set(card.id, { ipa: nextIpa, ipaUs: nextIpaUs });
      }
    }

    if (updates.length > 0) {
      await Promise.all(
        updates.map((u) =>
          prisma.vocabCard
            .update({
              where: { id: u.id },
              data: { ipa: u.ipa, ipaUs: u.ipaUs },
            })
            .catch(() => {}),
        ),
      );
    }

    if (updatedById.size === 0) return cards;
    return cards.map((card) => {
      const patch = updatedById.get(card.id);
      return patch ? { ...card, ...patch } : card;
    });
  } finally {
    for (const c of missing) inFlightIpaBackfills.delete(c.id);
    resolveBatch();
  }
}
