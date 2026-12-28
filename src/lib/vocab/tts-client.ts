"use client";

const blobUrlCache = new Map<string, string>();
let activeAudio: HTMLAudioElement | null = null;
let activeAbort: AbortController | null = null;
let activePlayId = 0;

export type PiperVoice = "gb" | "us";

/**
 * Immediately stops any currently playing pronunciation audio or in-flight fetch
 * so stale audio never plays after moving to a new card or switching modes.
 */
export function stopActiveAudio(): void {
  activePlayId += 1;
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Plays natural neural speech via VibeLMS's cached pronunciation endpoint (/api/tts).
 * Falls back cleanly to browser Web Speech API only if server audio is unavailable.
 */
export async function speakWithPiper(
  text: string,
  voice: PiperVoice = "gb",
  rate = 1,
): Promise<"piper" | "browser" | "cancelled"> {
  const clean = text.trim().slice(0, 240);
  if (!clean) return "cancelled";

  stopActiveAudio();
  const playId = activePlayId;

  const key = `${voice}:${clean.toLowerCase()}`;
  let blobUrl = blobUrlCache.get(key);

  if (!blobUrl) {
    const controller = new AbortController();
    activeAbort = controller;
    try {
      const res = await fetch(
        `/api/tts?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(clean)}`,
        { signal: controller.signal },
      );
      if (playId !== activePlayId) return "cancelled";
      if (!res.ok) {
        throw new Error(`TTS HTTP ${res.status}`);
      }
      const blob = await res.blob();
      if (playId !== activePlayId) return "cancelled";
      blobUrl = URL.createObjectURL(blob);
      blobUrlCache.set(key, blobUrl);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      if (playId !== activePlayId) return "cancelled";
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(clean);
        utt.lang = voice === "us" ? "en-US" : "en-GB";
        utt.rate = rate;
        window.speechSynthesis.speak(utt);
      }
      return "browser";
    } finally {
      if (activeAbort === controller) {
        activeAbort = null;
      }
    }
  }

  if (playId !== activePlayId) return "cancelled";

  const audio = new Audio(blobUrl);
  audio.playbackRate = rate;
  activeAudio = audio;
  await audio.play().catch(() => {});
  if (activeAudio === audio) {
    activeAudio = null;
  }
  return playId === activePlayId ? "piper" : "cancelled";
}
