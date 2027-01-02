"use client";

interface CachedAudioEntry {
  url: string;
  nativeSlow: boolean;
}

const MAX_CLIENT_AUDIO_CACHE = 80;
const blobUrlCache = new Map<string, CachedAudioEntry>();
const prefetchInFlight = new Map<string, Promise<CachedAudioEntry | null>>();
let prefetchSequenceId = 0;
let activeAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;
let activeDelayTimer: ReturnType<typeof setTimeout> | null = null;
let activeDelayResolver: (() => void) | null = null;
let activePlayId = 0;

export type PiperVoice = "gb" | "us";
export type AudioPlaybackState = "idle" | "buffering" | "playing";

export interface SpeakOptions {
  rate?: number;
  delayPlaybackMs?: number;
  onStateChange?: (state: AudioPlaybackState) => void;
}

function normalizeTtsText(text: string): string {
  return text.replace(/[\r\n\t]+/g, " ").trim().slice(0, 240);
}

function cacheKeyFor(text: string, voice: PiperVoice): string {
  // Preserve case so acronyms like "US" vs "us" never collide in the audio cache
  return `${voice}:${normalizeTtsText(text)}`;
}

function putCachedAudio(key: string, entry: CachedAudioEntry): void {
  const existing = blobUrlCache.get(key);
  if (existing) {
    blobUrlCache.delete(key);
    if (
      existing.url !== entry.url &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(existing.url);
    }
  } else if (blobUrlCache.size >= MAX_CLIENT_AUDIO_CACHE) {
    const oldestKey = blobUrlCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldest = blobUrlCache.get(oldestKey);
      blobUrlCache.delete(oldestKey);
      if (oldest && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(oldest.url);
      }
    }
  }
  blobUrlCache.set(key, entry);
}

export function isAudioCached(
  text: string,
  voice: PiperVoice = "gb",
): boolean {
  const clean = normalizeTtsText(text);
  if (!clean) return false;
  return blobUrlCache.has(cacheKeyFor(clean, voice));
}

export function __clearAudioCacheForTests(): void {
  prefetchSequenceId += 1;
  prefetchInFlight.clear();
  for (const entry of blobUrlCache.values()) {
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(entry.url);
    }
  }
  blobUrlCache.clear();
}

/**
 * Silently prefetches up to `maxItems` upcoming pronunciation clips into the
 * in-memory blob cache sequentially so card transitions play with zero wait.
 * Never interrupts active audio and never falls back to browser speechSynthesis.
 */
export function prefetchAudio(
  texts: Array<string | null | undefined>,
  voice: PiperVoice = "gb",
  maxItems = 3,
): void {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of texts) {
    if (unique.length >= maxItems) break;
    const clean = normalizeTtsText(raw ?? "");
    if (!clean || seen.has(clean)) continue;
    const key = cacheKeyFor(clean, voice);
    if (blobUrlCache.has(key) || prefetchInFlight.has(key)) continue;
    seen.add(clean);
    unique.push(clean);
  }
  if (unique.length === 0) return;

  const mySeq = ++prefetchSequenceId;
  void (async () => {
    for (const clean of unique) {
      if (mySeq !== prefetchSequenceId) return;
      const key = cacheKeyFor(clean, voice);
      if (blobUrlCache.has(key) || prefetchInFlight.has(key)) continue;

      const task = (async (): Promise<CachedAudioEntry | null> => {
        try {
          const res = await fetch(
            `/api/tts?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(clean)}`,
          );
          if (!res.ok) return null;
          const nativeSlow = res.headers.get("X-TTS-Speed") === "native-slow";
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const entry: CachedAudioEntry = { url, nativeSlow };
          putCachedAudio(key, entry);
          return entry;
        } catch {
          return null;
        } finally {
          prefetchInFlight.delete(key);
        }
      })();

      prefetchInFlight.set(key, task);
      await task;
    }
  })();
}

/**
 * Immediately stops any currently playing pronunciation audio, pending playback delay,
 * or in-flight fetch so stale audio never plays after moving to a new card or switching modes.
 */
export function stopActiveAudio(): void {
  activePlayId += 1;
  if (activeDelayTimer) {
    clearTimeout(activeDelayTimer);
    activeDelayTimer = null;
  }
  if (activeDelayResolver) {
    const resolve = activeDelayResolver;
    activeDelayResolver = null;
    resolve();
  }
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    const audio = activeAudio;
    activeAudio = null;
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      // ignore media reset errors
    }
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Plays natural neural speech via VibeLMS's cached pronunciation endpoint (/api/tts).
 * Reports live lifecycle transitions ("buffering" -> "playing" -> "idle") and supports
 * native slow pronunciation with pitch-preserving client fallback.
 */
export async function speakWithPiper(
  text: string,
  voice: PiperVoice = "gb",
  rateOrOptions: number | SpeakOptions = 1,
): Promise<"piper" | "browser" | "cancelled"> {
  const clean = normalizeTtsText(text);
  const opts: SpeakOptions =
    typeof rateOrOptions === "number" ? { rate: rateOrOptions } : rateOrOptions;
  const rate = opts.rate ?? 1;
  const delayPlaybackMs = Math.max(0, opts.delayPlaybackMs ?? 0);
  const onStateChange = opts.onStateChange;
  const isSlow = rate < 0.9;

  if (!clean) {
    onStateChange?.("idle");
    return "cancelled";
  }

  stopActiveAudio();
  const playId = activePlayId;
  const startedAt = Date.now();

  const key = cacheKeyFor(clean, voice);
  let cached = blobUrlCache.get(key);
  if (cached) {
    // Refresh LRU order on cache hit
    blobUrlCache.delete(key);
    blobUrlCache.set(key, cached);
  }

  if (!cached && prefetchInFlight.has(key)) {
    onStateChange?.("buffering");
    const prefetched = await prefetchInFlight.get(key);
    if (playId !== activePlayId) {
      onStateChange?.("idle");
      return "cancelled";
    }
    if (prefetched) {
      cached = prefetched;
      // Refresh LRU order on cache hit
      if (blobUrlCache.get(key) === cached) {
        blobUrlCache.delete(key);
        blobUrlCache.set(key, cached);
      }
    }
  }

  if (!cached) {
    onStateChange?.("buffering");
    const controller = new AbortController();
    activeAbort = controller;
    try {
      const res = await fetch(
        `/api/tts?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(clean)}`,
        { signal: controller.signal },
      );
      if (playId !== activePlayId) {
        onStateChange?.("idle");
        return "cancelled";
      }
      if (!res.ok) {
        throw new Error(`TTS HTTP ${res.status}`);
      }
      const nativeSlow = res.headers.get("X-TTS-Speed") === "native-slow";
      const blob = await res.blob();
      if (playId !== activePlayId) {
        onStateChange?.("idle");
        return "cancelled";
      }
      const url = URL.createObjectURL(blob);
      cached = { url, nativeSlow };
      putCachedAudio(key, cached);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        onStateChange?.("idle");
        return "cancelled";
      }
      if (playId !== activePlayId) {
        onStateChange?.("idle");
        return "cancelled";
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(clean);
        utt.lang = voice === "us" ? "en-US" : "en-GB";
        utt.rate = isSlow ? Math.min(rate, 0.72) : rate;
        onStateChange?.("playing");
        await new Promise<void>((resolve) => {
          utt.onend = () => resolve();
          utt.onerror = () => resolve();
          window.speechSynthesis.speak(utt);
        });
        onStateChange?.("idle");
      } else {
        onStateChange?.("idle");
      }
      return playId === activePlayId ? "browser" : "cancelled";
    } finally {
      if (activeAbort === controller) {
        activeAbort = null;
      }
    }
  }

  if (playId !== activePlayId) {
    onStateChange?.("idle");
    return "cancelled";
  }

  const remainingDelay = delayPlaybackMs - (Date.now() - startedAt);
  if (remainingDelay > 0) {
    await new Promise<void>((resolve) => {
      activeDelayResolver = resolve;
      activeDelayTimer = setTimeout(() => {
        activeDelayTimer = null;
        activeDelayResolver = null;
        resolve();
      }, remainingDelay);
    });
  }

  if (playId !== activePlayId) {
    onStateChange?.("idle");
    return "cancelled";
  }

  const audio = new Audio(cached.url);
  audio.playbackRate = cached.nativeSlow ? 1 : rate;
  const pitchAudio = audio as HTMLAudioElement & {
    preservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
  };
  if ("preservesPitch" in pitchAudio) pitchAudio.preservesPitch = true;
  if ("webkitPreservesPitch" in pitchAudio) pitchAudio.webkitPreservesPitch = true;

  activeAudio = audio;
  onStateChange?.("playing");

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      audio.onended = null;
      audio.onerror = null;
      audio.onpause = null;
      if (activeAudio === audio) {
        activeAudio = null;
      }
      resolve();
    };
    audio.onended = finish;
    audio.onerror = finish;
    audio.onpause = finish;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(finish);
    }
  });

  onStateChange?.("idle");
  return playId === activePlayId ? "piper" : "cancelled";
}
