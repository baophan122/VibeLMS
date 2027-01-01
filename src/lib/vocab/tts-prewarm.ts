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
    };
  }
  return globalForPrewarm.__vibelmsTtsPrewarmState;
}

export function normalizeTtsText(raw: string | null | undefined): string {
  if (!raw) return "";
  const clean = raw.replace(/[\r\n\t]+/g, " ").trim();
  if (!clean || clean.length > 240) return "";
  return clean;
}

export function getTtsCachePath(text: string, accent: TtsAccent): string {
  const spec = resolveKokoroVoice(accent);
  const cacheDir = path.join(getUploadDir(), "tts");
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

  await fsp.mkdir(path.dirname(cachePath), { recursive: true });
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
  for (const text of texts) {
    if (state.queue.length >= MAX_PREWARM_QUEUE_SIZE) break;
    const key = `${accent}:${text}`;
    if (state.queuedKeys.has(key)) continue;
    if (await isTtsAudioCachedOnDisk(text, accent)) continue;
    state.queuedKeys.add(key);
    state.queue.push({ key, text, accent });
    enqueued++;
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
