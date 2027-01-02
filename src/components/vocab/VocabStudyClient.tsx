"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Alert, Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import {
  ArrowLeft,
  Volume2,
  AudioLines,
  Loader2,
  Turtle,
  Bell,
  BellOff,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Trophy,
  Layers,
  Brain,
  Grid2x2,
  Headphones,
  Mic,
  PenLine,
  Radio,
  Shuffle,
  Sparkles,
  Undo2,
  Lightbulb,
} from "lucide-react";
import { EmptyState } from "@/components/ui";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  prefetchAudio,
  speakWithPiper,
  stopActiveAudio,
  type AudioPlaybackState,
  type PiperVoice,
} from "@/lib/vocab/tts-client";
import { shuffleItems } from "@/lib/vocab/shuffle";
import { PronunciationPlayer } from "@/components/vocab/PronunciationPlayer";

const ShadowingModePanel = dynamic(
  () => import("@/components/vocab/ShadowingModePanel").then((m) => m.ShadowingModePanel),
  { ssr: false, loading: () => <div className="vibe-skeleton h-64 w-full" /> },
);
const AudioLoopPanel = dynamic(
  () => import("@/components/vocab/AudioLoopPanel").then((m) => m.AudioLoopPanel),
  { ssr: false, loading: () => <div className="vibe-skeleton h-64 w-full" /> },
);
import { playFeedbackSfx } from "@/lib/vocab/sfx";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import { buildClozePrompt } from "@/lib/vocab/cloze";
import {
  chooseLearnFormat,
  computeLearnRating,
  formatReviewInterval,
  maskTermInDefinition,
  type LearnFormat,
} from "@/lib/vocab/learn-srs";
import { canonicalizeSpelling, normalizeTextAnswer } from "@/lib/ielts/answer-grader";
import { scoreDictationAnswer, type DictationScoreResult } from "@/lib/asr/segments";
import type { StudyCard, StudyMode } from "@/lib/vocab/study-types";

export type { StudyCard, StudyMode };

const MatchStopwatch = memo(function MatchStopwatch({
  active,
  frozenMs,
  roundId,
  getElapsedMs,
}: {
  active: boolean;
  frozenMs: number | null;
  roundId: number;
  getElapsedMs: () => number;
}) {
  const [displayMs, setDisplayMs] = useState(0);

  useEffect(() => {
    if (frozenMs != null) {
      setDisplayMs(frozenMs);
      return;
    }
    if (!active) {
      setDisplayMs(getElapsedMs());
      return;
    }
    setDisplayMs(getElapsedMs());
    const tick = setInterval(() => {
      if (document.visibilityState === "visible") {
        setDisplayMs(getElapsedMs());
      }
    }, 100);
    const onVis = () => {
      setDisplayMs(getElapsedMs());
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [active, frozenMs, roundId, getElapsedMs]);

  const ms = frozenMs ?? displayMs;
  return (
    <span className="font-mono font-tabular text-lg font-extrabold text-vibe-brand">
      {(ms / 1000).toFixed(1)}s
    </span>
  );
});

function shuffle<T>(items: T[]): T[] {
  return shuffleItems(items);
}

function deterministicHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeHintWord(word: string): string {
  const cleaned = word.toLowerCase().replace(/[^a-z0-9']/g, "");
  return cleaned || word.toLowerCase();
}

function buildSmartHintPrefix(targetSentence: string, currentInput: string): {
  nextInput: string;
  revealedCount: number;
} | null {
  const targetWords = targetSentence.split(/\s+/).filter(Boolean);
  if (targetWords.length === 0) return null;
  const typedWords = currentInput.trim() ? currentInput.trim().split(/\s+/) : [];
  let firstMismatch = 0;
  while (
    firstMismatch < targetWords.length &&
    firstMismatch < typedWords.length &&
    normalizeHintWord(typedWords[firstMismatch]) === normalizeHintWord(targetWords[firstMismatch])
  ) {
    firstMismatch++;
  }
  if (firstMismatch >= targetWords.length) {
    return null;
  }
  const revealedCount = firstMismatch + 1;
  const nextInput =
    targetWords.slice(0, revealedCount).join(" ") +
    (revealedCount < targetWords.length ? " " : "");
  return { nextInput, revealedCount };
}

function normalizeMatchText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      'input, textarea, select, button, a, [contenteditable="true"], [role="tab"], [role="menuitem"]',
    ),
  );
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function hasOpenDialog(): boolean {
  return typeof document !== "undefined" && Boolean(document.querySelector('[role="dialog"]'));
}

function localizeFsrsPreview(raw: string | undefined, locale: "en" | "vi"): string {
  if (!raw) return "—";
  const trimmed = raw.trim();
  if (locale === "vi") {
    const m = /^(\d+(?:\.\d+)?)(mo|m|h|d|y)$/.exec(trimmed);
    if (!m) return raw;
    const [, num, unit] = m;
    switch (unit) {
      case "m":
        return `${num} phút`;
      case "h":
        return `${num} giờ`;
      case "d":
        return `${num} ngày`;
      case "mo":
        return `${num} tháng`;
      case "y":
        return `${num} năm`;
      default:
        return raw;
    }
  }
  const mVi = /^(\d+(?:\.\d+)?)\s+(phút|giờ|ngày|tháng|năm)$/.exec(trimmed);
  if (!mVi) return raw;
  const [, num, unit] = mVi;
  switch (unit) {
    case "phút":
      return `${num}m`;
    case "giờ":
      return `${num}h`;
    case "ngày":
      return `${num}d`;
    case "tháng":
      return `${num}mo`;
    case "năm":
      return `${num}y`;
    default:
      return raw;
  }
}

export function VocabStudyClient({
  deckId,
  isCrossDeck = false,
  deckTitle,
  backHref,
  initialMode,
  initialVoice,
  hasExplicitVoice = false,
  includeAllInQueue = false,
  emptyReason = "no-cards",
  cards,
  newCardsPerDay = 15,
  newReviewedToday = 0,
  bestMatchMs,
  bestDictationAcc,
}: {
  deckId: string;
  isCrossDeck?: boolean;
  deckTitle: string;
  backHref?: string;
  initialMode: StudyMode;
  initialVoice: PiperVoice;
  hasExplicitVoice?: boolean;
  includeAllInQueue?: boolean;
  emptyReason?: "no-cards" | "no-due" | "no-hard";
  cards: StudyCard[];
  newCardsPerDay?: number;
  newReviewedToday?: number;
  bestMatchMs: number | null;
  bestDictationAcc: number | null;
}) {
  const { t, locale } = useLocale();
  const [mode, setMode] = useState<StudyMode>(initialMode);
  const [voice, setVoice] = useState<PiperVoice>(initialVoice);
  const [speechRate, setSpeechRate] = useState<number>(1);
  const [reverseCard, setReverseCard] = useState(false);
  const [audioState, setAudioState] = useState<AudioPlaybackState>("idle");
  const [audioSpeed, setAudioSpeed] = useState<"normal" | "slow" | null>(null);
  const [audioTarget, setAudioTarget] = useState<"term" | "example" | null>(null);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const audioCallIdRef = useRef(0);

  const playerLabels = useMemo(
    () => ({
      listen: t.vocab.listen,
      slow: t.vocab.slowAudio,
      loading: t.vocab.loadingAudio,
      playing: t.vocab.playingAudio,
      listenSlowAria: t.vocab.listenSlow,
    }),
    [t.vocab.listen, t.vocab.slowAudio, t.vocab.loadingAudio, t.vocab.playingAudio, t.vocab.listenSlow],
  );

  useEffect(() => {
    try {
      const savedSfx = localStorage.getItem("vibelms-vocab-sfx");
      if (savedSfx === "0" || savedSfx === "false") setSfxEnabled(false);
      if (!hasExplicitVoice) {
        const savedVoice = localStorage.getItem("vibelms-vocab-voice");
        if (savedVoice === "gb" || savedVoice === "us") setVoice(savedVoice);
      }
      const savedRate = localStorage.getItem("vibelms-vocab-rate");
      if (savedRate === "0.75") setSpeechRate(0.75);
      else if (savedRate === "1") setSpeechRate(1);
    } catch {
      // ignore storage errors
    }
  }, [hasExplicitVoice]);

  const updateVoice = useCallback((nextVoice: PiperVoice) => {
    setVoice(nextVoice);
    try {
      localStorage.setItem("vibelms-vocab-voice", nextVoice);
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateSpeechRate = useCallback((nextRate: number) => {
    setSpeechRate(nextRate);
    try {
      localStorage.setItem("vibelms-vocab-rate", String(nextRate));
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSfx = useCallback(() => {
    setSfxEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("vibelms-vocab-sfx", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const cancelAllAudio = useCallback(() => {
    audioCallIdRef.current += 1;
    stopActiveAudio();
    setAudioState("idle");
    setAudioSpeed(null);
    setAudioTarget(null);
  }, []);

  useEffect(() => () => cancelAllAudio(), [cancelAllAudio]);

  const playAudio = useCallback(
    async (
      text: string,
      rateOverride?: number,
      delayPlaybackMs = 0,
      target: "term" | "example" = "term",
    ) => {
      const effectiveRate = rateOverride ?? speechRate;
      const speedKind: "normal" | "slow" = effectiveRate < 0.9 ? "slow" : "normal";
      const callId = ++audioCallIdRef.current;
      setAudioSpeed(speedKind);
      setAudioTarget(target);
      await speakWithPiper(text, voice, {
        rate: effectiveRate,
        delayPlaybackMs,
        onStateChange: (nextState) => {
          if (audioCallIdRef.current !== callId) return;
          setAudioState(nextState);
          if (nextState === "idle") {
            setAudioSpeed(null);
            setAudioTarget(null);
          }
        },
      });
      if (audioCallIdRef.current === callId) {
        setAudioState("idle");
        setAudioSpeed(null);
        setAudioTarget(null);
      }
    },
    [voice, speechRate],
  );

  const scheduleAudio = useCallback(
    (text: string, delayMs = 220) => {
      void playAudio(text, speechRate, delayMs, "term");
    },
    [playAudio, speechRate],
  );

  // ================= FLASHCARDS (FSRS-7) =================
  const remainingNewQuota = Math.max(0, newCardsPerDay - newReviewedToday);
  const dueReviewCards = useMemo(() => cards.filter((c) => c.reps > 0 && c.isDue), [cards]);
  const allNewCards = useMemo(() => cards.filter((c) => c.reps === 0), [cards]);
  const cappedNewCards = useMemo(() => allNewCards.slice(0, remainingNewQuota), [allNewCards, remainingNewQuota]);

  const initialQueue = useMemo(() => {
    if (includeAllInQueue) return cards;
    return [...dueReviewCards, ...cappedNewCards];
  }, [includeAllInQueue, dueReviewCards, cappedNewCards, cards]);

  const cardsIdentityKey = useMemo(
    () => `${deckId}:${initialMode}:${includeAllInQueue ? "all" : "due"}:${cards.map((c) => c.id).join(",")}`,
    [deckId, initialMode, includeAllInQueue, cards],
  );
  const [queue, setQueue] = useState<StudyCard[]>(initialQueue);
  const [learnQueue, setLearnQueue] = useState<StudyCard[]>(initialQueue);
  const [cardProgressMap, setCardProgressMap] = useState<
    Record<string, { reps: number; previews: Record<string, string> }>
  >({});
  const skippedNewCards = useMemo(() => {
    if (includeAllInQueue) return [];
    return allNewCards
      .slice(remainingNewQuota)
      .filter((c) => !cardProgressMap[c.id]);
  }, [includeAllInQueue, allNewCards, remainingNewQuota, cardProgressMap]);
  const [missedIds, setMissedIds] = useState<Set<string>>(() => new Set());
  const [newIntroducedInSession, setNewIntroducedInSession] = useState(0);
  const [lastReview, setLastReview] = useState<{
    card: StudyCard;
    rating: 1 | 2 | 3 | 4;
    logId: string;
    hadPreviousProgress: boolean;
    prevCardProgress: { reps: number; previews: Record<string, string> } | null;
    wasMissedBefore: boolean;
  } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [studyError, setStudyError] = useState<string | null>(null);
  const cardStartRef = useRef<number>(Date.now());
  const rawCurrentCard = queue[0] ?? null;
  const currentCard = useMemo(() => {
    if (!rawCurrentCard) return null;
    const ov = cardProgressMap[rawCurrentCard.id];
    if (!ov) return rawCurrentCard;
    return { ...rawCurrentCard, reps: ov.reps, previews: ov.previews };
  }, [rawCurrentCard, cardProgressMap]);

  const submitRating = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!currentCard || ratingBusy) return;
      setRatingBusy(true);
      setStudyError(null);
      const responseMs = Math.min(600_000, Math.max(0, Date.now() - cardStartRef.current));
      try {
        const targetDeck = currentCard.deckId ?? deckId;
        const res = await fetch(`/api/vocab/decks/${targetDeck}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cardId: currentCard.id, rating, responseMs }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStudyError(typeof data?.error === "string" ? data.error : t.vocab.reviewSaveFailed);
          return;
        }
        const hadPrev = Boolean(data.previousProgress);
        const prevCardProgress = cardProgressMap[currentCard.id] ?? null;
        const wasMissedBefore = missedIds.has(currentCard.id);
        if (typeof data.logId === "string" && data.logId.length > 0) {
          setLastReview({
            card: currentCard,
            rating,
            logId: data.logId,
            hadPreviousProgress: hadPrev,
            prevCardProgress,
            wasMissedBefore,
          });
        } else {
          setLastReview(null);
        }
        if (currentCard.reps === 0 && !hadPrev) {
          setNewIntroducedInSession((n) => n + 1);
        }
        setCardProgressMap((prev) => ({
          ...prev,
          [currentCard.id]: {
            reps: data.progress?.reps ?? Math.max(1, currentCard.reps + 1),
            previews:
              (data.previews as Record<string, string> | undefined) ??
              prev[currentCard.id]?.previews ??
              currentCard.previews,
          },
        }));
        cancelAllAudio();
        setReviewedCount((n) => n + 1);
        setFlipped(false);
        setQueue((prev) => {
          const rest = prev.slice(1);
          // Re-queue forgotten cards within the same session!
          if (rating === 1) {
            return [...rest, currentCard];
          }
          return rest;
        });
        setLearnQueue((prev) => {
          const without = prev.filter((c) => c.id !== currentCard.id);
          return rating === 1 ? [...without, currentCard] : without;
        });
        setMissedIds((prev) => {
          const next = new Set(prev);
          if (rating === 1) next.add(currentCard.id);
          else next.delete(currentCard.id);
          return next;
        });
        setLearnSnapshot((prev) => (prev?.card.id === currentCard.id ? null : prev));
        cardStartRef.current = Date.now();
      } catch {
        setStudyError(t.vocab.reviewSaveFailed);
      } finally {
        setRatingBusy(false);
      }
    },
    [
      currentCard,
      deckId,
      ratingBusy,
      cardProgressMap,
      missedIds,
      cancelAllAudio,
      t.vocab.reviewSaveFailed,
    ],
  );

  const undoLastRating = useCallback(async () => {
    if (!lastReview || ratingBusy) return;
    setRatingBusy(true);
    setStudyError(null);
    try {
      const targetDeck = lastReview.card.deckId ?? deckId;
      const res = await fetch(`/api/vocab/decks/${targetDeck}/review/undo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: lastReview.card.id,
          logId: lastReview.logId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStudyError(typeof data?.error === "string" ? data.error : t.vocab.undoFailed);
        return;
      }
      cancelAllAudio();
      setQueue((prev) => {
        const withoutRequeued =
          lastReview.rating === 1 ? prev.filter((c) => c.id !== lastReview.card.id) : prev;
        return [lastReview.card, ...withoutRequeued];
      });
      setLearnQueue((prev) => {
        const without = prev.filter((c) => c.id !== lastReview.card.id);
        return [lastReview.card, ...without];
      });
      setCardProgressMap((prev) => {
        const next = { ...prev };
        if (lastReview.prevCardProgress) {
          next[lastReview.card.id] = lastReview.prevCardProgress;
        } else {
          delete next[lastReview.card.id];
        }
        return next;
      });
      setMissedIds((prev) => {
        const next = new Set(prev);
        if (lastReview.wasMissedBefore) next.add(lastReview.card.id);
        else next.delete(lastReview.card.id);
        return next;
      });
      if (lastReview.card.reps === 0 && !lastReview.hadPreviousProgress) {
        setNewIntroducedInSession((n) => Math.max(0, n - 1));
      }
      setReviewedCount((n) => Math.max(0, n - 1));
      setFlipped(true);
      setLastReview(null);
      cardStartRef.current = Date.now();
    } catch {
      setStudyError(t.vocab.undoFailed);
    } finally {
      setRatingBusy(false);
    }
  }, [lastReview, deckId, ratingBusy, cancelAllAudio, t.vocab.undoFailed]);

  useEffect(() => {
    if (mode !== "flashcards") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.repeat || hasOpenDialog()) return;
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "z"
      ) {
        if (isTextEditingTarget(e.target)) return;
        e.preventDefault();
        undoLastRating();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isInteractiveTarget(e.target)) return;
      if (!currentCard) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key.toLowerCase() === "a") {
        playAudio(currentCard.term, undefined, 0, "term");
      } else if (e.key.toLowerCase() === "s") {
        playAudio(currentCard.term, 0.72, 0, "term");
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        submitRating(Number(e.key) as 1 | 2 | 3 | 4);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, currentCard, flipped, playAudio, submitRating, undoLastRating]);

  // ================= LEARN MODE (ADAPTIVE MCQ + TYPED RECALL + EXAMPLE TYPING + AUTO SRS) =================
  const [learnCorrect, setLearnCorrect] = useState(0);
  const [learnAttempts, setLearnAttempts] = useState(0);
  const [learnAnswer, setLearnAnswer] = useState("");
  const [learnHintWords, setLearnHintWords] = useState(0);
  const [learnFormatOverride, setLearnFormatOverride] = useState<LearnFormat | null>(null);
  const [learnSnapshot, setLearnSnapshot] = useState<{
    card: StudyCard;
    format: LearnFormat;
    ok: boolean;
    expected: string;
    chosenId: string | null;
    nextLabel: string | null;
    exampleDiff?: DictationScoreResult | null;
  } | null>(null);
  const [inlineExampleOpen, setInlineExampleOpen] = useState(false);
  const [inlineExampleInput, setInlineExampleInput] = useState("");
  const [inlineExampleHintWords, setInlineExampleHintWords] = useState(0);
  const [inlineExampleDiff, setInlineExampleDiff] = useState<DictationScoreResult | null>(null);
  const learnStartRef = useRef<number>(Date.now());

  const rawLearnCard = learnQueue[0] ?? null;
  const currentLearnCard = useMemo(() => {
    if (!rawLearnCard) return null;
    const ov = cardProgressMap[rawLearnCard.id];
    if (!ov) return rawLearnCard;
    return { ...rawLearnCard, reps: ov.reps, previews: ov.previews };
  }, [rawLearnCard, cardProgressMap]);

  useEffect(() => {
    if (mode === "learn" && !learnSnapshot) {
      learnStartRef.current = Date.now();
    }
  }, [mode, rawLearnCard?.id, learnSnapshot]);

  const activeLearnCard = learnSnapshot ? learnSnapshot.card : currentLearnCard;
  const activeLearnHasExample = Boolean(activeLearnCard?.exampleSentence?.trim());
  const learnOptions = useMemo(() => {
    if (!activeLearnCard) return [];
    const activeNormTerm = normalizeMatchText(activeLearnCard.term);
    const activeNormDef = normalizeMatchText(activeLearnCard.definition);
    const seenTerms = new Set<string>([activeNormTerm]);
    const candidates = cards
      .filter((c) => {
        if (c.id === activeLearnCard.id) return false;
        const normTerm = normalizeMatchText(c.term);
        const normDef = normalizeMatchText(c.definition);
        if (!normTerm || normTerm === activeNormTerm) return false;
        if (activeNormDef && normDef === activeNormDef) return false;
        return true;
      })
      .sort(
        (a, b) =>
          deterministicHash(`dist:${activeLearnCard.id}:${a.id}`) -
          deterministicHash(`dist:${activeLearnCard.id}:${b.id}`),
      );
    const distractors: StudyCard[] = [];
    for (const cand of candidates) {
      const normTerm = normalizeMatchText(cand.term);
      if (seenTerms.has(normTerm)) continue;
      seenTerms.add(normTerm);
      distractors.push(cand);
      if (distractors.length === 3) break;
    }
    return [activeLearnCard, ...distractors].sort(
      (a, b) =>
        deterministicHash(`opt:${activeLearnCard.id}:${a.id}`) -
        deterministicHash(`opt:${activeLearnCard.id}:${b.id}`),
    );
  }, [activeLearnCard, cards]);

  const canUseLearnMcq = learnOptions.length >= 2;
  const recommendedLearnFormat: LearnFormat = activeLearnCard
    ? chooseLearnFormat(
        activeLearnCard.reps,
        missedIds.has(activeLearnCard.id),
        canUseLearnMcq ? learnOptions.length : 1,
        { definition: activeLearnCard.definition },
      )
    : "mcq";
  const resolvedOverride: LearnFormat | null =
    learnFormatOverride === "example" && !activeLearnHasExample
      ? "typed"
      : learnFormatOverride === "mcq" && !canUseLearnMcq
        ? "typed"
        : learnFormatOverride;
  const activeLearnFormat: LearnFormat = learnSnapshot
    ? learnSnapshot.format
    : (resolvedOverride ?? recommendedLearnFormat);
  const learnIsTyped = activeLearnFormat === "typed";
  const learnIsExample = activeLearnFormat === "example";
  const maskedLearnPrompt = useMemo(() => {
    if (!activeLearnCard) return { text: "", masked: false };
    if (learnSnapshot) return { text: activeLearnCard.definition, masked: false };
    return maskTermInDefinition(activeLearnCard.definition, activeLearnCard.term);
  }, [activeLearnCard, learnSnapshot]);

  const checkLearn = useCallback(
    async (choice?: string) => {
      if (!currentLearnCard || learnSnapshot || ratingBusy) return;
      const card = currentLearnCard;
      const rawFormat: LearnFormat =
        learnFormatOverride ??
        chooseLearnFormat(
          card.reps,
          missedIds.has(card.id),
          canUseLearnMcq ? learnOptions.length : 1,
          { definition: card.definition },
        );
      const format: LearnFormat =
        rawFormat === "example" && !card.exampleSentence?.trim()
          ? "typed"
          : rawFormat === "mcq" && !canUseLearnMcq
            ? "typed"
            : rawFormat;
      if ((format === "typed" || format === "example") && !learnAnswer.trim()) {
        return;
      }
      const responseMs = Math.min(600_000, Math.max(0, Date.now() - learnStartRef.current));

      let ok = false;
      let exampleDiff: DictationScoreResult | null = null;
      if (format === "example" && card.exampleSentence?.trim()) {
        exampleDiff = scoreDictationAnswer(card.exampleSentence, learnAnswer);
        ok = learnAnswer.trim().length > 0 && exampleDiff.accuracy >= 85;
      } else if (format === "typed") {
        const a = canonicalizeSpelling(normalizeTextAnswer(learnAnswer));
        const expected = canonicalizeSpelling(normalizeTextAnswer(card.term));
        ok = a.length > 0 && a === expected;
      } else {
        const pickedCard =
          choice != null
            ? learnOptions.find((o) => o.id === choice) ??
              cards.find((c) => c.id === choice)
            : undefined;
        const normCardDef = normalizeMatchText(card.definition);
        ok = Boolean(
          choice === card.id ||
            (pickedCard &&
              (normalizeMatchText(pickedCard.term) === normalizeMatchText(card.term) ||
                (normCardDef.length > 0 &&
                  normalizeMatchText(pickedCard.definition) === normCardDef))),
        );
      }

      const rating = computeLearnRating({
        correct: ok,
        format,
        responseMs,
        reps: card.reps,
      });

      setRatingBusy(true);
      setStudyError(null);

      try {
        const targetDeck = card.deckId ?? deckId;
        const res = await fetch(`/api/vocab/decks/${targetDeck}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cardId: card.id, rating, responseMs }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStudyError(typeof data?.error === "string" ? data.error : t.vocab.reviewSaveFailed);
          return;
        }
        setLastReview(null);
        setLearnAttempts((n) => n + 1);
        if (ok) setLearnCorrect((n) => n + 1);
        setReviewedCount((n) => n + 1);
        if (card.reps === 0 && !data.previousProgress) {
          setNewIntroducedInSession((n) => n + 1);
        }
        setCardProgressMap((prev) => ({
          ...prev,
          [card.id]: {
            reps: data.progress?.reps ?? Math.max(1, card.reps + 1),
            previews:
              (data.previews as Record<string, string> | undefined) ??
              prev[card.id]?.previews ??
              card.previews,
          },
        }));
        const intervalText =
          ok && data.progress?.dueAt ? formatReviewInterval(data.progress.dueAt, locale) : null;
        setLearnSnapshot({
          card,
          format,
          ok,
          expected: format === "example" && card.exampleSentence ? card.exampleSentence : card.term,
          chosenId: choice ?? null,
          nextLabel: ok
            ? intervalText
              ? `${t.vocab.nextReviewLabel}: ${intervalText}`
              : null
            : t.vocab.retryLater,
          exampleDiff,
        });
        setInlineExampleOpen(false);
        setInlineExampleInput("");
        setInlineExampleHintWords(0);
        setInlineExampleDiff(null);
        setLearnQueue((prev) => {
          const idx = prev.findIndex((c) => c.id === card.id);
          const rest = idx >= 0 ? [...prev.slice(0, idx), ...prev.slice(idx + 1)] : prev;
          return ok ? rest : [...rest, card];
        });
        setQueue((prev) => {
          const without = prev.filter((c) => c.id !== card.id);
          return ok ? without : [...without, card];
        });
        setFlipped(false);
        setMissedIds((prev) => {
          const next = new Set(prev);
          if (ok) next.delete(card.id);
          else next.add(card.id);
          return next;
        });
        playFeedbackSfx(ok ? "correct" : "wrong", sfxEnabled);
        scheduleAudio(
          format === "example" && card.exampleSentence ? card.exampleSentence : card.term,
          sfxEnabled ? 220 : 0,
        );
      } catch {
        setStudyError(t.vocab.reviewSaveFailed);
      } finally {
        setRatingBusy(false);
      }
    },
    [
      currentLearnCard,
      learnSnapshot,
      ratingBusy,
      learnFormatOverride,
      missedIds,
      canUseLearnMcq,
      learnOptions,
      cards,
      learnAnswer,
      deckId,
      sfxEnabled,
      scheduleAudio,
      locale,
      t.vocab.retryLater,
      t.vocab.nextReviewLabel,
      t.vocab.reviewSaveFailed,
    ],
  );

  const nextLearn = useCallback(() => {
    cancelAllAudio();
    setLearnSnapshot(null);
    setLearnAnswer("");
    setLearnHintWords(0);
    setInlineExampleOpen(false);
    setInlineExampleInput("");
    setInlineExampleHintWords(0);
    setInlineExampleDiff(null);
    setLearnFormatOverride(null);
    learnStartRef.current = Date.now();
  }, [cancelAllAudio]);

  const applyLearnExampleHint = useCallback(() => {
    const target = activeLearnCard?.exampleSentence?.trim();
    if (!target) return;
    const hint = buildSmartHintPrefix(target, learnAnswer);
    if (!hint) return;
    setLearnHintWords(Math.max(learnHintWords + 1, hint.revealedCount));
    setLearnAnswer(hint.nextInput);
  }, [activeLearnCard?.exampleSentence, learnHintWords, learnAnswer]);

  const checkInlineExample = useCallback(() => {
    const target = learnSnapshot?.card.exampleSentence?.trim();
    if (!target || !inlineExampleInput.trim()) return;
    const diff = scoreDictationAnswer(target, inlineExampleInput);
    setInlineExampleDiff(diff);
    playFeedbackSfx(diff.accuracy >= 85 ? "correct" : "wrong", sfxEnabled);
  }, [learnSnapshot?.card.exampleSentence, inlineExampleInput, sfxEnabled]);

  const applyInlineExampleHint = useCallback(() => {
    const target = learnSnapshot?.card.exampleSentence?.trim();
    if (!target) return;
    const hint = buildSmartHintPrefix(target, inlineExampleInput);
    if (!hint) return;
    setInlineExampleHintWords(Math.max(inlineExampleHintWords + 1, hint.revealedCount));
    setInlineExampleInput(hint.nextInput);
    if (inlineExampleDiff) setInlineExampleDiff(null);
  }, [learnSnapshot?.card.exampleSentence, inlineExampleHintWords, inlineExampleInput, inlineExampleDiff]);

  useEffect(() => {
    if (mode !== "learn" || !learnSnapshot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.repeat || hasOpenDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isInteractiveTarget(e.target)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        nextLearn();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, learnSnapshot, nextLearn]);

  const shuffleFlashcardQueue = useCallback(() => {
    cancelAllAudio();
    setQueue((prev) => shuffleItems(prev, { avoidSameFirst: true, getKey: (c) => c.id }));
    setFlipped(false);
    cardStartRef.current = Date.now();
  }, [cancelAllAudio]);

  const shuffleLearnQueue = useCallback(() => {
    cancelAllAudio();
    setLearnQueue((prev) => shuffleItems(prev, { avoidSameFirst: true, getKey: (c) => c.id }));
    setLearnSnapshot(null);
    setLearnAnswer("");
    setLearnHintWords(0);
    setInlineExampleOpen(false);
    setInlineExampleInput("");
    setInlineExampleHintWords(0);
    setInlineExampleDiff(null);
    learnStartRef.current = Date.now();
  }, [cancelAllAudio]);

  const restartFullQueue = useCallback(() => {
    cancelAllAudio();
    setQueue(shuffle(cards));
    setFlipped(false);
    setLastReview(null);
    cardStartRef.current = Date.now();
  }, [cards, cancelAllAudio]);

  const restartLearnQueue = useCallback(() => {
    cancelAllAudio();
    setLearnQueue(shuffle(cards));
    setMissedIds(new Set());
    setLearnSnapshot(null);
    setLearnAnswer("");
    setLearnFormatOverride(null);
    setLearnCorrect(0);
    setLearnAttempts(0);
    learnStartRef.current = Date.now();
  }, [cards, cancelAllAudio]);

  // ================= MATCH GAME (Timed Pairs) =================
  interface MatchTile {
    key: string;
    cardId: string;
    kind: "term" | "def";
    text: string;
  }
  const [matchTiles, setMatchTiles] = useState<MatchTile[]>([]);
  const [selectedTile, setSelectedTile] = useState<string | null>(null);
  const [matchedTileKeys, setMatchedTileKeys] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<string[]>([]);
  const [matchFeedback, setMatchFeedback] = useState<{ ok: boolean; label: string } | null>(null);
  const matchFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrongPairTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [matchDoneMs, setMatchDoneMs] = useState<number | null>(null);
  const [matchRoundId, setMatchRoundId] = useState(0);
  const [localBestMs, setLocalBestMs] = useState<number | null>(bestMatchMs);
  const matchAccumMsRef = useRef<number>(0);
  const matchResumedAtRef = useRef<number | null>(null);
  const cardByIdMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const getMatchElapsedMs = useCallback(() => {
    return (
      matchAccumMsRef.current +
      (matchResumedAtRef.current != null ? Math.max(0, Date.now() - matchResumedAtRef.current) : 0)
    );
  }, []);

  const showMatchFeedback = useCallback((ok: boolean, label: string) => {
    if (matchFeedbackTimerRef.current) clearTimeout(matchFeedbackTimerRef.current);
    setMatchFeedback({ ok, label });
    matchFeedbackTimerRef.current = setTimeout(() => {
      setMatchFeedback(null);
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (matchFeedbackTimerRef.current) clearTimeout(matchFeedbackTimerRef.current);
      if (wrongPairTimerRef.current) clearTimeout(wrongPairTimerRef.current);
    };
  }, []);

  const startMatchGame = useCallback(() => {
    if (matchFeedbackTimerRef.current) clearTimeout(matchFeedbackTimerRef.current);
    if (wrongPairTimerRef.current) clearTimeout(wrongPairTimerRef.current);
    const picked = shuffle(cards).slice(0, Math.min(6, cards.length));
    const tiles: MatchTile[] = shuffle(
      picked.flatMap((c) => [
        { key: `${c.id}-t`, cardId: c.id, kind: "term" as const, text: c.term },
        { key: `${c.id}-d`, cardId: c.id, kind: "def" as const, text: c.definition },
      ]),
    );
    setMatchTiles(tiles);
    setMatchedTileKeys(new Set());
    setSelectedTile(null);
    setWrongPair([]);
    setMatchFeedback(null);
    setMatchDoneMs(null);
    matchAccumMsRef.current = 0;
    matchResumedAtRef.current = Date.now();
    setMatchRoundId((n) => n + 1);
  }, [cards]);

  useEffect(() => {
    if (mode === "match" && matchTiles.length === 0) {
      startMatchGame();
    }
  }, [mode, matchTiles.length, startMatchGame]);

  // Pause/resume accumulated match time in refs only (zero root re-renders at 10 Hz)
  useEffect(() => {
    if (mode !== "match" || matchDoneMs != null || matchTiles.length === 0) return;
    if (document.visibilityState === "visible" && matchResumedAtRef.current == null) {
      matchResumedAtRef.current = Date.now();
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (matchResumedAtRef.current != null) {
          matchAccumMsRef.current += Math.max(0, Date.now() - matchResumedAtRef.current);
          matchResumedAtRef.current = null;
        }
      } else if (matchResumedAtRef.current == null) {
        matchResumedAtRef.current = Date.now();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (matchResumedAtRef.current != null) {
        matchAccumMsRef.current += Math.max(0, Date.now() - matchResumedAtRef.current);
        matchResumedAtRef.current = null;
      }
    };
  }, [mode, matchDoneMs, matchTiles.length]);

  function clickTile(tile: MatchTile) {
    if (matchedTileKeys.has(tile.key) || wrongPair.length > 0) return;
    if (!selectedTile) {
      setSelectedTile(tile.key);
      if (tile.kind === "term") playAudio(tile.text);
      return;
    }
    if (selectedTile === tile.key) {
      setSelectedTile(null);
      return;
    }
    const first = matchTiles.find((item) => item.key === selectedTile);
    if (!first) return;
    const isValidPair = (() => {
      if (first.kind === tile.kind) return false;
      if (first.cardId === tile.cardId) return true;
      const termTile = first.kind === "term" ? first : tile;
      const defTile = first.kind === "def" ? first : tile;
      const termCard = cardByIdMap.get(termTile.cardId);
      const defCard = cardByIdMap.get(defTile.cardId);
      if (
        termCard &&
        normalizeMatchText(termCard.definition) === normalizeMatchText(defTile.text)
      ) {
        return true;
      }
      if (defCard && normalizeMatchText(defCard.term) === normalizeMatchText(termTile.text)) {
        return true;
      }
      return false;
    })();
    if (isValidPair) {
      playFeedbackSfx("correct", sfxEnabled);
      const matchedTerm = first.kind === "term" ? first.text : tile.text;
      showMatchFeedback(true, `${t.vocab.matchCorrectFeedback} "${matchedTerm}"`);
      const next = new Set(matchedTileKeys);
      next.add(first.key);
      next.add(tile.key);
      setMatchedTileKeys(next);
      setSelectedTile(null);
      if (next.size === matchTiles.length) {
        const rawFinalMs = getMatchElapsedMs();
        const clampedMs = Math.min(600_000, Math.max(1, Math.round(rawFinalMs)));
        matchAccumMsRef.current = rawFinalMs;
        matchResumedAtRef.current = null;
        setMatchDoneMs(rawFinalMs);
        if (!isCrossDeck && deckId && deckId !== "all") {
          void (async () => {
            try {
              const res = await fetch(`/api/vocab/decks/${deckId}/score`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ mode: "MATCH", bestMs: clampedMs }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                setStudyError(
                  typeof data?.error === "string" ? data.error : t.vocab.scoreSaveFailed,
                );
                return;
              }
              setLocalBestMs((prev) => (prev == null ? clampedMs : Math.min(prev, clampedMs)));
            } catch {
              setStudyError(t.vocab.scoreSaveFailed);
            }
          })();
        } else {
          setLocalBestMs((prev) => (prev == null ? clampedMs : Math.min(prev, clampedMs)));
        }
      }
    } else {
      playFeedbackSfx("wrong", sfxEnabled);
      showMatchFeedback(false, t.vocab.matchWrongFeedback);
      setWrongPair([first.key, tile.key]);
      setSelectedTile(null);
      if (wrongPairTimerRef.current) clearTimeout(wrongPairTimerRef.current);
      wrongPairTimerRef.current = setTimeout(() => setWrongPair([]), 700);
    }
  }

  // ================= DICTATION / SPELLING DRILL =================
  const cardsKey = useMemo(() => cards.map((c) => c.id).join(","), [cards]);
  const [dictList, setDictList] = useState<StudyCard[]>(cards);
  const [dictIdx, setDictIdx] = useState(0);
  const [dictInput, setDictInput] = useState("");
  const [dictResult, setDictResult] = useState<{ ok: boolean; expected: string } | null>(null);
  const [dictCorrect, setDictCorrect] = useState(0);
  const [dictHint, setDictHint] = useState(false);
  const [localBestAcc, setLocalBestAcc] = useState<number | null>(bestDictationAcc);
  const dictInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDictList(shuffle(cards));
    setDictIdx(0);
    setDictInput("");
    setDictResult(null);
    setDictCorrect(0);
    setDictHint(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsKey]);

  const dictCard = dictList[dictIdx] ?? null;
  const advanceDictation = useCallback(() => {
    cancelAllAudio();
    setDictResult(null);
    setDictInput("");
    setDictHint(false);
    setDictIdx((i) => i + 1);
    setTimeout(() => dictInputRef.current?.focus(), 20);
  }, [cancelAllAudio]);

  useEffect(() => {
    if (mode !== "dictation" || !dictResult) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.repeat || hasOpenDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isInteractiveTarget(e.target)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        advanceDictation();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, dictResult, advanceDictation]);
  function checkDictation() {
    if (!dictCard || dictResult || dictList.length === 0 || !dictInput.trim()) return;
    const typed = canonicalizeSpelling(normalizeTextAnswer(dictInput));
    const expected = canonicalizeSpelling(normalizeTextAnswer(dictCard.term));
    const ok = typed.length > 0 && typed === expected;
    const nextCorrect = dictCorrect + (ok ? 1 : 0);
    if (ok) setDictCorrect(nextCorrect);
    setDictResult({ ok, expected: dictCard.term });
    playFeedbackSfx(ok ? "correct" : "wrong", sfxEnabled);
    if (dictIdx + 1 === dictList.length) {
      const acc = Math.round((nextCorrect / dictList.length) * 100);
      if (!isCrossDeck && deckId && deckId !== "all") {
        void (async () => {
          try {
            const res = await fetch(`/api/vocab/decks/${deckId}/score`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode: "DICTATION", bestAccuracy: acc }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              setStudyError(
                typeof data?.error === "string" ? data.error : t.vocab.scoreSaveFailed,
              );
              return;
            }
            setLocalBestAcc((prev) => (prev == null ? acc : Math.max(prev, acc)));
          } catch {
            setStudyError(t.vocab.scoreSaveFailed);
          }
        })();
      } else {
        setLocalBestAcc((prev) => (prev == null ? acc : Math.max(prev, acc)));
      }
    }
  }

  // ================= CLOZE FILL-IN-THE-BLANK =================
  const baseClozeList = useMemo(
    () =>
      cards
        .map((c) => ({ card: c, cloze: buildClozePrompt(c.term, c.exampleSentence) }))
        .filter((x) => x.cloze.foundInSentence),
    [cards],
  );
  const [clozeList, setClozeList] = useState(baseClozeList);
  const [clozeIdx, setClozeIdx] = useState(0);
  const [clozeInput, setClozeInput] = useState("");
  const [clozeResult, setClozeResult] = useState<{ ok: boolean; expected: string } | null>(null);
  const [clozeCorrect, setClozeCorrect] = useState(0);
  const clozeInputRef = useRef<HTMLInputElement>(null);
  const currentCloze = clozeList[clozeIdx] ?? null;

  useEffect(() => {
    setClozeList(shuffle(baseClozeList));
    setClozeIdx(0);
    setClozeInput("");
    setClozeResult(null);
    setClozeCorrect(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardsKey]);

  const prevIdentityRef = useRef(cardsIdentityKey);
  useEffect(() => {
    if (prevIdentityRef.current === cardsIdentityKey) return;
    prevIdentityRef.current = cardsIdentityKey;
    cancelAllAudio();
    if (matchFeedbackTimerRef.current) clearTimeout(matchFeedbackTimerRef.current);
    if (wrongPairTimerRef.current) clearTimeout(wrongPairTimerRef.current);
    setMode(initialMode);
    setQueue(initialQueue);
    setLearnQueue(initialQueue);
    setCardProgressMap({});
    setMissedIds(new Set());
    setNewIntroducedInSession(0);
    setReviewedCount(0);
    setFlipped(false);
    setLastReview(null);
    setStudyError(null);
    setLearnCorrect(0);
    setLearnAttempts(0);
    setLearnAnswer("");
    setLearnHintWords(0);
    setLearnFormatOverride(null);
    setLearnSnapshot(null);
    setInlineExampleOpen(false);
    setInlineExampleInput("");
    setInlineExampleHintWords(0);
    setInlineExampleDiff(null);
    setMatchTiles([]);
    setSelectedTile(null);
    setMatchedTileKeys(new Set());
    setWrongPair([]);
    setMatchFeedback(null);
    setMatchDoneMs(null);
    setLocalBestMs(bestMatchMs);
    matchAccumMsRef.current = 0;
    matchResumedAtRef.current = null;
    setDictList(shuffle(cards));
    setDictIdx(0);
    setDictInput("");
    setDictResult(null);
    setDictCorrect(0);
    setDictHint(false);
    setLocalBestAcc(bestDictationAcc);
    setClozeList(shuffle(baseClozeList));
    setClozeIdx(0);
    setClozeInput("");
    setClozeResult(null);
    setClozeCorrect(0);
    cardStartRef.current = Date.now();
    learnStartRef.current = Date.now();
  }, [
    cardsIdentityKey,
    initialMode,
    initialQueue,
    bestMatchMs,
    bestDictationAcc,
    cards,
    baseClozeList,
    cancelAllAudio,
  ]);

  const advanceCloze = useCallback(() => {
    cancelAllAudio();
    setClozeResult(null);
    setClozeInput("");
    setClozeIdx((i) => i + 1);
    setTimeout(() => clozeInputRef.current?.focus(), 20);
  }, [cancelAllAudio]);

  useEffect(() => {
    if (mode !== "cloze" || !clozeResult) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.repeat || hasOpenDialog()) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isInteractiveTarget(e.target)) return;
      if (e.key === "Enter") {
        e.preventDefault();
        advanceCloze();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, clozeResult, advanceCloze]);

  function checkCloze() {
    if (!currentCloze || clozeResult || !clozeInput.trim()) return;
    const typed = canonicalizeSpelling(normalizeTextAnswer(clozeInput));
    const expectedAns = canonicalizeSpelling(normalizeTextAnswer(currentCloze.cloze.answer));
    const expectedBase = canonicalizeSpelling(normalizeTextAnswer(currentCloze.card.term));
    const ok = typed.length > 0 && (typed === expectedAns || typed === expectedBase);
    if (ok) setClozeCorrect((n) => n + 1);
    setClozeResult({ ok, expected: currentCloze.cloze.answer });
    playFeedbackSfx(ok ? "correct" : "wrong", sfxEnabled);
    scheduleAudio(currentCloze.card.term, sfxEnabled ? 220 : 0);
  }

  const shuffleDictationRemaining = useCallback(() => {
    cancelAllAudio();
    setDictList((prev) => {
      if (prev.length - dictIdx < 2) return prev;
      const done = prev.slice(0, dictIdx);
      const rest = shuffleItems(prev.slice(dictIdx), {
        avoidSameFirst: true,
        getKey: (c) => c.id,
      });
      return [...done, ...rest];
    });
    setDictResult(null);
    setDictInput("");
    setDictHint(false);
  }, [cancelAllAudio, dictIdx]);

  const shuffleClozeRemaining = useCallback(() => {
    cancelAllAudio();
    setClozeList((prev) => {
      if (prev.length - clozeIdx < 2) return prev;
      const done = prev.slice(0, clozeIdx);
      const rest = shuffleItems(prev.slice(clozeIdx), {
        avoidSameFirst: true,
        getKey: (item) => item.card.id,
      });
      return [...done, ...rest];
    });
    setClozeResult(null);
    setClozeInput("");
  }, [cancelAllAudio, clozeIdx]);

  // Client lookahead audio prefetch: silently warm current example + next 2 terms into blob cache
  useEffect(() => {
    const upcoming: Array<string | null | undefined> = [];
    if (mode === "flashcards" && queue.length > 0) {
      upcoming.push(queue[0]?.exampleSentence, queue[1]?.term, queue[2]?.term);
    } else if (mode === "learn" && learnQueue.length > 0) {
      upcoming.push(learnQueue[0]?.term, learnQueue[0]?.exampleSentence, learnQueue[1]?.term);
    } else if (mode === "dictation" && dictList[dictIdx]) {
      upcoming.push(
        dictList[dictIdx]?.exampleSentence,
        dictList[dictIdx + 1]?.term,
        dictList[dictIdx + 2]?.term,
      );
    } else if (mode === "cloze" && clozeList[clozeIdx]) {
      upcoming.push(
        clozeList[clozeIdx]?.card.term,
        clozeList[clozeIdx]?.card.exampleSentence,
        clozeList[clozeIdx + 1]?.card.term,
      );
    }
    if (upcoming.length > 0) {
      prefetchAudio(upcoming, voice, 3);
    }
  }, [mode, queue, learnQueue, dictList, dictIdx, clozeList, clozeIdx, voice]);

  if (cards.length === 0) {
    if (emptyReason === "no-due") {
      return (
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title={t.vocab.allCaughtUpTitle}
          description={t.vocab.allCaughtUpDueDesc}
          action={
            <Link href={backHref ?? "/vocab"} className="vibe-btn-primary">
              {t.vocab.browseDecksBtn}
            </Link>
          }
        />
      );
    }
    if (emptyReason === "no-hard") {
      return (
        <EmptyState
          icon={<CheckCircle2 className="h-6 w-6" />}
          title={t.vocab.noHardWordsTitle}
          description={t.vocab.noHardWordsDesc}
          action={
            <Link
              href={`/vocab/${deckId}/study?mode=${initialMode}&voice=${voice}`}
              className="vibe-btn-primary"
            >
              {t.vocab.studyFullDeckBtn}
            </Link>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={<Layers className="h-6 w-6" />}
        title={t.vocab.noCardsTitle}
        description={t.vocab.noCardsYet}
        action={
          <Link href={backHref ?? `/vocab/${deckId}`} className="vibe-btn-primary">
            {t.vocab.addOrImportLink}
          </Link>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="sr-only">{deckTitle}</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={backHref ?? `/vocab/${deckId}`}
          className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-[36px]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {deckTitle}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <div className="vibe-segmented" role="group" aria-label={t.grading.speedLabel}>
            <button
              type="button"
              aria-pressed={speechRate === 0.75}
              onClick={() => updateSpeechRate(0.75)}
              className={`vibe-segmented-btn font-mono font-tabular ${
                speechRate === 0.75 ? "vibe-segmented-btn-active" : ""
              }`}
            >
              0.75×
            </button>
            <button
              type="button"
              aria-pressed={speechRate === 1}
              onClick={() => updateSpeechRate(1)}
              className={`vibe-segmented-btn font-mono font-tabular ${
                speechRate === 1 ? "vibe-segmented-btn-active" : ""
              }`}
            >
              1.0×
            </button>
          </div>
          <div className="vibe-segmented" role="group" aria-label={t.admin.defaultVoiceLabel}>
            <button
              type="button"
              aria-pressed={voice === "gb"}
              onClick={() => updateVoice("gb")}
              className={`vibe-segmented-btn ${voice === "gb" ? "vibe-segmented-btn-active" : ""}`}
            >
              UK
            </button>
            <button
              type="button"
              aria-pressed={voice === "us"}
              onClick={() => updateVoice("us")}
              className={`vibe-segmented-btn ${voice === "us" ? "vibe-segmented-btn-active" : ""}`}
            >
              US
            </button>
          </div>
          <button
            type="button"
            aria-pressed={sfxEnabled}
            onClick={toggleSfx}
            aria-label={sfxEnabled ? t.vocab.sfxOn : t.vocab.sfxOff}
            title={sfxEnabled ? t.vocab.sfxOn : t.vocab.sfxOff}
            className={`vibe-icon-btn vibe-icon-btn-sm ${
              sfxEnabled
                ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/60"
                : ""
            }`}
          >
            {sfxEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div
        role="tablist"
        aria-label={t.vocab.otherStudyModes}
        onKeyDown={(e) =>
          handleTabListKeyDown(
            e,
            ["flashcards", "learn", "match", "dictation", "cloze", "shadowing", "audio"] as const,
            mode,
            (next) => {
              cancelAllAudio();
              setMode(next);
              setStudyError(null);
            },
          )
        }
        className="vibe-segmented vibe-segmented-md flex w-full overflow-x-auto lg:flex-wrap lg:justify-between lg:overflow-visible"
      >
        {(
          [
            { key: "flashcards", label: t.vocab.modeFlashcards, icon: Layers },
            { key: "learn", label: t.vocab.modeLearn, icon: Brain },
            { key: "match", label: t.vocab.modeMatch, icon: Grid2x2 },
            { key: "dictation", label: t.vocab.modeDictation, icon: Headphones },
            { key: "cloze", label: t.vocab.modeCloze, icon: PenLine },
            { key: "shadowing", label: t.vocab.modeShadowing, icon: Mic },
            { key: "audio", label: t.vocab.modeAudioLoop, icon: Radio },
          ] as const
        ).map((m) => (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={mode === m.key}
            tabIndex={mode === m.key ? 0 : -1}
            onClick={() => {
              cancelAllAudio();
              setMode(m.key);
              setStudyError(null);
            }}
            className={`vibe-segmented-btn shrink-0 lg:flex-1 ${
              mode === m.key ? "vibe-segmented-btn-active" : ""
            }`}
          >
            <m.icon className="h-3.5 w-3.5 shrink-0" />
            <span>{m.label}</span>
          </button>
        ))}
      </div>

      {studyError && (
        <Alert variation="error" isDismissible onDismiss={() => setStudyError(null)}>
          {studyError}
        </Alert>
      )}

      {/* MODE 1: FSRS-7 FLASHCARDS */}
      {mode === "flashcards" && (
        <div className="space-y-4">
          {!currentCard ? (
            <Card variation="outlined" padding="1.5rem" className="text-center">
              <div className="py-4">
                <Trophy className="mx-auto mb-3 h-10 w-10 text-amber-500" />
                <Heading level={4} className="font-bold">
                  {skippedNewCards.length > 0 ? t.vocab.dailyGoalComplete : t.vocab.sessionComplete}
                </Heading>
                <Text variation="secondary" className="mt-1 block text-sm">
                  {skippedNewCards.length > 0
                    ? `${t.vocab.newToday}: ${newReviewedToday + newIntroducedInSession}/${newCardsPerDay} · ${skippedNewCards.length} ${t.vocab.cardsRemaining}`
                    : `${
                        reviewedCount === 1
                          ? t.vocab.sessionReviewedSummarySingular
                          : t.vocab.sessionReviewedSummary.replace("{count}", String(reviewedCount))
                      } ${t.vocab.sessionCompleteDesc}`}
                </Text>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {lastReview && (
                    <Button onClick={undoLastRating} isDisabled={ratingBusy}>
                      <Undo2 className="mr-1.5 h-4 w-4" /> {t.vocab.undoLast}
                    </Button>
                  )}
                  {skippedNewCards.length > 0 && (
                    <Button
                      onClick={() => {
                        setQueue(skippedNewCards);
                        setFlipped(false);
                        cardStartRef.current = Date.now();
                      }}
                    >
                      {t.vocab.extraNewCardsLabel} ({skippedNewCards.length})
                    </Button>
                  )}
                  <Button onClick={restartFullQueue}>
                    <RotateCcw className="mr-1.5 h-4 w-4" /> {t.vocab.practiceAllAgain}
                  </Button>
                  <Button variation="primary" onClick={() => setMode("match")}>
                    {t.vocab.playMatchGame}
                  </Button>
                </div>
              </div>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-vibe-sub">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-tabular">
                    {queue.length} {t.vocab.cardsRemaining} · {reviewedCount} {t.vocab.reviewed}
                  </span>
                  <span className="rounded bg-vibe-muted px-2 py-0.5 font-tabular text-[10px] font-bold text-vibe-sub">
                    {t.vocab.newToday}: {newReviewedToday + newIntroducedInSession}/{newCardsPerDay}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {lastReview && (
                    <button
                      type="button"
                      disabled={ratingBusy}
                      onClick={undoLastRating}
                      className="vibe-btn-secondary vibe-btn-sm"
                      title={t.vocab.undoLast}
                    >
                      <Undo2 className="h-3.5 w-3.5" /> {t.common.undo}
                    </button>
                  )}
                  {queue.length >= 2 && (
                    <button
                      type="button"
                      disabled={ratingBusy}
                      onClick={shuffleFlashcardQueue}
                      className="vibe-btn-secondary vibe-btn-sm"
                      title={t.vocab.shuffle}
                    >
                      <Shuffle className="h-3.5 w-3.5" /> {t.vocab.shuffle}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReverseCard((v) => !v);
                      setFlipped(false);
                    }}
                    aria-pressed={reverseCard}
                    className={reverseCard ? "vibe-btn-primary vibe-btn-sm" : "vibe-btn-secondary vibe-btn-sm"}
                  >
                    {reverseCard ? t.vocab.defToTerm : t.vocab.termToDef}
                  </button>
                  <span className="hidden text-[11px] text-vibe-dim sm:inline">
                    {t.vocab.shortcutHint}
                  </span>
                </div>
              </div>

              {/* Sleek Session Progress Bar */}
              {(() => {
                const progressPct =
                  reviewedCount + queue.length > 0
                    ? Math.min(100, Math.round((reviewedCount / (reviewedCount + queue.length)) * 100))
                    : 0;
                return (
                  <progress
                    className="vibe-progress w-full"
                    value={progressPct}
                    max={100}
                    aria-label={`${t.vocab.reviewed}: ${reviewedCount} / ${reviewedCount + queue.length}`}
                  />
                );
              })()}

              <div className="vibe-card flex min-h-[290px] flex-col justify-between overflow-hidden p-5 transition hover:border-[var(--vibe-primary,#1D4E89)] hover:shadow-md sm:min-h-[340px] sm:p-7">
                {/* Sibling Card Header Strip (keeps PronunciationPlayer outside the flip button) */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border/60 pb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {!flipped
                      ? reverseCard
                        ? t.vocab.definitionLabel
                        : t.vocab.frontSide
                      : t.vocab.backSide}
                  </span>
                  <div className="flex items-center gap-2">
                    {currentCard.partOfSpeech && (
                      <Badge size="small" variation="info">
                        {currentCard.partOfSpeech}
                      </Badge>
                    )}
                    {(flipped || !reverseCard) && (
                      <PronunciationPlayer
                        voice={voice}
                        state={audioTarget === "term" ? audioState : "idle"}
                        activeSpeed={audioTarget === "term" ? audioSpeed : null}
                        onPlayNormal={() => playAudio(currentCard.term, undefined, 0, "term")}
                        onPlaySlow={() => playAudio(currentCard.term, 0.72, 0, "term")}
                        labels={playerLabels}
                        compact
                      />
                    )}
                  </div>
                </div>

                {/* Card Center Flip Surface (native button with zero nested interactive controls) */}
                <button
                  type="button"
                  onClick={() => setFlipped((v) => !v)}
                  aria-pressed={flipped}
                  className="flex w-full flex-1 cursor-pointer flex-col items-center justify-center rounded-lg py-6 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {!flipped ? (
                    reverseCard ? (
                      <div className="max-w-xl space-y-3">
                        <div className="break-words text-xl font-bold leading-snug text-vibe-ink sm:text-2xl">
                          {currentCard.definition}
                        </div>
                      </div>
                    ) : (
                      <div className="flex max-w-full flex-col items-center gap-3">
                        <div className="break-words text-3xl font-extrabold tracking-tight text-vibe-ink sm:text-4xl">
                          {currentCard.term}
                        </div>
                        {(() => {
                          const d = getDisplayIpa(currentCard, voice);
                          return d.value ? (
                            <div className="flex items-center justify-center gap-1.5 font-mono text-sm text-vibe-sub">
                              <span className="inline-flex items-center rounded-full bg-vibe-teal/15 px-2 py-0.5 text-[10px] font-extrabold text-vibe-secondary">
                                {d.variant}
                              </span>
                              <span>{d.value}</span>
                            </div>
                          ) : null;
                        })()}
                      </div>
                    )
                  ) : (
                    <div className="w-full max-w-xl space-y-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-center gap-2 text-base font-extrabold text-vibe-brand">
                          <span>{currentCard.term}</span>
                          {(() => {
                            const d = getDisplayIpa(currentCard, voice);
                            return d.value ? (
                              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-vibe-sub">
                                <span className="rounded bg-vibe-teal/15 px-1.5 py-0.5 text-[9px] font-extrabold text-vibe-secondary">
                                  {d.variant}
                                </span>
                                {d.value}
                              </span>
                            ) : null;
                          })()}
                        </div>
                        <div className="break-words text-xl font-bold leading-snug text-vibe-ink sm:text-2xl">
                          {currentCard.definition}
                        </div>
                      </div>

                      {(currentCard.collocations.length > 0 || currentCard.synonyms.length > 0) && (
                        <div className="flex flex-wrap justify-center gap-1.5 text-[11px]">
                          {currentCard.collocations.map((col) => (
                            <span
                              key={col}
                              className="rounded-full bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] px-2.5 py-0.5 font-semibold text-vibe-brand"
                            >
                              {col}
                            </span>
                          ))}
                          {currentCard.synonyms.map((syn) => (
                            <span
                              key={syn}
                              className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                            >
                              ≈ {syn}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </button>

                {/* Sibling Example Panel (keeps example PronunciationPlayer outside the flip button) */}
                {flipped && (currentCard.exampleSentence || currentCard.exampleTranslation) && (
                  <div className="mx-auto mb-3 w-full max-w-xl rounded-xl border border-vibe-border border-l-2 border-l-vibe-teal bg-vibe-canvas px-4 py-3 text-left">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                        {t.vocab.exampleLabel}
                      </div>
                      {currentCard.exampleSentence && (
                        <PronunciationPlayer
                          voice={voice}
                          state={audioTarget === "example" ? audioState : "idle"}
                          activeSpeed={audioTarget === "example" ? audioSpeed : null}
                          onPlayNormal={() =>
                            playAudio(currentCard.exampleSentence!, undefined, 0, "example")
                          }
                          onPlaySlow={() =>
                            playAudio(currentCard.exampleSentence!, 0.72, 0, "example")
                          }
                          labels={playerLabels}
                          compact
                        />
                      )}
                    </div>
                    {currentCard.exampleSentence && (
                      <p className="mt-1.5 text-sm leading-relaxed text-vibe-ink">
                        &ldquo;{currentCard.exampleSentence}&rdquo;
                      </p>
                    )}
                    {currentCard.exampleTranslation && (
                      <p className="mt-1 text-xs leading-relaxed text-vibe-sub">
                        {currentCard.exampleTranslation}
                      </p>
                    )}
                  </div>
                )}

                {/* Card Bottom Cue */}
                <div className="pt-2 text-center text-[11px] font-medium text-vibe-dim">
                  {!flipped
                    ? reverseCard
                      ? t.vocab.clickToFlipReverse
                      : t.vocab.clickToFlip
                    : t.vocab.shortcutHint}
                </div>
              </div>

              {flipped ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(
                    [
                      { rating: 1, label: t.vocab.again, sub: "1", cls: "border-red-300/80 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/35 dark:text-red-300 dark:hover:bg-red-950/55" },
                      { rating: 2, label: t.vocab.hard, sub: "2", cls: "border-amber-300/80 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/70 dark:bg-amber-950/35 dark:text-amber-300 dark:hover:bg-amber-950/55" },
                      { rating: 3, label: t.vocab.good, sub: "3", cls: "border-emerald-300/80 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/35 dark:text-emerald-300 dark:hover:bg-emerald-950/55" },
                      { rating: 4, label: t.vocab.easy, sub: "4", cls: "border-blue-300/80 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:border-blue-900/70 dark:bg-blue-950/35 dark:text-blue-300 dark:hover:bg-blue-950/55" },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.rating}
                      type="button"
                      disabled={ratingBusy}
                      onClick={() => submitRating(btn.rating)}
                      className={`rounded-xl border px-3 py-3 text-center transition ${btn.cls}`}
                    >
                      <div className="text-sm font-extrabold">{btn.label}</div>
                      <div className="mt-0.5 font-tabular text-[11px] font-semibold opacity-80">
                        {localizeFsrsPreview(currentCard.previews[String(btn.rating)], locale)}
                        <span className="hidden sm:inline"> · [{btn.sub}]</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex justify-center">
                  <Button variation="primary" onClick={() => setFlipped(true)}>
                    {t.vocab.showAnswer}
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* MODE 2: LEARN (ADAPTIVE MCQ + TYPED RECALL + AUTO SRS) */}
      {mode === "learn" && (
        <Card variation="outlined" padding="1.5rem">
          {!activeLearnCard ? (
            <div className="py-4 text-center">
              <Sparkles className="mx-auto mb-2 h-9 w-9 text-vibe-secondary" />
              <Heading level={4} className="font-bold">
                {skippedNewCards.length > 0 ? t.vocab.dailyGoalComplete : t.vocab.learnComplete}
              </Heading>
              <Text variation="secondary" className="mt-1 block text-sm">
                {skippedNewCards.length > 0
                  ? `${t.vocab.newToday}: ${newReviewedToday + newIntroducedInSession}/${newCardsPerDay} · ${skippedNewCards.length} ${t.vocab.cardsRemaining}`
                  : t.vocab.sessionCompleteDesc}
              </Text>
              {learnAttempts > 0 && (
                <div className="mt-3 font-tabular text-lg font-bold text-vibe-brand">
                  {learnCorrect} / {learnAttempts} {t.vocab.correctLabel} (
                  {Math.round((learnCorrect / learnAttempts) * 100)}%)
                </div>
              )}
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {skippedNewCards.length > 0 && (
                  <Button
                    onClick={() => {
                      setLearnQueue(skippedNewCards);
                      setLearnSnapshot(null);
                      setLearnAnswer("");
                      setLearnHintWords(0);
                      learnStartRef.current = Date.now();
                    }}
                  >
                    {t.vocab.extraNewCardsLabel} ({skippedNewCards.length})
                  </Button>
                )}
                <Button variation="primary" onClick={restartLearnQueue}>
                  <RotateCcw className="mr-1.5 h-4 w-4" /> {t.vocab.practiceAllAgain}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-vibe-sub">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-tabular">
                    {learnQueue.length + (learnSnapshot ? 1 : 0)} {t.vocab.cardsRemaining} ·{" "}
                    {learnIsExample
                      ? t.vocab.typeExampleMode
                      : learnIsTyped
                        ? t.vocab.typedRecall
                        : t.vocab.multipleChoice}
                  </span>
                  <span className="rounded bg-vibe-muted px-2 py-0.5 font-tabular text-[10px] font-bold text-vibe-sub">
                    {t.vocab.newToday}: {newReviewedToday + newIntroducedInSession}/{newCardsPerDay}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {learnQueue.length >= 2 && !learnSnapshot && (
                    <button
                      type="button"
                      disabled={ratingBusy}
                      onClick={shuffleLearnQueue}
                      className="vibe-btn-secondary vibe-btn-sm"
                      title={t.vocab.shuffle}
                    >
                      <Shuffle className="h-3.5 w-3.5" /> {t.vocab.shuffle}
                    </button>
                  )}
                  <span className="font-tabular text-emerald-600 dark:text-emerald-400">
                    {learnCorrect} / {learnAttempts} {t.vocab.correctLabel}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-secondary">
                      {learnIsExample ? t.vocab.examplePromptLabel : t.vocab.definitionLabel}
                    </span>
                    <Badge
                      size="small"
                      variation={activeLearnCard.reps === 0 ? "info" : "success"}
                    >
                      {activeLearnCard.reps === 0 ? t.vocab.stateNew : t.vocab.stateReview}
                    </Badge>
                  </div>
                  {!learnSnapshot && (canUseLearnMcq || activeLearnHasExample) && (
                    <div className="vibe-segmented" role="group" aria-label={t.vocab.modeLearn}>
                      {canUseLearnMcq && (
                        <button
                          type="button"
                          aria-pressed={activeLearnFormat === "mcq"}
                          onClick={() => {
                            setLearnFormatOverride("mcq");
                            setLearnAnswer("");
                            setLearnHintWords(0);
                            learnStartRef.current = Date.now();
                          }}
                          className={`vibe-segmented-btn ${activeLearnFormat === "mcq" ? "vibe-segmented-btn-active" : ""}`}
                        >
                          {t.vocab.multipleChoice}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-pressed={activeLearnFormat === "typed"}
                        onClick={() => {
                          setLearnFormatOverride("typed");
                          setLearnAnswer("");
                          setLearnHintWords(0);
                          learnStartRef.current = Date.now();
                        }}
                        className={`vibe-segmented-btn ${activeLearnFormat === "typed" ? "vibe-segmented-btn-active" : ""}`}
                      >
                        {t.vocab.typedRecall}
                      </button>
                      {activeLearnHasExample && (
                        <button
                          type="button"
                          aria-pressed={activeLearnFormat === "example"}
                          onClick={() => {
                            setLearnFormatOverride("example");
                            setLearnAnswer("");
                            setLearnHintWords(0);
                            learnStartRef.current = Date.now();
                          }}
                          className={`vibe-segmented-btn ${activeLearnFormat === "example" ? "vibe-segmented-btn-active" : ""}`}
                        >
                          {t.vocab.typeExampleMode}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {learnIsExample ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xl font-extrabold text-vibe-ink">
                            {activeLearnCard.term}
                          </span>
                          {activeLearnCard.partOfSpeech && (
                            <span className="rounded bg-vibe-muted px-2 py-0.5 text-[10px] font-bold uppercase text-vibe-sub">
                              {activeLearnCard.partOfSpeech}
                            </span>
                          )}
                          {(() => {
                            const d = getDisplayIpa(activeLearnCard, voice);
                            return d.value ? (
                              <span className="font-mono text-xs text-vibe-sub">
                                [{d.variant}] {d.value}
                              </span>
                            ) : null;
                          })()}
                        </div>
                        <p className="text-sm text-vibe-sub">{activeLearnCard.definition}</p>
                      </div>
                      {activeLearnCard.exampleSentence && (
                        <PronunciationPlayer
                          voice={voice}
                          state={audioTarget === "example" ? audioState : "idle"}
                          activeSpeed={audioTarget === "example" ? audioSpeed : null}
                          onPlayNormal={() =>
                            playAudio(activeLearnCard.exampleSentence!, undefined, 0, "example")
                          }
                          onPlaySlow={() =>
                            playAudio(activeLearnCard.exampleSentence!, 0.72, 0, "example")
                          }
                          labels={playerLabels}
                          compact
                        />
                      )}
                    </div>
                    {activeLearnCard.exampleTranslation && (
                      <p className="rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2 text-xs font-medium text-vibe-sub">
                        {activeLearnCard.exampleTranslation}
                      </p>
                    )}
                    {!learnSnapshot && (
                      <p className="text-[11px] text-vibe-dim">{t.vocab.listenExampleHint}</p>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="mt-2 text-lg font-bold text-vibe-ink">
                      {maskedLearnPrompt.text}
                    </p>
                    {maskedLearnPrompt.masked && !learnSnapshot && (
                      <p className="mt-1 text-[11px] font-medium text-vibe-dim">
                        {t.vocab.maskedExampleNote}
                      </p>
                    )}
                    {activeLearnCard.partOfSpeech && (
                      <span className="mt-2 inline-block rounded bg-vibe-muted px-2 py-0.5 text-[10px] font-bold uppercase text-vibe-sub">
                        {activeLearnCard.partOfSpeech}
                      </span>
                    )}
                  </>
                )}
              </div>

              {learnIsExample ? (
                <div className="space-y-2.5">
                  <textarea
                    rows={2}
                    autoFocus
                    enterKeyHint="done"
                    disabled={Boolean(learnSnapshot)}
                    aria-label={t.vocab.typeExamplePlaceholder}
                    placeholder={t.vocab.typeExamplePlaceholder}
                    value={learnAnswer}
                    onChange={(e) => setLearnAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (learnSnapshot) nextLearn();
                        else if (learnAnswer.trim()) void checkLearn();
                      }
                    }}
                    className={`vibe-textarea min-w-0 w-full text-sm font-medium ${
                      learnSnapshot
                        ? learnSnapshot.ok
                          ? "border-emerald-500 bg-emerald-50/50 dark:border-emerald-600 dark:bg-emerald-950/30"
                          : "border-red-500 bg-red-50/50 dark:border-red-600 dark:bg-red-950/30"
                        : ""
                    }`}
                  />
                  {!learnSnapshot && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={applyLearnExampleHint}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <Lightbulb className="h-3.5 w-3.5" /> {t.vocab.exampleHintBtn}
                      </button>
                      <button
                        type="button"
                        disabled={ratingBusy || !learnAnswer.trim()}
                        onClick={() => void checkLearn()}
                        className="vibe-btn-primary vibe-btn-sm"
                      >
                        {t.vocab.checkBtn}
                      </button>
                    </div>
                  )}
                </div>
              ) : learnIsTyped ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    enterKeyHint="done"
                    disabled={Boolean(learnSnapshot)}
                    aria-label={t.vocab.typeMatchingTerm}
                    placeholder={t.vocab.typeMatchingTerm}
                    value={learnAnswer}
                    onChange={(e) => setLearnAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                      if (e.key === "Enter") {
                        if (learnSnapshot) nextLearn();
                        else if (learnAnswer.trim()) void checkLearn();
                      }
                    }}
                    className={`vibe-input min-w-0 flex-1 font-semibold ${
                      learnSnapshot
                        ? learnSnapshot.ok
                          ? "border-emerald-500 bg-emerald-50/50 dark:border-emerald-600 dark:bg-emerald-950/30"
                          : "border-red-500 bg-red-50/50 dark:border-red-600 dark:bg-red-950/30"
                        : ""
                    }`}
                  />
                  {!learnSnapshot && (
                    <Button
                      variation="primary"
                      isDisabled={ratingBusy || !learnAnswer.trim()}
                      onClick={() => void checkLearn()}
                    >
                      {t.vocab.checkBtn}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {learnOptions.map((opt) => {
                    const isCorrectOpt =
                      learnSnapshot != null &&
                      (opt.id === activeLearnCard.id ||
                        (learnSnapshot.ok && learnSnapshot.chosenId === opt.id));
                    const isWrongPick =
                      learnSnapshot != null &&
                      !learnSnapshot.ok &&
                      learnSnapshot.chosenId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(learnSnapshot) || ratingBusy}
                        onClick={() => checkLearn(opt.id)}
                        className={`rounded-xl border p-3.5 text-left text-sm font-bold transition ${
                          isCorrectOpt
                            ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : isWrongPick
                              ? "border-red-500 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                              : "border-vibe-border bg-vibe-canvas hover:border-[var(--vibe-primary,#1D4E89)]"
                        }`}
                      >
                        {opt.term}
                      </button>
                    );
                  })}
                </div>
              )}

              {learnSnapshot && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`space-y-2.5 rounded-xl border p-3.5 text-sm ${
                    learnSnapshot.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-bold">
                        {learnSnapshot.ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                        <span>
                          {learnSnapshot.format === "example"
                            ? learnSnapshot.ok
                              ? `${t.vocab.correctBang} (${learnSnapshot.exampleDiff?.accuracy ?? 100}%)`
                              : `${t.vocab.incorrectBang} · ${t.vocab.exampleAccuracyLabel}: ${learnSnapshot.exampleDiff?.accuracy ?? 0}%`
                            : learnSnapshot.ok
                              ? t.vocab.correctBang
                              : `${t.vocab.incorrectBang} · ${t.vocab.correctTermIs}: "${learnSnapshot.expected}"`}
                        </span>
                        {learnSnapshot.nextLabel && (
                          <span className="rounded-full bg-white/70 px-2 py-0.5 font-tabular text-[11px] font-bold text-vibe-ink dark:bg-black/25 dark:text-white">
                            {learnSnapshot.nextLabel}
                          </span>
                        )}
                      </div>
                      {(() => {
                        const d = getDisplayIpa(learnSnapshot.card, voice);
                        return d.value ? (
                          <div className="pl-6 font-mono text-[11px] opacity-80">
                            [{d.variant}] {d.value}
                          </div>
                        ) : null;
                      })()}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <PronunciationPlayer
                        voice={voice}
                        state={audioTarget === "term" ? audioState : "idle"}
                        activeSpeed={audioTarget === "term" ? audioSpeed : null}
                        onPlayNormal={() => playAudio(learnSnapshot.card.term, undefined, 0, "term")}
                        onPlaySlow={() => playAudio(learnSnapshot.card.term, 0.72, 0, "term")}
                        labels={playerLabels}
                        variant="banner"
                        compact
                      />
                      <Button size="small" variation="primary" onClick={nextLearn}>
                        {t.vocab.nextBtn}
                      </Button>
                    </div>
                  </div>

                  {learnSnapshot.format === "example" && learnSnapshot.exampleDiff && (
                    <div
                      className={`flex flex-wrap gap-1.5 border-t pt-2.5 text-xs ${
                        learnSnapshot.ok
                          ? "border-emerald-200/80 dark:border-emerald-900/60"
                          : "border-red-200/80 dark:border-red-900/60"
                      }`}
                    >
                      {learnSnapshot.exampleDiff.tokens.map((tok, ti) => (
                        <span
                          key={`lex-${ti}`}
                          className={`rounded-md border px-1.5 py-0.5 font-medium ${
                            tok.status === "correct"
                              ? "border-emerald-300 bg-emerald-100/80 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                              : tok.status === "missing"
                                ? "border-amber-300 bg-amber-100/80 font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                                : "border-red-300 bg-red-100/80 text-red-800 line-through dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                          }`}
                        >
                          {tok.text}
                        </span>
                      ))}
                    </div>
                  )}

                  {(learnSnapshot.card.exampleSentence || learnSnapshot.card.exampleTranslation) && (
                    <div
                      className={`space-y-2.5 border-t pt-2.5 text-xs ${
                        learnSnapshot.ok
                          ? "border-emerald-200/80 dark:border-emerald-900/60"
                          : "border-red-200/80 dark:border-red-900/60"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5 text-left">
                          {learnSnapshot.card.exampleSentence &&
                            (inlineExampleOpen &&
                            learnSnapshot.format !== "example" &&
                            !inlineExampleDiff ? (
                              <p className="italic opacity-80">
                                {t.vocab.exampleHiddenNotice}
                              </p>
                            ) : (
                              <p className="font-medium leading-relaxed">
                                &ldquo;{learnSnapshot.card.exampleSentence}&rdquo;
                              </p>
                            ))}
                          {learnSnapshot.card.exampleTranslation && (
                            <p className="text-[11px] opacity-80">
                              {learnSnapshot.card.exampleTranslation}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {learnSnapshot.card.exampleSentence && (
                            <PronunciationPlayer
                              voice={voice}
                              state={audioTarget === "example" ? audioState : "idle"}
                              activeSpeed={audioTarget === "example" ? audioSpeed : null}
                              onPlayNormal={() =>
                                playAudio(learnSnapshot.card.exampleSentence!, undefined, 0, "example")
                              }
                              onPlaySlow={() =>
                                playAudio(learnSnapshot.card.exampleSentence!, 0.72, 0, "example")
                              }
                              labels={playerLabels}
                              variant="banner"
                              compact
                            />
                          )}
                          {learnSnapshot.format !== "example" &&
                            learnSnapshot.card.exampleSentence?.trim() && (
                              <button
                                type="button"
                                aria-pressed={inlineExampleOpen}
                                aria-expanded={inlineExampleOpen}
                                onClick={() => {
                                  setInlineExampleOpen((v) => !v);
                                  setInlineExampleDiff(null);
                                  setInlineExampleHintWords(0);
                                }}
                                className="vibe-btn-secondary vibe-btn-sm"
                              >
                                <PenLine className="h-3.5 w-3.5" />
                                {inlineExampleOpen
                                  ? t.vocab.hideTypeExample
                                  : t.vocab.practiceTypeExample}
                              </button>
                            )}
                        </div>
                      </div>

                      {inlineExampleOpen &&
                        learnSnapshot.format !== "example" &&
                        learnSnapshot.card.exampleSentence?.trim() && (
                          <div className="space-y-2.5 rounded-lg border border-vibe-border bg-vibe-surface p-3 text-vibe-ink">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                autoFocus
                                enterKeyHint="done"
                                aria-label={t.vocab.typeExamplePlaceholder}
                                placeholder={t.vocab.typeExamplePlaceholder}
                                value={inlineExampleInput}
                                onChange={(e) => {
                                  setInlineExampleInput(e.target.value);
                                  if (inlineExampleDiff) setInlineExampleDiff(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    checkInlineExample();
                                  }
                                }}
                                className={`vibe-input vibe-input-sm min-w-0 flex-1 ${
                                  inlineExampleDiff
                                    ? inlineExampleDiff.accuracy >= 85
                                      ? "border-emerald-500 bg-emerald-50/50 dark:border-emerald-600 dark:bg-emerald-950/30"
                                      : "border-red-500 bg-red-50/50 dark:border-red-600 dark:bg-red-950/30"
                                    : ""
                                }`}
                              />
                              <button
                                type="button"
                                onClick={applyInlineExampleHint}
                                className="vibe-btn-secondary vibe-btn-sm"
                              >
                                <Lightbulb className="h-3.5 w-3.5" /> {t.vocab.exampleHintBtn}
                              </button>
                              <button
                                type="button"
                                disabled={!inlineExampleInput.trim()}
                                onClick={checkInlineExample}
                                className="vibe-btn-primary vibe-btn-sm"
                              >
                                {t.vocab.checkBtn}
                              </button>
                            </div>
                            {inlineExampleDiff && (
                              <div
                                role="status"
                                aria-live="polite"
                                className={`space-y-2 rounded-lg border p-2.5 ${
                                  inlineExampleDiff.accuracy >= 85
                                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                                    : "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200"
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                                  {inlineExampleDiff.accuracy >= 85 ? (
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                                  )}
                                  <span>
                                    {inlineExampleDiff.accuracy >= 85
                                      ? `${t.vocab.correctBang} (${inlineExampleDiff.accuracy}%)`
                                      : `${t.vocab.incorrectBang} (${inlineExampleDiff.accuracy}%)`}
                                  </span>
                                  <span className="font-normal opacity-80">
                                    {inlineExampleDiff.isPerfect
                                      ? t.vocab.exactMatch
                                      : inlineExampleDiff.accuracy >= 85
                                        ? `${inlineExampleDiff.matchedWords}/${inlineExampleDiff.totalExpectedWords}`
                                        : t.vocab.inlineExampleNeedsWork}
                                  </span>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {inlineExampleDiff.tokens.map((tok, ti) => (
                                    <span
                                      key={`inex-${ti}`}
                                      className={`rounded border px-1.5 py-0.5 text-xs ${
                                        tok.status === "correct"
                                          ? "border-emerald-300 bg-emerald-100/80 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                                          : tok.status === "missing"
                                            ? "border-amber-300 bg-amber-100/80 font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                                            : "border-red-300 bg-red-100/80 text-red-800 line-through dark:border-red-800 dark:bg-red-950/60 dark:text-red-200"
                                      }`}
                                    >
                                      {tok.text}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* MODE 3: MATCH GAME (TIMED PAIRS) */}
      {mode === "match" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-surface px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <MatchStopwatch
                active={mode === "match" && matchDoneMs == null && matchTiles.length > 0}
                frozenMs={matchDoneMs}
                roundId={matchRoundId}
                getElapsedMs={getMatchElapsedMs}
              />
              {matchFeedback && matchDoneMs == null && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${
                    matchFeedback.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200"
                  }`}
                >
                  {matchFeedback.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  )}
                  <span className="max-w-[240px] truncate">{matchFeedback.label}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              {localBestMs != null && (
                <span className="font-tabular text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  {t.vocab.bestLabel}: <span className="font-mono">{(localBestMs / 1000).toFixed(1)}s</span>
                </span>
              )}
              <Button size="small" onClick={startMatchGame}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> {t.vocab.newRound}
              </Button>
            </div>
          </div>

          {matchDoneMs != null ? (
            <Card variation="outlined" padding="1.5rem" className="text-center">
              <div className="py-4">
                <Trophy className="mx-auto mb-2 h-10 w-10 text-amber-500" />
                <Heading level={4} className="font-bold">
                  {t.vocab.matchedIn} {(matchDoneMs / 1000).toFixed(1)}s!
                </Heading>
                <div className="mt-5 flex justify-center">
                  <Button variation="primary" onClick={startMatchGame}>
                    {t.vocab.beatYourTime}
                  </Button>
                </div>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
              {matchTiles.map((tile) => {
                const matched = matchedTileKeys.has(tile.key);
                const selected = selectedTile === tile.key;
                const wrong = wrongPair.includes(tile.key);
                return (
                  <button
                    key={tile.key}
                    type="button"
                    disabled={matched}
                    aria-pressed={selected}
                    onClick={() => clickTile(tile)}
                    className={`min-h-[92px] rounded-xl border p-3 text-left text-xs transition ${
                      matched
                        ? "border-emerald-300 bg-emerald-50/40 opacity-35 dark:border-emerald-800 dark:bg-emerald-950/30"
                        : wrong
                          ? "border-red-500 bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-200"
                          : selected
                            ? "border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] ring-2 ring-vibe-brand/40"
                            : "border-vibe-border bg-vibe-surface hover:border-vibe-brand"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider text-vibe-dim">
                      <span>{tile.kind === "term" ? t.vocab.termLabel : t.vocab.definitionLabel}</span>
                      {matched && (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      )}
                      {wrong && (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                      )}
                    </div>
                    <div className={tile.kind === "term" ? "break-words text-sm font-extrabold" : "break-words leading-snug text-vibe-sub"}>
                      {tile.text}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODE 4: DICTATION / SPELLING DRILL (PIPERTTS) */}
      {mode === "dictation" && (
        <Card variation="outlined" padding="1.5rem">
          {!dictCard ? (
            <div className="py-4 text-center">
              <Headphones className="mx-auto mb-2 h-9 w-9 text-emerald-600 dark:text-emerald-400" />
              <Heading level={4} className="font-bold">
                {t.vocab.dictationComplete}
              </Heading>
              <div className="mt-2 font-tabular text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {dictCorrect} / {dictList.length} {t.vocab.correctLabel} (
                {dictList.length > 0 ? Math.round((dictCorrect / dictList.length) * 100) : 0}%)
              </div>
              {localBestAcc != null && (
                <div className="mt-1 font-tabular text-xs text-vibe-sub">
                  {t.vocab.bestAccuracy}: {Math.round(localBestAcc)}%
                </div>
              )}
              <div className="mt-5 flex justify-center">
                <Button
                  variation="primary"
                  onClick={() => {
                    setDictList(shuffle(cards));
                    setDictIdx(0);
                    setDictCorrect(0);
                    setDictResult(null);
                    setDictInput("");
                    setDictHint(false);
                  }}
                >
                  {t.vocab.runAgain}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-vibe-sub">
                <span className="font-mono font-tabular">
                  {dictIdx + 1} / {dictList.length}
                </span>
                <div className="flex items-center gap-2">
                  {dictList.length - dictIdx >= 2 && !dictResult && (
                    <button
                      type="button"
                      onClick={shuffleDictationRemaining}
                      className="vibe-btn-secondary vibe-btn-sm"
                      title={t.vocab.shuffle}
                    >
                      <Shuffle className="h-3.5 w-3.5" /> {t.vocab.shuffle}
                    </button>
                  )}
                  <span className="font-tabular text-emerald-600 dark:text-emerald-400">
                    {dictCorrect} {t.vocab.correctLabel}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-center gap-3">
                <button
                  type="button"
                  onClick={() => playAudio(dictCard.term, undefined, 0, "term")}
                  aria-busy={audioTarget === "term" && audioState === "buffering" && audioSpeed === "normal"}
                  className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg transition hover:scale-105 hover:bg-emerald-700"
                  aria-label={`${t.vocab.listen} (${voice === "gb" ? "UK" : "US"})`}
                  title={`${t.vocab.listen} (${voice === "gb" ? "UK" : "US"})`}
                >
                  {audioTarget === "term" && audioState === "buffering" && audioSpeed === "normal" ? (
                    <Loader2 className="h-9 w-9 animate-spin" />
                  ) : audioTarget === "term" && audioState === "playing" && audioSpeed === "normal" ? (
                    <AudioLines className="h-9 w-9 animate-pulse" />
                  ) : (
                    <Volume2 className="h-9 w-9" />
                  )}
                </button>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => playAudio(dictCard.term, 0.72, 0, "term")}
                    aria-pressed={
                      audioTarget === "term" && audioSpeed === "slow" && audioState !== "idle"
                    }
                    aria-busy={audioTarget === "term" && audioState === "buffering" && audioSpeed === "slow"}
                    className={
                      audioTarget === "term" && audioSpeed === "slow" && audioState !== "idle"
                        ? "vibe-pill vibe-pill-active"
                        : "vibe-pill"
                    }
                  >
                    {audioTarget === "term" && audioState === "buffering" && audioSpeed === "slow" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : audioTarget === "term" && audioState === "playing" && audioSpeed === "slow" ? (
                      <AudioLines className="h-3.5 w-3.5 animate-pulse" />
                    ) : (
                      <Turtle className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {audioTarget === "term" && audioState === "buffering" && audioSpeed === "slow"
                        ? t.vocab.loadingAudio
                        : t.vocab.listenSlow}
                    </span>
                  </button>
                </div>
                <div className="text-xs font-semibold text-vibe-sub">
                  {audioTarget === "term" && audioState === "buffering"
                    ? t.vocab.loadingAudio
                    : t.vocab.dictationPrompt}
                </div>
              </div>

              <div>
                <button
                  type="button"
                  aria-expanded={dictHint}
                  onClick={() => setDictHint((v) => !v)}
                  className="vibe-link text-xs"
                >
                  {dictHint ? t.vocab.hideHint : t.vocab.showHint}
                </button>
                {dictHint && (
                  <p className="mx-auto mt-2 max-w-md rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs text-vibe-sub">
                    {dictCard.partOfSpeech ? `[${dictCard.partOfSpeech}] ` : ""}
                    {dictCard.definition}
                  </p>
                )}
              </div>

              <div className="mx-auto flex max-w-md flex-wrap items-center gap-2">
                <input
                  ref={dictInputRef}
                  type="text"
                  autoFocus
                  enterKeyHint="done"
                  disabled={Boolean(dictResult)}
                  aria-label={t.vocab.typeWhatYouHeard}
                  placeholder={t.vocab.typeWhatYouHeard}
                  value={dictInput}
                  onChange={(e) => setDictInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter") {
                      if (dictResult) {
                        advanceDictation();
                      } else if (dictInput.trim()) {
                        checkDictation();
                      }
                    }
                  }}
                  className={`vibe-input min-w-0 flex-1 text-center text-base font-bold ${
                    dictResult
                      ? dictResult.ok
                        ? "border-emerald-500 bg-emerald-50/50 dark:border-emerald-600 dark:bg-emerald-950/30"
                        : "border-red-500 bg-red-50/50 dark:border-red-600 dark:bg-red-950/30"
                      : ""
                  }`}
                />
                {!dictResult && (
                  <Button variation="primary" isDisabled={!dictInput.trim()} onClick={checkDictation}>
                    {t.vocab.checkBtn}
                  </Button>
                )}
              </div>

              {dictResult && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mx-auto max-w-xl space-y-2.5 rounded-xl border p-3.5 text-sm ${
                    dictResult.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-left">
                      <div className="flex items-center gap-2 font-bold">
                        {dictResult.ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                        <span>
                          {dictResult.ok
                            ? t.vocab.correctBang
                            : `${t.vocab.incorrectBang} · ${t.vocab.spellingLabel}: "${dictResult.expected}"`}
                        </span>
                      </div>
                      {(() => {
                        const d = getDisplayIpa(dictCard, voice);
                        return d.value ? (
                          <div className="mt-0.5 pl-6 font-mono text-[11px] opacity-85">
                            [{d.variant}] {d.value}
                          </div>
                        ) : null;
                      })()}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <PronunciationPlayer
                        voice={voice}
                        state={audioTarget === "term" ? audioState : "idle"}
                        activeSpeed={audioTarget === "term" ? audioSpeed : null}
                        onPlayNormal={() => playAudio(dictCard.term, undefined, 0, "term")}
                        onPlaySlow={() => playAudio(dictCard.term, 0.72, 0, "term")}
                        labels={playerLabels}
                        variant="banner"
                        compact
                      />
                      <Button
                        size="small"
                        variation="primary"
                        onClick={advanceDictation}
                      >
                        {t.vocab.nextBtn}
                      </Button>
                    </div>
                  </div>
                  {(dictCard.exampleSentence || dictCard.exampleTranslation) && (
                    <div
                      className={`flex flex-wrap items-start justify-between gap-2 border-t pt-2.5 text-left text-xs ${
                        dictResult.ok
                          ? "border-emerald-200/80 dark:border-emerald-900/60"
                          : "border-red-200/80 dark:border-red-900/60"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        {dictCard.exampleSentence && (
                          <p className="font-medium leading-relaxed">
                            &ldquo;{dictCard.exampleSentence}&rdquo;
                          </p>
                        )}
                        {dictCard.exampleTranslation && (
                          <p className="text-[11px] opacity-80">
                            {dictCard.exampleTranslation}
                          </p>
                        )}
                      </div>
                      {dictCard.exampleSentence && (
                        <PronunciationPlayer
                          voice={voice}
                          state={audioTarget === "example" ? audioState : "idle"}
                          activeSpeed={audioTarget === "example" ? audioSpeed : null}
                          onPlayNormal={() =>
                            playAudio(dictCard.exampleSentence!, undefined, 0, "example")
                          }
                          onPlaySlow={() =>
                            playAudio(dictCard.exampleSentence!, 0.72, 0, "example")
                          }
                          labels={playerLabels}
                          variant="banner"
                          compact
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* MODE 5: CLOZE FILL-IN-THE-BLANK */}
      {mode === "cloze" && (
        <Card variation="outlined" padding="1.5rem">
          {clozeList.length === 0 ? (
            <div className="py-6 text-center text-sm text-vibe-sub">
              {t.vocab.noClozeSentences}
            </div>
          ) : !currentCloze ? (
            <div className="py-4 text-center">
              <PenLine className="mx-auto mb-2 h-9 w-9 text-amber-500" />
              <Heading level={4} className="font-bold">
                {t.vocab.clozeComplete}
              </Heading>
              <div className="mt-2 font-tabular text-lg font-bold text-vibe-brand">
                {clozeCorrect} / {clozeList.length} {t.vocab.correctLabel} (
                {clozeList.length > 0 ? Math.round((clozeCorrect / clozeList.length) * 100) : 0}%)
              </div>
              <div className="mt-5 flex justify-center">
                <Button
                  variation="primary"
                  onClick={() => {
                    setClozeList(shuffle(baseClozeList));
                    setClozeIdx(0);
                    setClozeCorrect(0);
                    setClozeInput("");
                    setClozeResult(null);
                  }}
                >
                  {t.vocab.practiceAgain}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-vibe-sub">
                <span className="font-mono font-tabular">
                  {clozeIdx + 1} / {clozeList.length}
                </span>
                <div className="flex items-center gap-2">
                  {clozeList.length - clozeIdx >= 2 && !clozeResult && (
                    <button
                      type="button"
                      onClick={shuffleClozeRemaining}
                      className="vibe-btn-secondary vibe-btn-sm"
                      title={t.vocab.shuffle}
                    >
                      <Shuffle className="h-3.5 w-3.5" /> {t.vocab.shuffle}
                    </button>
                  )}
                  <span className="font-tabular text-emerald-600 dark:text-emerald-400">
                    {clozeCorrect} {t.vocab.correctLabel}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-5 text-center">
                <div className="mb-2 text-[11px] font-semibold text-vibe-dim">
                  {t.vocab.fillBlankPrompt}
                </div>
                <p className="text-lg font-medium leading-relaxed text-vibe-ink">
                  {currentCloze.cloze.before}
                  <span
                    className={`mx-1 inline-block min-w-[80px] border-b-2 px-2 font-bold sm:min-w-[110px] ${
                      clozeResult
                        ? clozeResult.ok
                          ? "border-emerald-500 text-emerald-700 dark:text-emerald-300"
                          : "border-red-500 text-red-700 dark:text-red-300"
                        : "border-vibe-primary text-vibe-brand"
                    }`}
                  >
                    {clozeResult ? currentCloze.cloze.answer : "______"}
                  </span>
                  {currentCloze.cloze.after}
                </p>
                <p className="mt-3 text-xs text-vibe-sub">
                  {currentCloze.card.partOfSpeech ? `[${currentCloze.card.partOfSpeech}] ` : ""}
                  {currentCloze.card.definition}
                </p>
                {currentCloze.card.exampleTranslation && (
                  <p className="mt-1 text-xs text-vibe-dim">
                    {currentCloze.card.exampleTranslation}
                  </p>
                )}
              </div>

              <div className="mx-auto flex max-w-md flex-wrap items-center gap-2">
                <input
                  ref={clozeInputRef}
                  type="text"
                  autoFocus
                  enterKeyHint="done"
                  disabled={Boolean(clozeResult)}
                  aria-label={t.vocab.typeMatchingTerm}
                  placeholder={t.vocab.typeMatchingTerm}
                  value={clozeInput}
                  onChange={(e) => setClozeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter") {
                      if (clozeResult) {
                        advanceCloze();
                      } else if (clozeInput.trim()) {
                        checkCloze();
                      }
                    }
                  }}
                  className={`vibe-input min-w-0 flex-1 text-center text-base font-bold ${
                    clozeResult
                      ? clozeResult.ok
                        ? "border-emerald-500 bg-emerald-50/50 dark:border-emerald-600 dark:bg-emerald-950/30"
                        : "border-red-500 bg-red-50/50 dark:border-red-600 dark:bg-red-950/30"
                      : ""
                  }`}
                />
                {!clozeResult && (
                  <Button variation="primary" isDisabled={!clozeInput.trim()} onClick={checkCloze}>
                    {t.vocab.checkBtn}
                  </Button>
                )}
              </div>

              {clozeResult && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`mx-auto max-w-xl space-y-2.5 rounded-xl border p-3.5 text-sm ${
                    clozeResult.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-left">
                      <div className="flex items-center gap-2 font-bold">
                        {clozeResult.ok ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                        <span>
                          {clozeResult.ok
                            ? t.vocab.correctBang
                            : `${t.vocab.incorrectBang} · ${t.vocab.correctTermIs}: "${clozeResult.expected}"`}
                        </span>
                      </div>
                      {(() => {
                        const d = getDisplayIpa(currentCloze.card, voice);
                        return d.value ? (
                          <div className="mt-0.5 pl-6 font-mono text-[11px] opacity-85">
                            [{d.variant}] {d.value}
                          </div>
                        ) : null;
                      })()}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <PronunciationPlayer
                        voice={voice}
                        state={audioTarget === "term" ? audioState : "idle"}
                        activeSpeed={audioTarget === "term" ? audioSpeed : null}
                        onPlayNormal={() => playAudio(currentCloze.card.term, undefined, 0, "term")}
                        onPlaySlow={() => playAudio(currentCloze.card.term, 0.72, 0, "term")}
                        labels={playerLabels}
                        variant="banner"
                        compact
                      />
                      <Button
                        size="small"
                        variation="primary"
                        onClick={advanceCloze}
                      >
                        {t.vocab.nextBtn}
                      </Button>
                    </div>
                  </div>
                  {(currentCloze.card.exampleSentence || currentCloze.card.exampleTranslation) && (
                    <div
                      className={`flex flex-wrap items-start justify-between gap-2 border-t pt-2.5 text-left text-xs ${
                        clozeResult.ok
                          ? "border-emerald-200/80 dark:border-emerald-900/60"
                          : "border-red-200/80 dark:border-red-900/60"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        {currentCloze.card.exampleSentence && (
                          <p className="font-medium leading-relaxed">
                            &ldquo;{currentCloze.card.exampleSentence}&rdquo;
                          </p>
                        )}
                        {currentCloze.card.exampleTranslation && (
                          <p className="text-[11px] opacity-80">
                            {currentCloze.card.exampleTranslation}
                          </p>
                        )}
                      </div>
                      {currentCloze.card.exampleSentence && (
                        <PronunciationPlayer
                          voice={voice}
                          state={audioTarget === "example" ? audioState : "idle"}
                          activeSpeed={audioTarget === "example" ? audioSpeed : null}
                          onPlayNormal={() =>
                            playAudio(currentCloze.card.exampleSentence!, undefined, 0, "example")
                          }
                          onPlaySlow={() =>
                            playAudio(currentCloze.card.exampleSentence!, 0.72, 0, "example")
                          }
                          labels={playerLabels}
                          variant="banner"
                          compact
                        />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* SHADOWING MODE */}
      {mode === "shadowing" && (
        <ShadowingModePanel cards={cards} voice={voice} speechRate={speechRate} />
      )}

      {/* HANDS-FREE AUDIO LOOP MODE */}
      {mode === "audio" && (
        <AudioLoopPanel cards={cards} voice={voice} speechRate={speechRate} />
      )}
    </div>
  );
}
