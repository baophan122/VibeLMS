"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import {
  ArrowLeft,
  Volume2,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Trophy,
  Layers,
  Brain,
  Grid2x2,
  Headphones,
  Sparkles,
  Undo2,
} from "lucide-react";
import { speakWithPiper, type PiperVoice } from "@/lib/vocab/tts-client";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import { canonicalizeSpelling, normalizeTextAnswer } from "@/lib/ielts/answer-grader";

export interface StudyCard {
  id: string;
  term: string;
  partOfSpeech: string | null;
  ipa: string | null;
  ipaUs: string | null;
  definition: string;
  exampleSentence: string | null;
  collocations: string[];
  synonyms: string[];
  isDue: boolean;
  stability: number;
  difficulty: number;
  reps: number;
  previews: Record<string, string>;
}

type StudyMode = "flashcards" | "learn" | "match" | "dictation";

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function VocabStudyClient({
  deckId,
  deckTitle,
  initialMode,
  initialVoice,
  cards,
  newCardsPerDay = 15,
  newReviewedToday = 0,
  bestMatchMs,
  bestDictationAcc,
}: {
  deckId: string;
  deckTitle: string;
  initialMode: StudyMode;
  initialVoice: PiperVoice;
  cards: StudyCard[];
  newCardsPerDay?: number;
  newReviewedToday?: number;
  bestMatchMs: number | null;
  bestDictationAcc: number | null;
}) {
  const [mode, setMode] = useState<StudyMode>(initialMode);
  const [voice, setVoice] = useState<PiperVoice>(initialVoice);
  const [speechRate, setSpeechRate] = useState<number>(1);
  const [reverseCard, setReverseCard] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const playAudio = useCallback(
    async (text: string) => {
      setSpeaking(true);
      await speakWithPiper(text, voice, speechRate);
      setSpeaking(false);
    },
    [voice, speechRate],
  );

  // ================= FLASHCARDS (FSRS-7) =================
  const remainingNewQuota = Math.max(0, newCardsPerDay - newReviewedToday);
  const dueReviewCards = useMemo(() => cards.filter((c) => c.reps > 0 && c.isDue), [cards]);
  const allNewCards = useMemo(() => cards.filter((c) => c.reps === 0), [cards]);
  const cappedNewCards = useMemo(() => allNewCards.slice(0, remainingNewQuota), [allNewCards, remainingNewQuota]);
  const skippedNewCards = useMemo(() => allNewCards.slice(remainingNewQuota), [allNewCards, remainingNewQuota]);

  const initialQueue = useMemo(() => {
    const combined = [...dueReviewCards, ...cappedNewCards];
    if (combined.length > 0) return combined;
    return dueReviewCards.length === 0 && allNewCards.length === 0 ? cards : [];
  }, [dueReviewCards, cappedNewCards, allNewCards.length, cards]);

  const [queue, setQueue] = useState<StudyCard[]>(initialQueue);
  const [newIntroducedInSession, setNewIntroducedInSession] = useState(0);
  const [lastReview, setLastReview] = useState<{
    card: StudyCard;
    rating: 1 | 2 | 3 | 4;
    logId?: string;
    previousProgress: Record<string, unknown> | null;
  } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);
  const cardStartRef = useRef<number>(Date.now());
  const currentCard = queue[0] ?? null;

  const submitRating = useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!currentCard || ratingBusy) return;
      setRatingBusy(true);
      const responseMs = Math.max(0, Date.now() - cardStartRef.current);
      try {
        const res = await fetch(`/api/vocab/decks/${deckId}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cardId: currentCard.id, rating, responseMs }),
        });
        const data = await res.json().catch(() => ({}));
        setLastReview({
          card: currentCard,
          rating,
          logId: data.logId,
          previousProgress: data.previousProgress ?? null,
        });
        if (currentCard.reps === 0 && !data.previousProgress) {
          setNewIntroducedInSession((n) => n + 1);
        }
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
        cardStartRef.current = Date.now();
      } finally {
        setRatingBusy(false);
      }
    },
    [currentCard, deckId, ratingBusy],
  );

  const undoLastRating = useCallback(async () => {
    if (!lastReview || ratingBusy) return;
    setRatingBusy(true);
    try {
      await fetch(`/api/vocab/decks/${deckId}/review/undo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cardId: lastReview.card.id,
          logId: lastReview.logId,
          previousProgress: lastReview.previousProgress,
        }),
      });
      setQueue((prev) => {
        const withoutRequeued =
          lastReview.rating === 1 ? prev.filter((c) => c.id !== lastReview.card.id) : prev;
        return [lastReview.card, ...withoutRequeued];
      });
      if (lastReview.card.reps === 0 && !lastReview.previousProgress) {
        setNewIntroducedInSession((n) => Math.max(0, n - 1));
      }
      setReviewedCount((n) => Math.max(0, n - 1));
      setFlipped(true);
      setLastReview(null);
      cardStartRef.current = Date.now();
    } finally {
      setRatingBusy(false);
    }
  }, [lastReview, deckId, ratingBusy]);

  useEffect(() => {
    if (mode !== "flashcards") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undoLastRating();
        return;
      }
      if (!currentCard) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key.toLowerCase() === "a") {
        playAudio(currentCard.term);
      } else if (flipped && ["1", "2", "3", "4"].includes(e.key)) {
        submitRating(Number(e.key) as 1 | 2 | 3 | 4);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, currentCard, flipped, playAudio, submitRating, undoLastRating]);

  // ================= LEARN MODE (MCQ + Typed Recall) =================
  const [learnList] = useState(() => shuffle(cards));
  const [learnIdx, setLearnIdx] = useState(0);
  const [learnCorrect, setLearnCorrect] = useState(0);
  const [learnAnswer, setLearnAnswer] = useState("");
  const [learnResult, setLearnResult] = useState<{ ok: boolean; expected: string } | null>(null);

  const learnCard = learnList[learnIdx] ?? null;
  const learnIsTyped = learnIdx % 2 === 1;
  const learnOptions = useMemo(() => {
    if (!learnCard) return [];
    const distractors = shuffle(cards.filter((c) => c.id !== learnCard.id)).slice(0, 3);
    return shuffle([learnCard, ...distractors]);
  }, [learnCard, cards]);

  function checkLearn(choice?: string) {
    if (!learnCard || learnResult) return;
    let ok = false;
    if (learnIsTyped) {
      const a = canonicalizeSpelling(normalizeTextAnswer(learnAnswer));
      const expected = canonicalizeSpelling(normalizeTextAnswer(learnCard.term));
      ok = a.length > 0 && a === expected;
    } else {
      ok = choice === learnCard.id;
    }
    if (ok) setLearnCorrect((n) => n + 1);
    setLearnResult({ ok, expected: learnCard.term });
    playAudio(learnCard.term);
  }

  function nextLearn() {
    setLearnResult(null);
    setLearnAnswer("");
    setLearnIdx((i) => i + 1);
  }

  // ================= MATCH GAME (Timed Pairs) =================
  interface MatchTile {
    key: string;
    cardId: string;
    kind: "term" | "def";
    text: string;
  }
  const [matchTiles, setMatchTiles] = useState<MatchTile[]>([]);
  const [selectedTile, setSelectedTile] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<Set<string>>(new Set());
  const [wrongPair, setWrongPair] = useState<string[]>([]);
  const [matchElapsedMs, setMatchElapsedMs] = useState(0);
  const [matchDoneMs, setMatchDoneMs] = useState<number | null>(null);
  const [localBestMs, setLocalBestMs] = useState<number | null>(bestMatchMs);
  const matchStartRef = useRef<number | null>(null);

  const startMatchGame = useCallback(() => {
    const picked = shuffle(cards).slice(0, Math.min(6, cards.length));
    const tiles: MatchTile[] = shuffle(
      picked.flatMap((c) => [
        { key: `${c.id}-t`, cardId: c.id, kind: "term" as const, text: c.term },
        { key: `${c.id}-d`, cardId: c.id, kind: "def" as const, text: c.definition },
      ]),
    );
    setMatchTiles(tiles);
    setMatchedIds(new Set());
    setSelectedTile(null);
    setWrongPair([]);
    setMatchDoneMs(null);
    setMatchElapsedMs(0);
    matchStartRef.current = Date.now();
  }, [cards]);

  useEffect(() => {
    if (mode === "match" && matchTiles.length === 0) {
      startMatchGame();
    }
  }, [mode, matchTiles.length, startMatchGame]);

  useEffect(() => {
    if (mode !== "match" || matchDoneMs != null || matchStartRef.current == null) return;
    const t = setInterval(() => {
      setMatchElapsedMs(Date.now() - (matchStartRef.current ?? Date.now()));
    }, 100);
    return () => clearInterval(t);
  }, [mode, matchDoneMs]);

  function clickTile(tile: MatchTile) {
    if (matchedIds.has(tile.cardId) || wrongPair.length > 0) return;
    if (!selectedTile) {
      setSelectedTile(tile.key);
      if (tile.kind === "term") playAudio(tile.text);
      return;
    }
    if (selectedTile === tile.key) {
      setSelectedTile(null);
      return;
    }
    const first = matchTiles.find((t) => t.key === selectedTile);
    if (!first) return;
    if (first.cardId === tile.cardId && first.kind !== tile.kind) {
      const next = new Set(matchedIds);
      next.add(tile.cardId);
      setMatchedIds(next);
      setSelectedTile(null);
      if (next.size === matchTiles.length / 2) {
        const finalMs = Date.now() - (matchStartRef.current ?? Date.now());
        setMatchDoneMs(finalMs);
        setLocalBestMs((prev) => (prev == null ? finalMs : Math.min(prev, finalMs)));
        fetch(`/api/vocab/decks/${deckId}/score`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "MATCH", bestMs: finalMs }),
        }).catch(() => {});
      }
    } else {
      setWrongPair([first.key, tile.key]);
      setSelectedTile(null);
      setTimeout(() => setWrongPair([]), 450);
    }
  }

  // ================= DICTATION / SPELLING DRILL =================
  const [dictList] = useState(() => shuffle(cards));
  const [dictIdx, setDictIdx] = useState(0);
  const [dictInput, setDictInput] = useState("");
  const [dictResult, setDictResult] = useState<{ ok: boolean; expected: string } | null>(null);
  const [dictCorrect, setDictCorrect] = useState(0);
  const [dictHint, setDictHint] = useState(false);
  const [localBestAcc, setLocalBestAcc] = useState<number | null>(bestDictationAcc);

  const dictCard = dictList[dictIdx] ?? null;
  function checkDictation() {
    if (!dictCard || dictResult) return;
    const typed = canonicalizeSpelling(normalizeTextAnswer(dictInput));
    const expected = canonicalizeSpelling(normalizeTextAnswer(dictCard.term));
    const ok = typed.length > 0 && typed === expected;
    const nextCorrect = dictCorrect + (ok ? 1 : 0);
    if (ok) setDictCorrect(nextCorrect);
    setDictResult({ ok, expected: dictCard.term });
    if (dictIdx + 1 === dictList.length) {
      const acc = Math.round((nextCorrect / dictList.length) * 100);
      setLocalBestAcc((prev) => (prev == null ? acc : Math.max(prev, acc)));
      fetch(`/api/vocab/decks/${deckId}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "DICTATION", bestAccuracy: acc }),
      }).catch(() => {});
    }
  }

  if (cards.length === 0) {
    return (
      <Card variation="outlined" padding="2rem" className="text-center">
        <Heading level={4}>No cards in this deck yet</Heading>
        <Link href={`/vocab/${deckId}`} className="mt-3 inline-block text-sm font-bold text-[#1D4E89] underline">
          Add or import flashcards →
        </Link>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/vocab/${deckId}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {deckTitle}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-vibe-border bg-vibe-surface p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setSpeechRate(0.75)}
              className={`rounded px-2 py-1 ${speechRate === 0.75 ? "vibe-brand-bg" : "text-vibe-sub"}`}
            >
              0.75×
            </button>
            <button
              type="button"
              onClick={() => setSpeechRate(1)}
              className={`rounded px-2 py-1 ${speechRate === 1 ? "vibe-brand-bg" : "text-vibe-sub"}`}
            >
              1.0×
            </button>
          </div>
          <div className="flex rounded-lg border border-vibe-border bg-vibe-surface p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setVoice("gb")}
              className={`rounded px-2 py-1 ${voice === "gb" ? "bg-[var(--vibe-secondary,#0E7490)] text-white" : "text-vibe-sub"}`}
            >
              Piper UK
            </button>
            <button
              type="button"
              onClick={() => setVoice("us")}
              className={`rounded px-2 py-1 ${voice === "us" ? "bg-[var(--vibe-secondary,#0E7490)] text-white" : "text-vibe-sub"}`}
            >
              Piper US
            </button>
          </div>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-vibe-border bg-vibe-surface p-1.5">
        {(
          [
            { key: "flashcards", label: "Flashcards (FSRS-7)", icon: Layers },
            { key: "learn", label: "Learn", icon: Brain },
            { key: "match", label: "Match Game", icon: Grid2x2 },
            { key: "dictation", label: "Dictation", icon: Headphones },
          ] as const
        ).map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setMode(m.key)}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-bold transition ${
              mode === m.key
                ? "vibe-brand-bg shadow-xs"
                : "text-vibe-sub hover:bg-vibe-muted hover:text-vibe-ink"
            }`}
          >
            <m.icon className="h-3.5 w-3.5" />
            {m.label}
          </button>
        ))}
      </div>

      {/* MODE 1: FSRS-7 FLASHCARDS */}
      {mode === "flashcards" && (
        <div className="space-y-4">
          {!currentCard ? (
            <Card variation="outlined" padding="2.5rem" className="text-center">
              <Trophy className="mx-auto mb-3 h-10 w-10 text-amber-500" />
              <Heading level={3} className="font-extrabold">
                {skippedNewCards.length > 0 ? "Daily Goal Complete!" : "Session Complete!"}
              </Heading>
              <Text variation="secondary" className="mt-1 block text-sm">
                {skippedNewCards.length > 0
                  ? `You reached today's cap of ${newCardsPerDay} new cards (${newReviewedToday + newIntroducedInSession} studied today). ${skippedNewCards.length} more new card${skippedNewCards.length === 1 ? "" : "s"} wait for tomorrow.`
                  : `You completed ${reviewedCount} FSRS-7 review${reviewedCount === 1 ? "" : "s"}. Come back when cards are next due!`}
              </Text>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {lastReview && (
                  <Button onClick={undoLastRating} isDisabled={ratingBusy}>
                    <Undo2 className="mr-1.5 h-4 w-4" /> Undo Last
                  </Button>
                )}
                {skippedNewCards.length > 0 && (
                  <Button onClick={() => setQueue(skippedNewCards)}>
                    Study {skippedNewCards.length} Extra New Card{skippedNewCards.length === 1 ? "" : "s"}
                  </Button>
                )}
                <Button onClick={() => setQueue(shuffle(cards))}>
                  <RotateCcw className="mr-1.5 h-4 w-4" /> Practice All Again
                </Button>
                <Button variation="primary" onClick={() => setMode("match")}>
                  Play Match Game →
                </Button>
              </div>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-vibe-sub">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    {queue.length} card{queue.length === 1 ? "" : "s"} remaining · {reviewedCount} reviewed
                  </span>
                  <span className="rounded bg-vibe-muted px-2 py-0.5 font-mono text-[10px] font-bold text-vibe-sub">
                    New today: {newReviewedToday + newIntroducedInSession}/{newCardsPerDay}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {lastReview && (
                    <button
                      type="button"
                      disabled={ratingBusy}
                      onClick={undoLastRating}
                      className="inline-flex items-center gap-1 rounded-md border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] font-bold text-vibe-sub hover:text-vibe-ink"
                      title="Undo last rating (Ctrl+Z)"
                    >
                      <Undo2 className="h-3 w-3" /> Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReverseCard((v) => !v);
                      setFlipped(false);
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition ${
                      reverseCard
                        ? "border-[var(--vibe-secondary,#0E7490)] bg-[var(--vibe-secondary,#0E7490)]/15 text-[var(--vibe-secondary,#0E7490)]"
                        : "border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink"
                    }`}
                  >
                    {reverseCard ? "Def → Term" : "Term → Def"}
                  </button>
                  <span className="hidden font-mono text-[11px] text-vibe-dim sm:inline">
                    Space: flip · A: audio · 1–4: rate
                  </span>
                </div>
              </div>

              <div
                onClick={() => setFlipped((v) => !v)}
                className="vibe-card flex min-h-[300px] cursor-pointer flex-col items-center justify-center p-8 text-center transition hover:border-[var(--vibe-primary,#1D4E89)] hover:shadow-md"
              >
                {!flipped ? (
                  reverseCard ? (
                    <div className="max-w-xl space-y-3">
                      <Badge size="small" variation="info">
                        Definition{currentCard.partOfSpeech ? ` · ${currentCard.partOfSpeech}` : ""}
                      </Badge>
                      <div className="text-2xl font-bold leading-snug text-vibe-ink">
                        {currentCard.definition}
                      </div>
                      <div className="pt-4 text-[11px] font-semibold text-vibe-dim">
                        Click card or press Space to reveal term &amp; pronunciation
                      </div>
                    </div>
                  ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-center gap-2">
                      {currentCard.partOfSpeech && (
                        <Badge size="small" variation="info">
                          {currentCard.partOfSpeech}
                        </Badge>
                      )}
                      {currentCard.stability > 0 && (
                        <span className="font-mono text-[11px] text-vibe-dim">
                          FSRS-7 · S:{currentCard.stability.toFixed(1)}d · D:{currentCard.difficulty.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <div className="text-4xl font-extrabold tracking-tight text-vibe-ink">
                      {currentCard.term}
                    </div>
                    {(() => {
                      const d = getDisplayIpa(currentCard, voice);
                      return d.value ? (
                        <div className="inline-flex items-center justify-center gap-1.5 font-mono text-sm text-vibe-sub">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--vibe-secondary,#0E7490)]/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--vibe-secondary,#0E7490)]">
                            {d.variant}
                          </span>
                          <span>{d.value}</span>
                        </div>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playAudio(currentCard.term);
                      }}
                      className="mx-auto mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#0E7490]/30 bg-[#0E7490]/10 px-4 py-1.5 text-xs font-bold text-[#0E7490] hover:bg-[#0E7490]/20"
                    >
                      <Volume2 className={`h-4 w-4 ${speaking ? "animate-pulse" : ""}`} />
                      Listen ({voice === "gb" ? "UK" : "US"})
                    </button>
                    <div className="pt-4 text-[11px] font-semibold text-vibe-dim">
                      Click card or press Space to reveal definition
                    </div>
                  </div>
                  )
                ) : (
                  <div className="w-full max-w-xl space-y-4">
                    <div className="flex flex-wrap items-center justify-center gap-2 text-lg font-extrabold text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
                      <span>{currentCard.term}</span>
                      {(() => {
                        const d = getDisplayIpa(currentCard, voice);
                        return d.value ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-vibe-sub">
                            <span className="rounded bg-[#0E7490]/15 px-1 py-0.5 text-[9px] font-extrabold text-[#0E7490]">
                              {d.variant}
                            </span>
                            {d.value}
                          </span>
                        ) : null;
                      })()}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playAudio(currentCard.term);
                        }}
                        aria-label="Play pronunciation"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="text-xl font-bold text-vibe-ink">
                      {currentCard.definition}
                    </div>
                    {currentCard.exampleSentence && (
                      <div className="prose-reading rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-sm italic text-vibe-sub">
                        &ldquo;{currentCard.exampleSentence}&rdquo;
                      </div>
                    )}
                    {(currentCard.collocations.length > 0 || currentCard.synonyms.length > 0) && (
                      <div className="flex flex-wrap justify-center gap-1.5 text-[11px]">
                        {currentCard.collocations.map((col) => (
                          <span key={col} className="rounded-full bg-[#1D4E89]/10 px-2.5 py-0.5 font-semibold text-[#1D4E89] dark:text-[#93C5FD]">
                            {col}
                          </span>
                        ))}
                        {currentCard.synonyms.map((syn) => (
                          <span key={syn} className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                            ≈ {syn}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {flipped ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(
                    [
                      { rating: 1, label: "Again", sub: "1", cls: "border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300" },
                      { rating: 2, label: "Hard", sub: "2", cls: "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300" },
                      { rating: 3, label: "Good", sub: "3", cls: "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300" },
                      { rating: 4, label: "Easy", sub: "4", cls: "border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300" },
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
                      <div className="mt-0.5 font-mono text-[11px] font-semibold opacity-80">
                        {currentCard.previews[String(btn.rating)] ?? "—"} · [{btn.sub}]
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex justify-center">
                  <Button variation="primary" onClick={() => setFlipped(true)}>
                    Show Answer (Space)
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* MODE 2: LEARN (ADAPTIVE MCQ + TYPED RECALL) */}
      {mode === "learn" && (
        <Card variation="outlined" padding="1.75rem">
          {!learnCard ? (
            <div className="text-center">
              <Sparkles className="mx-auto mb-2 h-8 w-8 text-[#0E7490]" />
              <Heading level={4} className="font-extrabold">
                Learn Round Complete!
              </Heading>
              <div className="mt-2 font-mono text-lg font-bold text-[#1D4E89]">
                {learnCorrect} / {learnList.length} correct ({Math.round((learnCorrect / learnList.length) * 100)}%)
              </div>
              <Button
                variation="primary"
                marginTop="1rem"
                onClick={() => {
                  setLearnIdx(0);
                  setLearnCorrect(0);
                  setLearnResult(null);
                  setLearnAnswer("");
                }}
              >
                Practice Again
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-semibold text-vibe-sub">
                <span>
                  Question {learnIdx + 1} / {learnList.length} ·{" "}
                  {learnIsTyped ? "Typed Recall" : "Multiple Choice"}
                </span>
                <span className="font-mono text-emerald-600">{learnCorrect} correct</span>
              </div>

              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--vibe-secondary,#0E7490)]">
                  Definition
                </div>
                <p className="mt-1.5 text-lg font-bold text-vibe-ink">{learnCard.definition}</p>
                {learnCard.partOfSpeech && (
                  <span className="mt-2 inline-block rounded bg-vibe-muted px-2 py-0.5 text-[10px] font-bold uppercase text-vibe-sub">
                    {learnCard.partOfSpeech}
                  </span>
                )}
              </div>

              {learnIsTyped ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    disabled={Boolean(learnResult)}
                    placeholder="Type the matching English term..."
                    value={learnAnswer}
                    onChange={(e) => setLearnAnswer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        if (learnResult) nextLearn();
                        else checkLearn();
                      }
                    }}
                    className="flex-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3.5 py-2.5 text-sm font-semibold focus:border-[#1D4E89] focus:outline-none"
                  />
                  {!learnResult && (
                    <Button variation="primary" onClick={() => checkLearn()}>
                      Check
                    </Button>
                  )}
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {learnOptions.map((opt) => {
                    const isPicked = learnResult != null && opt.id === learnCard.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={Boolean(learnResult)}
                        onClick={() => checkLearn(opt.id)}
                        className={`rounded-xl border p-3.5 text-left text-sm font-bold transition ${
                          isPicked
                            ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : "border-vibe-border bg-vibe-canvas hover:border-[#1D4E89]"
                        }`}
                      >
                        {opt.term}
                      </button>
                    );
                  })}
                </div>
              )}

              {learnResult && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm ${
                    learnResult.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {learnResult.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-red-600" />
                    )}
                    {learnResult.ok
                      ? "Correct!"
                      : `Correct term: "${learnResult.expected}"`}
                  </div>
                  <Button size="small" variation="primary" onClick={nextLearn}>
                    Next →
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      {/* MODE 3: MATCH GAME (TIMED PAIRS) */}
      {mode === "match" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-vibe-border bg-vibe-surface px-4 py-2.5">
            <span className="font-mono text-lg font-extrabold text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
              {((matchDoneMs ?? matchElapsedMs) / 1000).toFixed(1)}s
            </span>
            <div className="flex items-center gap-3">
              {localBestMs != null && (
                <span className="font-mono text-xs font-bold text-emerald-600">
                  Best: {(localBestMs / 1000).toFixed(1)}s
                </span>
              )}
              <Button size="small" onClick={startMatchGame}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" /> New Round
              </Button>
            </div>
          </div>

          {matchDoneMs != null ? (
            <Card variation="outlined" padding="2.5rem" className="text-center">
              <Trophy className="mx-auto mb-2 h-10 w-10 text-amber-500" />
              <Heading level={3} className="font-extrabold">
                Matched in {(matchDoneMs / 1000).toFixed(1)}s!
              </Heading>
              <Button variation="primary" marginTop="1rem" onClick={startMatchGame}>
                Beat Your Time
              </Button>
            </Card>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {matchTiles.map((tile) => {
                const matched = matchedIds.has(tile.cardId);
                const selected = selectedTile === tile.key;
                const wrong = wrongPair.includes(tile.key);
                return (
                  <button
                    key={tile.key}
                    type="button"
                    disabled={matched}
                    onClick={() => clickTile(tile)}
                    className={`min-h-[92px] rounded-xl border p-3 text-left text-xs transition ${
                      matched
                        ? "border-emerald-300 bg-emerald-50/40 opacity-35 dark:bg-emerald-950/30"
                        : wrong
                          ? "border-red-500 bg-red-100 text-red-900 dark:bg-red-950/50"
                          : selected
                            ? "border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] ring-2 ring-[var(--vibe-primary,#1D4E89)]/40"
                            : "border-vibe-border bg-vibe-surface hover:border-[var(--vibe-primary,#1D4E89)]"
                    }`}
                  >
                    <div className="mb-1 text-[9px] font-bold uppercase tracking-wider text-vibe-dim">
                      {tile.kind === "term" ? "Term" : "Definition"}
                    </div>
                    <div className={tile.kind === "term" ? "text-sm font-extrabold" : "leading-snug text-vibe-sub"}>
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
        <Card variation="outlined" padding="1.75rem">
          {!dictCard ? (
            <div className="text-center">
              <Headphones className="mx-auto mb-2 h-9 w-9 text-[#059669]" />
              <Heading level={4} className="font-extrabold">
                Dictation Drill Complete!
              </Heading>
              <div className="mt-2 font-mono text-lg font-bold text-emerald-600">
                {dictCorrect} / {dictList.length} spelled accurately (
                {Math.round((dictCorrect / dictList.length) * 100)}%)
              </div>
              {localBestAcc != null && (
                <div className="mt-1 text-xs text-vibe-sub">Best accuracy: {Math.round(localBestAcc)}%</div>
              )}
              <Button
                variation="primary"
                marginTop="1rem"
                onClick={() => {
                  setDictIdx(0);
                  setDictCorrect(0);
                  setDictResult(null);
                  setDictInput("");
                  setDictHint(false);
                }}
              >
                Run Again
              </Button>
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <div className="flex items-center justify-between text-xs font-semibold text-vibe-sub">
                <span>
                  Word {dictIdx + 1} / {dictList.length}
                </span>
                <span className="font-mono text-emerald-600">{dictCorrect} right</span>
              </div>

              <button
                type="button"
                onClick={() => playAudio(dictCard.term)}
                className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[#059669] text-white shadow-lg transition hover:scale-105 hover:bg-[#047857]"
                aria-label="Play word audio"
              >
                <Volume2 className={`h-9 w-9 ${speaking ? "animate-pulse" : ""}`} />
              </button>
              <div className="text-xs font-semibold text-vibe-sub">
                Click to listen via PiperTTS ({voice === "gb" ? "British — Alba" : "US — Lessac"}), then type the exact spelling.
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setDictHint((v) => !v)}
                  className="text-xs font-bold text-[#1D4E89] underline dark:text-[#60A5FA]"
                >
                  {dictHint ? "Hide hint" : "Show definition hint"}
                </button>
                {dictHint && (
                  <p className="mx-auto mt-2 max-w-md rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs text-vibe-sub">
                    {dictCard.partOfSpeech ? `[${dictCard.partOfSpeech}] ` : ""}
                    {dictCard.definition}
                  </p>
                )}
              </div>

              <div className="mx-auto flex max-w-md gap-2">
                <input
                  type="text"
                  autoFocus
                  disabled={Boolean(dictResult)}
                  placeholder="Type what you heard..."
                  value={dictInput}
                  onChange={(e) => setDictInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      if (dictResult) {
                        setDictResult(null);
                        setDictInput("");
                        setDictHint(false);
                        setDictIdx((i) => i + 1);
                      } else {
                        checkDictation();
                      }
                    }
                  }}
                  className="flex-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3.5 py-2.5 text-center text-base font-bold focus:border-[#059669] focus:outline-none"
                />
                {!dictResult && (
                  <Button variation="primary" onClick={checkDictation}>
                    Check
                  </Button>
                )}
              </div>

              {dictResult && (
                <div
                  className={`mx-auto flex max-w-md items-center justify-between gap-2 rounded-xl border p-3 text-sm ${
                    dictResult.ok
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : "border-red-300 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200"
                  }`}
                >
                  <div className="text-left">
                    <div className="font-bold">
                      {dictResult.ok ? "Exact match!" : `Spelling: "${dictResult.expected}"`}
                    </div>
                    {(() => {
                      const d = getDisplayIpa(dictCard, voice);
                      return d.value ? (
                        <div className="mt-0.5 font-mono text-[11px] opacity-85">
                          [{d.variant}] {d.value}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  <Button
                    size="small"
                    variation="primary"
                    onClick={() => {
                      setDictResult(null);
                      setDictInput("");
                      setDictHint(false);
                      setDictIdx((i) => i + 1);
                    }}
                  >
                    Next →
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
