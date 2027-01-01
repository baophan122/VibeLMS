"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Card } from "@aws-amplify/ui-react";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Mic,
  Play,
  RotateCcw,
  Shuffle,
  Square,
  Turtle,
  Volume2,
  Loader2,
  AudioLines,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { createSpeechMediaRecorder } from "@/lib/media/compress";
import {
  prefetchAudio,
  speakWithPiper,
  stopActiveAudio,
  type AudioPlaybackState,
  type PiperVoice,
} from "@/lib/vocab/tts-client";
import { shuffleItems } from "@/lib/vocab/shuffle";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import type { StudyCard } from "@/components/vocab/VocabStudyClient";

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  for (const mime of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return undefined;
}

export function ShadowingModePanel({
  cards,
  voice,
  speechRate,
}: {
  cards: StudyCard[];
  voice: PiperVoice;
  speechRate: number;
}) {
  const { t } = useLocale();
  const [order, setOrder] = useState<StudyCard[]>(cards);
  const [index, setIndex] = useState(0);
  const [target, setTarget] = useState<"term" | "example">("term");

  const [audioState, setAudioState] = useState<AudioPlaybackState>("idle");
  const [audioSpeed, setAudioSpeed] = useState<"normal" | "slow" | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [playingUser, setPlayingUser] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const userAudioRef = useRef<HTMLAudioElement | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    setOrder(cards);
    setIndex(0);
  }, [cards]);

  const card = order[index] ?? null;
  const effectiveTarget = target === "example" && card?.exampleSentence ? "example" : "term";
  const activeText =
    effectiveTarget === "example" && card?.exampleSentence ? card.exampleSentence : card?.term ?? "";

  useEffect(() => {
    const upcoming: Array<string | null | undefined> = [];
    const cur = order[index];
    if (cur) {
      upcoming.push(cur.term, cur.exampleSentence);
    }
    if (order[index + 1]) upcoming.push(order[index + 1].term);
    if (order[index + 2]) upcoming.push(order[index + 2].term);
    prefetchAudio(upcoming, voice, 3);
  }, [order, index, voice]);

  const clearRecording = useCallback(() => {
    if (userAudioRef.current) {
      userAudioRef.current.pause();
      userAudioRef.current = null;
    }
    setPlayingUser(false);
    setComparing(false);
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
    setRecordedUrl(null);
  }, []);

  const stopRecordingStream = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setRecording(false);
  }, []);

  useEffect(() => {
    const seqTracker = seqRef;
    return () => {
      seqTracker.current++;
      stopActiveAudio();
      stopRecordingStream();
      clearRecording();
    };
  }, [stopRecordingStream, clearRecording]);

  useEffect(() => {
    seqRef.current++;
    stopActiveAudio();
    stopRecordingStream();
    clearRecording();
    setMicError(null);
    setAudioState("idle");
    setAudioSpeed(null);
  }, [index, effectiveTarget, stopRecordingStream, clearRecording]);

  async function playNative(slow = false): Promise<boolean> {
    if (!activeText) return false;
    const seq = ++seqRef.current;
    setAudioSpeed(slow ? "slow" : "normal");
    await speakWithPiper(activeText, voice, {
      rate: slow ? 0.72 : speechRate,
      onStateChange: (next) => {
        if (seqRef.current !== seq) return;
        setAudioState(next);
        if (next === "idle") setAudioSpeed(null);
      },
    });
    if (seqRef.current === seq) {
      setAudioState("idle");
      setAudioSpeed(null);
      return true;
    }
    return false;
  }

  async function startRecording() {
    setMicError(null);
    stopActiveAudio();
    clearRecording();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicError(t.vocab.shadowingMicUnsupported);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = pickRecorderMime();
      const rec = createSpeechMediaRecorder(stream, mimeType ? [mimeType] : undefined);
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType ?? "audio/webm" });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          recordedUrlRef.current = url;
          setRecordedUrl(url);
        }
        if (streamRef.current) {
          for (const track of streamRef.current.getTracks()) track.stop();
          streamRef.current = null;
        }
      };

      rec.start();
      setRecordSec(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          if (s >= 29) {
            stopRecordingStream();
            return 30;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setMicError(t.vocab.shadowingMicDenied);
    }
  }

  function playUserRecording(): Promise<void> {
    return new Promise((resolve) => {
      if (!recordedUrlRef.current) {
        resolve();
        return;
      }
      if (userAudioRef.current) {
        userAudioRef.current.pause();
      }
      const audio = new Audio(recordedUrlRef.current);
      userAudioRef.current = audio;
      setPlayingUser(true);
      const finish = () => {
        setPlayingUser(false);
        resolve();
      };
      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    });
  }

  async function handleCompare() {
    if (!recordedUrlRef.current) return;
    setComparing(true);
    const completed = await playNative(false);
    if (!completed) {
      setComparing(false);
      return;
    }
    await new Promise((r) => setTimeout(r, 350));
    await playUserRecording();
    setComparing(false);
  }

  function handleShuffle() {
    const next = shuffleItems(order, { avoidSameFirst: true, getKey: (c) => c.id });
    setOrder(next);
    setIndex(0);
  }

  if (!card) {
    return (
      <Card variation="outlined" padding="0">
        <div className="p-8 text-center text-sm text-vibe-sub">{t.vocab.noCardsYet}</div>
      </Card>
    );
  }

  const displayedIpa = getDisplayIpa(card, voice);

  return (
    <Card variation="outlined" padding="0">
      <div className="mx-auto max-w-2xl space-y-5 p-4 sm:p-6">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge size="small" variation="info">
              {index + 1} / {order.length}
            </Badge>
            <span className="text-xs font-semibold text-vibe-sub">
              {t.vocab.modeShadowingDesc}
            </span>
          </div>
          <button
            type="button"
            onClick={handleShuffle}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink sm:min-h-0"
          >
            <Shuffle className="h-3.5 w-3.5" />
            {t.vocab.shuffle}
          </button>
        </div>

        {/* Word vs Example toggle */}
        {card.exampleSentence && (
          <div className="mx-auto flex w-fit gap-1 rounded-xl border border-vibe-border bg-vibe-canvas p-1">
            <button
              type="button"
              onClick={() => setTarget("term")}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition sm:min-h-0 ${
                effectiveTarget === "term" ? "vibe-brand-bg" : "text-vibe-sub hover:text-vibe-ink"
              }`}
            >
              {t.vocab.shadowingWord}
            </button>
            <button
              type="button"
              onClick={() => setTarget("example")}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition sm:min-h-0 ${
                effectiveTarget === "example" ? "vibe-brand-bg" : "text-vibe-sub hover:text-vibe-ink"
              }`}
            >
              {t.vocab.shadowingExample}
            </button>
          </div>
        )}

        {/* Prompt Card */}
        <div className="rounded-2xl border border-vibe-border bg-vibe-canvas p-5 text-center sm:p-6">
          {effectiveTarget === "term" ? (
            <>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <h2 className="text-2xl font-extrabold text-vibe-ink sm:text-3xl">{card.term}</h2>
                {card.partOfSpeech && (
                  <span className="rounded-md bg-vibe-muted px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-vibe-sub">
                    {card.partOfSpeech}
                  </span>
                )}
              </div>
              {displayedIpa.value && (
                <div className="mt-1.5 font-mono text-sm text-vibe-sub">
                  {displayedIpa.variant} · {displayedIpa.value}
                </div>
              )}
              <p className="mt-3 text-sm text-vibe-sub">{card.definition}</p>
            </>
          ) : (
            <>
              <p className="text-lg font-bold leading-relaxed text-vibe-ink sm:text-xl">
                &ldquo;{card.exampleSentence}&rdquo;
              </p>
              {card.exampleTranslation && (
                <p className="mt-2 text-sm text-vibe-sub">{card.exampleTranslation}</p>
              )}
              <div className="mt-3 text-xs font-semibold text-vibe-dim">
                {card.term} — {card.definition}
              </div>
            </>
          )}
        </div>

        {micError && <Alert variation="error">{micError}</Alert>}

        {/* Step 1: Listen Native + Step 2: Record */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-vibe-border bg-vibe-surface p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-vibe-dim">
              1. {t.vocab.shadowingStepListen}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="small"
                variation="primary"
                isDisabled={recording || comparing}
                onClick={() => void playNative(false)}
                className="flex-1"
              >
                {audioState === "buffering" && audioSpeed === "normal" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : audioState === "playing" && audioSpeed === "normal" ? (
                  <AudioLines className="mr-1.5 h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <Volume2 className="mr-1.5 h-3.5 w-3.5" />
                )}
                {voice === "gb" ? "UK" : "US"}
              </Button>
              <Button
                size="small"
                isDisabled={recording || comparing}
                onClick={() => void playNative(true)}
                className="flex-1"
              >
                {audioState === "buffering" && audioSpeed === "slow" ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : audioState === "playing" && audioSpeed === "slow" ? (
                  <AudioLines className="mr-1.5 h-3.5 w-3.5 animate-pulse" />
                ) : (
                  <Turtle className="mr-1.5 h-3.5 w-3.5" />
                )}
                {t.vocab.slowAudio}
              </Button>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-vibe-border bg-vibe-surface p-3.5">
            <div className="text-xs font-bold uppercase tracking-wider text-vibe-dim">
              2. {t.vocab.shadowingStepRecord}
            </div>
            {recording ? (
              <Button size="small" variation="destructive" onClick={stopRecordingStream} isFullWidth>
                <Square className="mr-1.5 h-3.5 w-3.5 fill-current" />
                {t.vocab.shadowingStop} ({recordSec}s)
              </Button>
            ) : (
              <Button
                size="small"
                variation={recordedUrl ? undefined : "primary"}
                isDisabled={comparing}
                onClick={() => void startRecording()}
                isFullWidth
              >
                <Mic className="mr-1.5 h-3.5 w-3.5" />
                {recordedUrl ? t.vocab.shadowingReRecord : t.vocab.shadowingRecord}
              </Button>
            )}
          </div>
        </div>

        {/* Step 3: Compare Playback */}
        {recordedUrl && !recording && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-emerald-300/70 bg-emerald-50/70 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/30 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
              3. {t.vocab.shadowingStepCompare}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="small"
                isDisabled={comparing}
                onClick={() => void playUserRecording()}
              >
                <Play className="mr-1 h-3.5 w-3.5" />
                {playingUser ? t.vocab.playingAudio : t.vocab.shadowingMyVoice}
              </Button>
              <Button
                size="small"
                variation="primary"
                isLoading={comparing}
                onClick={() => void handleCompare()}
              >
                <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                {t.vocab.shadowingCompareBoth}
              </Button>
              <button
                type="button"
                onClick={clearRecording}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
                aria-label={t.common.reset}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="flex items-center justify-between border-t border-vibe-border pt-4">
          <Button
            size="small"
            isDisabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="mr-1 h-4 w-4" />
            {t.common.previous}
          </Button>
          <Button
            size="small"
            variation="primary"
            isDisabled={index >= order.length - 1}
            onClick={() => setIndex((i) => Math.min(order.length - 1, i + 1))}
          >
            {t.common.next}
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
