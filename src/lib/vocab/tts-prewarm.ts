import crypto from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "@/lib/env";
import { getSiteSettings } from "@/lib/settings/site-settings";
import {
  buildTtsCacheFilename,
  findKokoroFiles,
  resolveKokoroVoice,
  type TtsAccent,
} from "@/lib/vocab/kokoro-config";
import { kokoroPool } from "@/lib/vocab/kokoro-pool";

const MAX_PREWARM_QUEUE_SIZE = 400;
const INTER_ITEM_YIELD_MS = 40;

export const DEFAULT_TTS_CACHE_MAX_MB = 500;
export const MIN_TTS_CACHE_MAX_MB = 50;

export function parseTtsCacheMaxBytes(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw =
    env.TTS_CACHE_MAX_MB?.trim() ||
    env.KOKORO_CACHE_MAX_MB?.trim() ||
    env.PIPER_CACHE_MAX_MB?.trim();
  const parsed = raw ? Number(raw) : Number.NaN;
  const mb =
    Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TTS_CACHE_MAX_MB;
  return Math.max(MIN_TTS_CACHE_MAX_MB, mb) * 1024 * 1024;
}

export const MAX_TTS_CACHE_BYTES = parseTtsCacheMaxBytes(process.env);

export interface PrewarmVocabItem {
  term: string;
  exampleSentence?: string | null;
}

export interface PrewarmOptions {
  accent?: TtsAccent;
  includeExamples?: boolean;
  maxItems?: number;
}

interface PrewarmJob {
  key: string;
  text: string;
  accent: TtsAccent;
}

interface PrewarmState {
  queue: PrewarmJob[];
  queuedKeys: Set<string>;
  draining: boolean;
  lastCachePruneAt: number;
}

const globalForPrewarm = globalThis as typeof globalThis & {
  __vibelmsTtsPrewarmState?: PrewarmState;
};

function getState(): PrewarmState {
  if (!globalForPrewarm.__vibelmsTtsPrewarmState) {
    globalForPrewarm.__vibelmsTtsPrewarmState = {
      queue: [],
      queuedKeys: new Set(),
      draining: false,
      lastCachePruneAt: 0,
    };
  }
  return globalForPrewarm.__vibelmsTtsPrewarmState;
}

export function getTtsCacheDir(): string {
  return path.join(getUploadDir(), "tts");
}

export async function sweepStaleTtsTmpFiles(maxAgeMs = 30 * 60_000): Promise<number> {
  const cacheDir = getTtsCacheDir();
  const cutoff = Date.now() - maxAgeMs;
  let removed = 0;
  try {
    const names = await fsp.readdir(/* turbopackIgnore: true */ cacheDir).catch(() => []);
    for (const name of names) {
      if (!name.endsWith(".tmp")) continue;
      const full = path.join(/* turbopackIgnore: true */ cacheDir, name);
      const st = await fsp.stat(/* turbopackIgnore: true */ full).catch(() => null);
      if (st && st.mtimeMs < cutoff) {
        await fsp.unlink(/* turbopackIgnore: true */ full).catch(() => {});
        removed++;
      }
    }
  } catch {
    // Non-fatal cleanup
  }
  return removed;
}

export async function pruneTtsCacheIfNeeded(cacheDir = getTtsCacheDir()): Promise<void> {
  const state = getState();
  const now = Date.now();
  if (now - state.lastCachePruneAt < 10 * 60_000) return;
  state.lastCachePruneAt = now;
  try {
    await sweepStaleTtsTmpFiles(30 * 60_000);
    const names = await fsp.readdir(/* turbopackIgnore: true */ cacheDir).catch(() => []);
    const wavNames = names.filter((n) => n.endsWith(".wav"));
    const entries: Array<{ full: string; size: number; mtimeMs: number }> = [];
    let total = 0;
    const STAT_BATCH = 24;
    for (let i = 0; i < wavNames.length; i += STAT_BATCH) {
      const slice = wavNames.slice(i, i + STAT_BATCH);
      const stats = await Promise.all(
        slice.map(async (name) => {
          const full = path.join(/* turbopackIgnore: true */ cacheDir, name);
          const st = await fsp.stat(/* turbopackIgnore: true */ full).catch(() => null);
          return st ? { full, size: st.size, mtimeMs: st.mtimeMs } : null;
        }),
      );
      for (const item of stats) {
        if (!item) continue;
        total += item.size;
        entries.push(item);
      }
    }
    if (total <= MAX_TTS_CACHE_BYTES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const e of entries) {
      if (total <= MAX_TTS_CACHE_BYTES * 0.85) break;
      await fsp.unlink(/* turbopackIgnore: true */ e.full).catch(() => {});
      total -= e.size;
    }
  } catch {
    // Non-fatal cache maintenance
  }
}

export function normalizeTtsText(raw: string | null | undefined): string {
  if (!raw) return "";
  const clean = raw.replace(/[\r\n\t]+/g, " ").trim();
  if (!clean || clean.length > 240) return "";
  return clean;
}

export function getTtsCachePath(text: string, accent: TtsAccent): string {
  const spec = resolveKokoroVoice(accent);
  const cacheDir = getTtsCacheDir();
  return path.join(
    cacheDir,
    buildTtsCacheFilename("kokoro", accent, spec.voice, text, "normal"),
  );
}

export async function isTtsAudioCachedOnDisk(
  text: string,
  accent: TtsAccent,
): Promise<boolean> {
  const clean = normalizeTtsText(text);
  if (!clean) return false;
  try {
    const st = await fsp.stat(getTtsCachePath(clean, accent));
    return st.size > 44;
  } catch {
    return false;
  }
}

export function collectPrewarmTexts(
  items: PrewarmVocabItem[],
  options?: { includeExamples?: boolean; maxItems?: number },
): string[] {
  const maxItems = Math.max(1, Math.min(250, options?.maxItems ?? 150));
  const includeExamples = options?.includeExamples ?? true;
  const seen = new Set<string>();
  const out: string[] = [];

  // Prioritize terms first so every word in the deck is ready before example sentences.
  for (const item of items) {
    if (out.length >= maxItems) break;
    const term = normalizeTtsText(item.term);
    if (term && !seen.has(term)) {
      seen.add(term);
      out.push(term);
    }
  }
  if (includeExamples) {
    for (const item of items) {
      if (out.length >= maxItems) break;
      const ex = normalizeTtsText(item.exampleSentence);
      if (ex && !seen.has(ex)) {
        seen.add(ex);
        out.push(ex);
      }
    }
  }
  return out;
}

async function synthesizeOneLowPriority(
  text: string,
  accent: TtsAccent,
  files: { modelPath: string; voicesPath: string },
): Promise<void> {
  const cachePath = getTtsCachePath(text, accent);
  try {
    const st = await fsp.stat(cachePath);
    if (st.size > 44) return;
  } catch {
    // Not cached yet
  }

  const cacheDir = path.dirname(cachePath);
  await fsp.mkdir(cacheDir, { recursive: true });
  const spec = resolveKokoroVoice(accent);
  const tempPath = `${cachePath}.${crypto.randomUUID()}.tmp`;
  try {
    await kokoroPool.synthesize({
      modelPath: files.modelPath,
      voicesPath: files.voicesPath,
      text,
      voice: spec.voice,
      lang: spec.lang,
      speed: 1.0,
      outPath: tempPath,
      priority: "low",
    });
    const st = await fsp.stat(tempPath).catch(() => null);
    if (st && st.size > 44) {
      await fsp.rename(tempPath, cachePath).catch(async () => {
        await fsp.unlink(tempPath).catch(() => {});
      });
      void pruneTtsCacheIfNeeded(cacheDir);
    } else {
      await fsp.unlink(tempPath).catch(() => {});
    }
  } catch {
    await fsp.unlink(tempPath).catch(() => {});
  }
}

async function drainPrewarmQueue(): Promise<void> {
  const state = getState();
  if (state.draining) return;
  state.draining = true;
  try {
    while (state.queue.length > 0) {
      const files = findKokoroFiles();
      if (!files) {
        state.queue.length = 0;
        state.queuedKeys.clear();
        break;
      }
      const job = state.queue.shift()!;
      try {
        await synthesizeOneLowPriority(job.text, job.accent, files);
      } finally {
        state.queuedKeys.delete(job.key);
      }
      if (state.queue.length > 0) {
        await new Promise((r) => setTimeout(r, INTER_ITEM_YIELD_MS));
      }
    }
  } finally {
    state.draining = false;
  }
}

/**
 * Enqueues vocabulary terms (and optionally example sentences) for low-priority
 * background Kokoro synthesis using the configured default voice accent.
 * Runs strictly behind live interactive `/api/tts` requests and auto-unloads when idle.
 */
export async function prewarmVocabAudioInBackground(
  items: PrewarmVocabItem[],
  options?: PrewarmOptions,
): Promise<number> {
  if (!items.length) return 0;
  if (!findKokoroFiles()) return 0;

  const accent: TtsAccent =
    options?.accent ?? (await getSiteSettings().catch(() => null))?.defaultVoiceAccent ?? "gb";
  const texts = collectPrewarmTexts(items, {
    includeExamples: options?.includeExamples ?? true,
    maxItems: options?.maxItems ?? 150,
  });
  if (texts.length === 0) return 0;

  const state = getState();
  let enqueued = 0;
  const candidates: Array<{ key: string; text: string }> = [];
  for (const text of texts) {
    const key = `${accent}:${text}`;
    if (state.queuedKeys.has(key)) continue;
    candidates.push({ key, text });
  }

  const CACHE_CHECK_BATCH = 16;
  for (let i = 0; i < candidates.length; i += CACHE_CHECK_BATCH) {
    if (state.queue.length >= MAX_PREWARM_QUEUE_SIZE) break;
    const batch = candidates.slice(i, i + CACHE_CHECK_BATCH);
    const cachedFlags = await Promise.all(
      batch.map((item) => isTtsAudioCachedOnDisk(item.text, accent)),
    );
    for (let j = 0; j < batch.length; j++) {
      if (state.queue.length >= MAX_PREWARM_QUEUE_SIZE) break;
      if (cachedFlags[j]) continue;
      const item = batch[j];
      if (state.queuedKeys.has(item.key)) continue;
      state.queuedKeys.add(item.key);
      state.queue.push({ key: item.key, text: item.text, accent });
      enqueued++;
    }
  }

  if (enqueued > 0) {
    void drainPrewarmQueue();
  }
  return enqueued;
}

export function getTtsPrewarmQueueSize(): number {
  return getState().queue.length;
}

export function __resetTtsPrewarmForTests(): void {
  const state = getState();
  state.queue.length = 0;
  state.queuedKeys.clear();
  state.draining = false;
}
