"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Sparkles,
} from "lucide-react";
import { EmptyState } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { createSpeechMediaRecorder } from "@/lib/media/compress";
import type { DictationDiffToken } from "@/lib/asr/segments";
import {
  prefetchAudio,
  speakWithPiper,
  stopActiveAudio,
  type AudioPlaybackState,
  type PiperVoice,
} from "@/lib/vocab/tts-client";
import { shuffleItems } from "@/lib/vocab/shuffle";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import type { StudyCard } from "@/lib/vocab/study-types";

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
  const [checkingPronunciation, setCheckingPronunciation] = useState(false);
  const [pronunciationError, setPronunciationError] = useState<string | null>(null);
  const [pronunciationResult, setPronunciationResult] = useState<{
    recognizedText: string;
    accuracy: number;
    matchedWords: number;
    totalExpectedWords: number;
    isPerfect: boolean;
    tokens: DictationDiffToken[];
  } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordSecRef = useRef(0);
  const startingMicRef = useRef(false);
  const userAudioRef = useRef<HTMLAudioElement | null>(null);
  const userAudioResolveRef = useRef<(() => void) | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  const recordedBlobRef = useRef<Blob | null>(null);
  const checkAbortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  const cardsKey = useMemo(() => cards.map((c) => c.id).join(","), [cards]);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const prevCardsKeyRef = useRef(cardsKey);
  useEffect(() => {
    if (prevCardsKeyRef.current === cardsKey) return;
    prevCardsKeyRef.current = cardsKey;
    setOrder(cardsRef.current);
    setIndex(0);
  }, [cardsKey]);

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

  const finishPriorUserAudio = useCallback(() => {
    if (userAudioRef.current) {
      userAudioRef.current.onended = null;
      userAudioRef.current.onerror = null;
      userAudioRef.current.pause();
      userAudioRef.current = null;
    }
    if (userAudioResolveRef.current) {
      const resolve = userAudioResolveRef.current;
      userAudioResolveRef.current = null;
      resolve();
    }
    setPlayingUser(false);
  }, []);

  const clearRecording = useCallback(() => {
    checkAbortRef.current?.abort();
    checkAbortRef.current = null;
    setCheckingPronunciation(false);
    finishPriorUserAudio();
    setComparing(false);
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
    recordedBlobRef.current = null;
    setRecordedUrl(null);
    setPronunciationResult(null);
    setPronunciationError(null);
  }, [finishPriorUserAudio]);

  const stopRecordingStream = useCallback((discard = false) => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const rec = recorderRef.current;
    if (rec) {
      if (discard) {
        rec.onstop = null;
      }
      if (rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {
          // ignore
        }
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
      stopRecordingStream(true);
      clearRecording();
    };
  }, [stopRecordingStream, clearRecording]);

  useEffect(() => {
    seqRef.current++;
    stopActiveAudio();
    stopRecordingStream(true);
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
    if (startingMicRef.current || recording) return;
    startingMicRef.current = true;
    const startSeq = ++seqRef.current;
    setMicError(null);
    stopActiveAudio();
    stopRecordingStream(true);
    clearRecording();
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      startingMicRef.current = false;
      setMicError(t.vocab.shadowingMicUnsupported);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (seqRef.current !== startSeq) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      const rec = createSpeechMediaRecorder(stream);
      const resolvedMime = rec.mimeType || "audio/webm";
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        if (streamRef.current === stream) {
          for (const track of stream.getTracks()) track.stop();
          streamRef.current = null;
        } else {
          for (const track of stream.getTracks()) track.stop();
        }
        if (seqRef.current !== startSeq) return;
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || resolvedMime });
        if (blob.size > 0) {
          if (recordedUrlRef.current) {
            URL.revokeObjectURL(recordedUrlRef.current);
          }
          const url = URL.createObjectURL(blob);
          recordedUrlRef.current = url;
          recordedBlobRef.current = blob;
          setRecordedUrl(url);
          setPronunciationResult(null);
          setPronunciationError(null);
        }
      };

      rec.start();
      recordSecRef.current = 0;
      setRecordSec(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        const nextSec = recordSecRef.current + 1;
        if (nextSec >= 30) {
          recordSecRef.current = 30;
          setRecordSec(30);
          stopRecordingStream(false);
          return;
        }
        recordSecRef.current = nextSec;
        setRecordSec(nextSec);
      }, 1000);
    } catch {
      if (seqRef.current === startSeq) {
        setMicError(t.vocab.shadowingMicDenied);
      }
    } finally {
      startingMicRef.current = false;
    }
  }

  function playUserRecording(): Promise<void> {
    finishPriorUserAudio();
    return new Promise((resolve) => {
      if (!recordedUrlRef.current) {
        resolve();
        return;
      }
      const audio = new Audio(recordedUrlRef.current);
      userAudioRef.current = audio;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (userAudioRef.current === audio) {
          userAudioRef.current = null;
        }
        if (userAudioResolveRef.current === finish) {
          userAudioResolveRef.current = null;
        }
        setPlayingUser(false);
        resolve();
      };
      userAudioResolveRef.current = finish;
      setPlayingUser(true);
      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    });
  }

  async function handleCompare() {
    if (comparing || !recordedUrlRef.current) return;
    setComparing(true);
    try {
      const completed = await playNative(false);
      const seqAfterNative = seqRef.current;
      if (!completed) return;
      await new Promise((r) => setTimeout(r, 350));
      if (seqRef.current !== seqAfterNative || !recordedUrlRef.current) return;
      await playUserRecording();
    } finally {
      setComparing(false);
    }
  }

  function resolveShadowingCheckError(code?: string, status?: number): string {
    switch (code) {
      case "ASR_UNAVAILABLE":
        return t.vocab.shadowingCheckUnavailable;
      case "RATE_LIMITED":
        return t.auth.errors.RATE_LIMITED;
      case "AUDIO_EMPTY":
        return t.vocab.shadowingNoSpeechDetected;
      case "AUDIO_TOO_LARGE":
      case "AUDIO_INVALID_TYPE":
      case "MISSING_TARGET_TEXT":
        return t.vocab.shadowingCheckFailed;
      default:
        if (status === 429) return t.auth.errors.RATE_LIMITED;
        if (status === 503 || status === 403) return t.vocab.shadowingCheckUnavailable;
        return t.vocab.shadowingCheckFailed;
    }
  }

  async function handleCheckPronunciation() {
    const blob = recordedBlobRef.current;
    if (!blob || !activeText) return;
    checkAbortRef.current?.abort();
    const controller = new AbortController();
    checkAbortRef.current = controller;
    const reqSeq = seqRef.current;
    setCheckingPronunciation(true);
    setPronunciationError(null);
    try {
      const mime = blob.type || "audio/webm";
      const ext = mime.includes("ogg") ? ".ogg" : mime.includes("mp4") ? ".m4a" : ".webm";
      const fd = new FormData();
      fd.append("audio", new File([blob], `shadowing${ext}`, { type: mime }));
      fd.append("targetText", activeText);
      const res = await fetch("/api/vocab/shadowing/check", {
        method: "POST",
        body: fd,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (seqRef.current !== reqSeq || controller.signal.aborted) return;
      if (!res.ok) {
        setPronunciationError(resolveShadowingCheckError(data?.code, res.status));
        return;
      }
      setPronunciationResult({
        recognizedText: String(data.recognizedText ?? ""),
        accuracy: Number(data.accuracy ?? 0),
        matchedWords: Number(data.matchedWords ?? 0),
        totalExpectedWords: Number(data.totalExpectedWords ?? 0),
        isPerfect: Boolean(data.isPerfect),
        tokens: Array.isArray(data.tokens) ? (data.tokens as DictationDiffToken[]) : [],
      });
    } catch (err) {
      if (controller.signal.aborted || (err as { name?: string })?.name === "AbortError") return;
      if (seqRef.current === reqSeq) {
        setPronunciationError(t.vocab.shadowingCheckFailed);
      }
    } finally {
      if (checkAbortRef.current === controller) {
        checkAbortRef.current = null;
      }
      if (seqRef.current === reqSeq) {
        setCheckingPronunciation(false);
      }
    }
  }

  function handleShuffle() {
    const next = shuffleItems(order, { avoidSameFirst: true, getKey: (c) => c.id });
    setOrder(next);
    setIndex(0);
  }

  if (!card) {
    return (
      <EmptyState
        icon={<Mic className="h-6 w-6" />}
        title={t.vocab.noCardsTitle}
        description={t.vocab.noCardsYet}
      />
    );
  }

  const displayedIpa = getDisplayIpa(card, voice);

  return (
    <Card variation="outlined" padding="1.5rem">
      <div className="mx-auto max-w-2xl space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge size="small" variation="info" className="font-mono font-tabular">
              {index + 1} / {order.length}
            </Badge>
            <span className="text-xs font-semibold text-vibe-sub">
              {t.vocab.modeShadowingDesc}
            </span>
          </div>
          <button
            type="button"
            onClick={handleShuffle}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <Shuffle className="h-3.5 w-3.5" />
            {t.vocab.shuffle}
          </button>
        </div>

        {/* Word vs Example toggle */}
        {card.exampleSentence && (
          <div className="flex justify-center">
            <div className="vibe-segmented" role="group" aria-label={t.vocab.modeShadowing}>
              <button
                type="button"
                aria-pressed={effectiveTarget === "term"}
                onClick={() => setTarget("term")}
                className={`vibe-segmented-btn ${
                  effectiveTarget === "term" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {t.vocab.shadowingWord}
              </button>
              <button
                type="button"
                aria-pressed={effectiveTarget === "example"}
                onClick={() => setTarget("example")}
                className={`vibe-segmented-btn ${
                  effectiveTarget === "example" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {t.vocab.shadowingExample}
              </button>
            </div>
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
                {`${t.vocab.listen} (${voice === "gb" ? "UK" : "US"})`}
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
              <Button size="small" variation="destructive" onClick={() => stopRecordingStream(false)} isFullWidth>
                <Square className="mr-1.5 h-3.5 w-3.5 fill-current" />
                <span className="font-tabular">
                  {t.vocab.shadowingStop} ({recordSec}s)
                </span>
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
              <Button
                size="small"
                isDisabled={comparing || checkingPronunciation}
                onClick={() => void handleCheckPronunciation()}
              >
                {checkingPronunciation ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                )}
                {checkingPronunciation ? t.vocab.shadowingChecking : t.vocab.shadowingCheckBtn}
              </Button>
              <button
                type="button"
                onClick={clearRecording}
                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                aria-label={t.vocab.shadowingClearRecording}
                title={t.vocab.shadowingClearRecording}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {pronunciationError && !recording && (
          <Alert variation="warning">{pronunciationError}</Alert>
        )}

        {pronunciationResult && !recording && (
          <div className="space-y-2.5 rounded-xl border border-vibe-border bg-vibe-canvas p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-vibe-dim">
                {t.vocab.shadowingResultHeading}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono font-tabular text-xs font-extrabold ${
                  pronunciationResult.accuracy >= 85
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : pronunciationResult.accuracy >= 60
                      ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                      : "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                }`}
              >
                {pronunciationResult.accuracy}% ({pronunciationResult.matchedWords}/
                {pronunciationResult.totalExpectedWords})
              </span>
            </div>

            {pronunciationResult.recognizedText ? (
              <>
                <div className="flex flex-wrap gap-1.5 text-sm">
                  {pronunciationResult.tokens.map((tok, ti) => (
                    <span
                      key={`${ti}-${tok.text}`}
                      className={`rounded-md px-2 py-0.5 font-medium ${
                        tok.status === "correct"
                          ? "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : tok.status === "missing"
                            ? "border border-dashed border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                            : "bg-vibe-muted text-vibe-dim line-through"
                      }`}
                    >
                      {tok.text}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-vibe-sub">
                  {t.vocab.shadowingHeardPrefix}:{" "}
                  <span className="font-medium text-vibe-ink">
                    &ldquo;{pronunciationResult.recognizedText}&rdquo;
                  </span>
                </p>
              </>
            ) : (
              <p className="text-xs text-vibe-sub">{t.vocab.shadowingNoSpeechDetected}</p>
            )}
          </div>
        )}

        {/* Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
          <Button
            size="small"
            isDisabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="mr-1 h-3.5 w-3.5" />
            {t.common.previous}
          </Button>
          <Button
            size="small"
            variation="primary"
            isDisabled={index >= order.length - 1}
            onClick={() => setIndex((i) => Math.min(order.length - 1, i + 1))}
          >
            {t.common.next}
            <ChevronRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </Card>
  );
}
