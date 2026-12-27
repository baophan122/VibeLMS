"use client";

const blobUrlCache = new Map<string, string>();
let activeAudio: HTMLAudioElement | null = null;

export type PiperVoice = "gb" | "us";

/**
 * Plays natural neural speech via VibeLMS's cached local PiperTTS API (/api/tts).
 * Falls back cleanly to browser Web Speech API only if PiperTTS is unavailable (503).
 */
export async function speakWithPiper(
  text: string,
  voice: PiperVoice = "gb",
  rate = 1,
): Promise<"piper" | "browser"> {
  const clean = text.trim().slice(0, 240);
  if (!clean) return "piper";

  if (activeAudio) {
    activeAudio.pause();
    activeAudio = null;
  }

  const key = `${voice}:${clean.toLowerCase()}`;
  let blobUrl = blobUrlCache.get(key);

  if (!blobUrl) {
    try {
      const res = await fetch(
        `/api/tts?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(clean)}`,
      );
      if (res.ok) {
        const blob = await res.blob();
        blobUrl = URL.createObjectURL(blob);
        blobUrlCache.set(key, blobUrl);
      } else {
        throw new Error(`TTS HTTP ${res.status}`);
      }
    } catch {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(clean);
        utt.lang = voice === "us" ? "en-US" : "en-GB";
        utt.rate = rate;
        window.speechSynthesis.speak(utt);
      }
      return "browser";
    }
  }

  const audio = new Audio(blobUrl);
  audio.playbackRate = rate;
  activeAudio = audio;
  await audio.play().catch(() => {});
  return "piper";
}
