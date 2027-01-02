"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Card } from "@aws-amplify/ui-react";
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  Pause,
  Play,
  Repeat,
  Shuffle,
  Volume2,
} from "lucide-react";
import { EmptyState } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { prefetchAudio, speakWithPiper, stopActiveAudio, type PiperVoice } from "@/lib/vocab/tts-client";
import { shuffleItems } from "@/lib/vocab/shuffle";
import { getDisplayIpa } from "@/lib/vocab/ipa";
import type { StudyCard } from "@/lib/vocab/study-types";

type LoopStage = "idle" | "term" | "pause" | "example";

export function AudioLoopPanel({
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
  const [playing, setPlaying] = useState(false);
  const [stage, setStage] = useState<LoopStage>("idle");
  const [pauseSec, setPauseSec] = useState<2 | 4 | 6>(4);
  const [includeExample, setIncludeExample] = useState(true);
  const [loopDeck, setLoopDeck] = useState(true);

  const runIdRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const waitResolveRef = useRef<((ok: boolean) => void) | null>(null);
  const indexRef = useRef(index);
  const orderRef = useRef(order);
  const configRef = useRef({ voice, speechRate, pauseSec: 4, includeExample, loopDeck });

  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => {
    orderRef.current = order;
  }, [order]);

  useEffect(() => {
    configRef.current = { voice, speechRate, pauseSec, includeExample, loopDeck };
  }, [voice, speechRate, pauseSec, includeExample, loopDeck]);

  const clearPendingWait = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (waitResolveRef.current) {
      const resolve = waitResolveRef.current;
      waitResolveRef.current = null;
      resolve(false);
    }
  }, []);

  const stopLoop = useCallback(() => {
    runIdRef.current++;
    clearPendingWait();
    stopActiveAudio();
    setPlaying(false);
    setStage("idle");
  }, [clearPendingWait]);

  const cardsKey = useMemo(() => cards.map((c) => c.id).join(","), [cards]);
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const prevCardsKeyRef = useRef(cardsKey);
  useEffect(() => {
    if (prevCardsKeyRef.current === cardsKey) return;
    prevCardsKeyRef.current = cardsKey;
    stopLoop();
    setOrder(cardsRef.current);
    setIndex(0);
  }, [cardsKey, stopLoop]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const waitMs = useCallback(
    (ms: number, runId: number) =>
      new Promise<boolean>((resolve) => {
        clearPendingWait();
        waitResolveRef.current = resolve;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (waitResolveRef.current === resolve) {
            waitResolveRef.current = null;
          }
          resolve(runIdRef.current === runId);
        }, ms);
      }),
    [clearPendingWait],
  );

  const startLoopFrom = useCallback(
    async (startIdx: number) => {
      const list = orderRef.current;
      if (list.length === 0) return;

      const runId = ++runIdRef.current;
      clearPendingWait();
      stopActiveAudio();
      setPlaying(true);

      let cursor = startIdx;
      try {
        while (runIdRef.current === runId) {
          const currentList = orderRef.current;
          const currentCard = currentList[cursor];
          if (!currentCard) break;

          setIndex(cursor);
          setStage("term");
          await speakWithPiper(currentCard.term, configRef.current.voice, {
            rate: configRef.current.speechRate,
          });
          if (runIdRef.current !== runId) break;

          setStage("pause");
          const okAfterPause = await waitMs(configRef.current.pauseSec * 1000, runId);
          if (!okAfterPause) break;

          if (configRef.current.includeExample && currentCard.exampleSentence) {
            setStage("example");
            await speakWithPiper(currentCard.exampleSentence, configRef.current.voice, {
              rate: configRef.current.speechRate,
            });
            if (runIdRef.current !== runId) break;
            const okAfterEx = await waitMs(1400, runId);
            if (!okAfterEx) break;
          }

          if (cursor + 1 < currentList.length) {
            cursor++;
          } else if (configRef.current.loopDeck) {
            cursor = 0;
          } else {
            break;
          }
        }
      } finally {
        if (runIdRef.current === runId) {
          setPlaying(false);
          setStage("idle");
        }
      }
    },
    [clearPendingWait, waitMs],
  );

  function togglePlay() {
    if (playing) {
      stopLoop();
    } else {
      void startLoopFrom(index);
    }
  }

  function jumpTo(nextIdx: number) {
    const clamped = Math.max(0, Math.min(order.length - 1, nextIdx));
    setIndex(clamped);
    if (playing) {
      void startLoopFrom(clamped);
    }
  }

  useEffect(() => {
    const upcoming: Array<string | null | undefined> = [];
    const cur = order[index];
    if (cur) {
      upcoming.push(cur.term, includeExample ? cur.exampleSentence : null);
    }
    if (order[index + 1]) upcoming.push(order[index + 1].term);
    if (order[index + 2]) upcoming.push(order[index + 2].term);
    prefetchAudio(upcoming, voice, 3);
  }, [order, index, voice, includeExample]);

  function handleShuffle() {
    const wasPlaying = playing;
    stopLoop();
    const next = shuffleItems(order, { avoidSameFirst: true, getKey: (c) => c.id });
    setOrder(next);
    orderRef.current = next;
    setIndex(0);
    if (wasPlaying) {
      void startLoopFrom(0);
    }
  }

  const card = order[index] ?? null;
  if (!card) {
    return (
      <EmptyState
        icon={<Headphones className="h-6 w-6" />}
        title={t.vocab.noCardsTitle}
        description={t.vocab.noCardsYet}
      />
    );
  }

  const displayedIpa = getDisplayIpa(card, voice);
  const stageLabel =
    stage === "term"
      ? t.vocab.audioLoopSpeakingTerm
      : stage === "pause"
        ? t.vocab.audioLoopRecallPause
        : stage === "example"
          ? t.vocab.audioLoopSpeakingExample
          : t.vocab.audioLoopReady;

  return (
    <Card variation="outlined" padding="1.5rem">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge size="small" variation={playing ? "success" : "info"} className="font-mono font-tabular">
              {index + 1} / {order.length}
            </Badge>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub">
              <Headphones className="h-3.5 w-3.5 text-vibe-secondary" />
              {stageLabel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLoopDeck((v) => !v)}
              aria-pressed={loopDeck}
              className={loopDeck ? "vibe-btn-primary vibe-btn-sm" : "vibe-btn-secondary vibe-btn-sm"}
            >
              <Repeat className="h-3.5 w-3.5" />
              {t.vocab.audioLoopRepeat}
            </button>
            <button
              type="button"
              onClick={handleShuffle}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {t.vocab.shuffle}
            </button>
          </div>
        </div>

        {/* Active card preview */}
        <div className="rounded-2xl border border-vibe-border bg-vibe-canvas p-5 text-center sm:p-7">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <h2 className="text-2xl font-extrabold text-vibe-ink sm:text-3xl">{card.term}</h2>
            {card.partOfSpeech && (
              <span className="rounded-md bg-vibe-muted px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-vibe-sub">
                {card.partOfSpeech}
              </span>
            )}
          </div>
          {displayedIpa.value && (
            <div className="mt-1 font-mono text-sm text-vibe-sub">
              {displayedIpa.variant} · {displayedIpa.value}
            </div>
          )}
          <p className="mt-3 text-base font-semibold text-vibe-ink">{card.definition}</p>
          {card.exampleSentence && (
            <div className="mt-3 border-t border-vibe-border pt-3 text-sm text-vibe-sub">
              <p>&ldquo;{card.exampleSentence}&rdquo;</p>
              {card.exampleTranslation && (
                <p className="mt-1 text-xs text-vibe-dim">{card.exampleTranslation}</p>
              )}
            </div>
          )}
        </div>

        {/* Main transport controls */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => jumpTo(index - 1)}
            aria-label={t.common.previous}
            title={t.common.previous}
            className="vibe-icon-btn"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" onClick={togglePlay} className="vibe-btn-primary min-w-[150px]">
            {playing ? (
              <>
                <Pause className="h-4 w-4" />
                {t.vocab.audioLoopPause}
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                {t.vocab.audioLoopPlay}
              </>
            )}
          </button>
          <button
            type="button"
            disabled={index >= order.length - 1}
            onClick={() => jumpTo(index + 1)}
            aria-label={t.common.next}
            title={t.common.next}
            className="vibe-icon-btn"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Settings strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-vibe-border bg-vibe-surface px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-vibe-sub">{t.vocab.audioLoopPauseLabel}:</span>
            <div className="vibe-segmented" role="group" aria-label={t.vocab.audioLoopPauseLabel}>
              {([2, 4, 6] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  aria-pressed={pauseSec === sec}
                  onClick={() => setPauseSec(sec)}
                  className={`vibe-segmented-btn font-mono font-tabular ${
                    pauseSec === sec ? "vibe-segmented-btn-active" : ""
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-vibe-ink">
            <input
              type="checkbox"
              checked={includeExample}
              onChange={(e) => setIncludeExample(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--vibe-primary,#1D4E89)]"
            />
            <Volume2 className="h-3.5 w-3.5 text-vibe-dim" />
            <span>{t.vocab.audioLoopIncludeExample}</span>
          </label>
        </div>
      </div>
    </Card>
  );
}
