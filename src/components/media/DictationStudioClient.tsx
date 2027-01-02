"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Heading } from "@aws-amplify/ui-react";
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Headphones,
  Lightbulb,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Trophy,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { PageHeader } from "@/components/ui";
import {
  formatTimestamp,
  scoreDictationAnswer,
  type DictationScoreResult,
  type TranscriptSegment,
} from "@/lib/asr/segments";

export interface DictationTrack {
  id: string;
  label: string;
  fileAssetId: string;
  mimeType: string;
  kind: "audio" | "video";
  segments: TranscriptSegment[];
}

const SPEEDS = [0.75, 1, 1.25] as const;
const SEGMENT_PAD_SEC = 0.15;

export function DictationStudioClient({
  title,
  subtitle,
  backHref,
  backLabel,
  tracks,
  vocabEnabled = true,
  materialId = null,
  ieltsTestId = null,
  initialBestByFileId = {},
}: {
  title: string;
  subtitle?: string;
  backHref: string;
  backLabel: string;
  tracks: DictationTrack[];
  vocabEnabled?: boolean;
  materialId?: string | null;
  ieltsTestId?: string | null;
  initialBestByFileId?: Record<string, { bestAccuracy: number; attemptsCount: number }>;
}) {
  const { t } = useLocale();
  const [trackIdx, setTrackIdx] = useState(0);
  const [segIdx, setSegIdx] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [loopSegment, setLoopSegment] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [bestByFileId, setBestByFileId] = useState(initialBestByFileId);

  const [answer, setAnswer] = useState("");
  const [revealAnswer, setRevealAnswer] = useState(false);
  const [hintCount, setHintCount] = useState(0);
  const [resultsByKey, setResultsByKey] = useState<Record<string, DictationScoreResult>>({});
  const [answersByKey, setAnswersByKey] = useState<Record<string, string>>({});
  const [showSummary, setShowSummary] = useState(false);

  const [savedNotice, setSavedNotice] = useState<{ text: string; kind: "success" | "error" } | null>(null);
  const [savingWord, setSavingWord] = useState<string | null>(null);

  const mediaRef = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const resultsByKeyRef = useRef<Record<string, DictationScoreResult>>({});
  const finishedTracksRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSavedNotice = useCallback(
    (notice: { text: string; kind: "success" | "error" }, ms = 2600) => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      setSavedNotice(notice);
      noticeTimerRef.current = setTimeout(() => {
        noticeTimerRef.current = null;
        setSavedNotice(null);
      }, ms);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, []);

  const currentTrack = tracks[trackIdx] ?? tracks[0];
  const segments = useMemo(() => currentTrack?.segments ?? [], [currentTrack]);
  const currentSeg = segments[segIdx] ?? segments[0];
  const segKey = currentTrack && currentSeg ? `${currentTrack.id}:${currentSeg.id}` : "";
  const currentResult = segKey ? resultsByKey[segKey] ?? null : null;

  const stopPlayback = useCallback(() => {
    const el = mediaRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    setIsPlaying(false);
  }, []);

  const playSegment = useCallback(
    (segment: TranscriptSegment | undefined = currentSeg) => {
      const el = mediaRef.current;
      if (!el || !segment) return;
      const startAt = Math.max(0, segment.start - SEGMENT_PAD_SEC);
      el.playbackRate = speed;
      try {
        el.currentTime = startAt;
      } catch {
        // Ignore seek error before metadata loads
      }
      void el.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false),
      );
    },
    [currentSeg, speed],
  );

  const getClampedSegmentEnd = useCallback(
    (el: HTMLAudioElement | HTMLVideoElement, seg: TranscriptSegment): number => {
      const startAt = Math.max(0, seg.start - SEGMENT_PAD_SEC);
      const rawEndAt = seg.end + SEGMENT_PAD_SEC;
      return Number.isFinite(el.duration) && el.duration > 0
        ? Math.min(rawEndAt, Math.max(startAt + 0.05, el.duration - 0.05))
        : rawEndAt;
    },
    [],
  );

  const togglePlay = useCallback(() => {
    const el = mediaRef.current;
    if (!el || !currentSeg) return;
    if (!el.paused) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    const startAt = Math.max(0, currentSeg.start - SEGMENT_PAD_SEC);
    const endAt = getClampedSegmentEnd(el, currentSeg);
    if (el.ended || el.currentTime < startAt || el.currentTime >= endAt - 0.05) {
      el.currentTime = startAt;
    }
    el.playbackRate = speed;
    void el.play().then(
      () => setIsPlaying(true),
      () => setIsPlaying(false),
    );
  }, [currentSeg, getClampedSegmentEnd, speed]);

  // Enforce segment boundary stop/loop during playback
  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !currentSeg) return;
    el.playbackRate = speed;

    const handleTimeUpdate = () => {
      const endAt = getClampedSegmentEnd(el, currentSeg);
      if (el.currentTime >= endAt) {
        if (loopSegment) {
          el.currentTime = Math.max(0, currentSeg.start - SEGMENT_PAD_SEC);
          void el.play().catch(() => {});
        } else {
          el.pause();
          setIsPlaying(false);
        }
      }
    };
    const handleEnded = () => {
      if (loopSegment) {
        el.currentTime = Math.max(0, currentSeg.start - SEGMENT_PAD_SEC);
        el.playbackRate = speed;
        void el.play().then(
          () => setIsPlaying(true),
          () => setIsPlaying(false),
        );
        return;
      }
      setIsPlaying(false);
    };
    const handlePause = () => setIsPlaying(false);
    const handlePlay = () => setIsPlaying(true);

    el.addEventListener("timeupdate", handleTimeUpdate);
    el.addEventListener("ended", handleEnded);
    el.addEventListener("pause", handlePause);
    el.addEventListener("play", handlePlay);
    return () => {
      el.removeEventListener("timeupdate", handleTimeUpdate);
      el.removeEventListener("ended", handleEnded);
      el.removeEventListener("pause", handlePause);
      el.removeEventListener("play", handlePlay);
    };
  }, [currentSeg, getClampedSegmentEnd, loopSegment, speed, currentTrack?.fileAssetId]);

  const goToSegment = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= segments.length) return;
      stopPlayback();
      setSegIdx(nextIndex);
      const nextSeg = segments[nextIndex];
      const nextKey = currentTrack && nextSeg ? `${currentTrack.id}:${nextSeg.id}` : "";
      setAnswer(nextKey ? answersByKey[nextKey] ?? "" : "");
      setRevealAnswer(false);
      setHintCount(0);
      setShowSummary(false);
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      focusTimerRef.current = setTimeout(() => {
        focusTimerRef.current = null;
        inputRef.current?.focus();
      }, 30);
    },
    [answersByKey, currentTrack, segments, stopPlayback],
  );

  function selectTrack(nextTrackIdx: number) {
    if (nextTrackIdx === trackIdx) return;
    stopPlayback();
    setTrackIdx(nextTrackIdx);
    setSegIdx(0);
    const nextTrack = tracks[nextTrackIdx];
    const firstSeg = nextTrack?.segments[0];
    const firstKey = nextTrack && firstSeg ? `${nextTrack.id}:${firstSeg.id}` : "";
    setAnswer(firstKey ? answersByKey[firstKey] ?? "" : "");
    setRevealAnswer(false);
    setHintCount(0);
    setShowSummary(false);
  }

  const persistTrackProgress = useCallback(
    (
      track: DictationTrack,
      nextResults: Record<string, DictationScoreResult>,
      sessionFinished = false,
    ) => {
      let completed = 0;
      let perfect = 0;
      let sum = 0;
      for (const seg of track.segments) {
        const r = nextResults[`${track.id}:${seg.id}`];
        if (r) {
          completed++;
          if (r.isPerfect) perfect++;
          sum += r.accuracy;
        }
      }
      if (completed === 0) return;
      const avg = Math.round((sum / completed) * 10) / 10;
      setBestByFileId((prev) => {
        const curr = prev[track.fileAssetId];
        return {
          ...prev,
          [track.fileAssetId]: {
            bestAccuracy: Math.max(curr?.bestAccuracy ?? 0, avg),
            attemptsCount: (curr?.attemptsCount ?? 1) + (sessionFinished ? 1 : 0),
          },
        };
      });
      void fetch("/api/dictation/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileAssetId: track.fileAssetId,
          materialId,
          ieltsTestId,
          title: tracks.length > 1 ? `${title} · ${track.label}` : title,
          completedSegments: completed,
          totalSegments: track.segments.length,
          perfectSegments: perfect,
          avgAccuracy: avg,
          sessionFinished,
        }),
      }).catch(() => {});
    },
    [ieltsTestId, materialId, title, tracks.length],
  );

  const checkCurrentAnswer = useCallback(() => {
    if (!currentSeg || !segKey || !currentTrack) return;
    const score = scoreDictationAnswer(currentSeg.text, answer);
    setAnswersByKey((prev) => ({ ...prev, [segKey]: answer }));
    const prevResults = resultsByKeyRef.current;
    const wasAlreadyComplete =
      finishedTracksRef.current.has(currentTrack.id) ||
      (currentTrack.segments.length > 0 &&
        currentTrack.segments.every((s) => Boolean(prevResults[`${currentTrack.id}:${s.id}`])));
    const next = { ...prevResults, [segKey]: score };
    resultsByKeyRef.current = next;
    setResultsByKey(next);
    const isNowComplete =
      currentTrack.segments.length > 0 &&
      currentTrack.segments.every((s) => Boolean(next[`${currentTrack.id}:${s.id}`]));
    const justFinished = isNowComplete && !wasAlreadyComplete;
    if (justFinished) {
      finishedTracksRef.current.add(currentTrack.id);
    }
    persistTrackProgress(currentTrack, next, justFinished);
  }, [answer, currentSeg, currentTrack, persistTrackProgress, segKey]);

  function applyHint() {
    if (!currentSeg) return;
    const expectedWords = currentSeg.text.split(/\s+/).filter(Boolean);
    if (expectedWords.length === 0) return;
    const normalizeWord = (word: string) => {
      const cleaned = word.toLowerCase().replace(/[^a-z0-9']/g, "");
      return cleaned || word.toLowerCase();
    };
    const currentTypedWords = answer.trim() ? answer.trim().split(/\s+/) : [];
    let firstMismatch = 0;
    while (
      firstMismatch < expectedWords.length &&
      firstMismatch < currentTypedWords.length &&
      normalizeWord(currentTypedWords[firstMismatch]) === normalizeWord(expectedWords[firstMismatch])
    ) {
      firstMismatch++;
    }
    if (firstMismatch < expectedWords.length) {
      const nextCount = firstMismatch + 1;
      setHintCount(nextCount);
      setAnswer(
        expectedWords.slice(0, nextCount).join(" ") +
          (nextCount < expectedWords.length ? " " : ""),
      );
      inputRef.current?.focus();
    } else if (hintCount < expectedWords.length) {
      setHintCount(expectedWords.length);
      inputRef.current?.focus();
    }
  }

  async function saveWordToVocab(word: string) {
    if (!vocabEnabled || !currentSeg) return;
    const clean = word
      .replace(/[’‘`]/g, "'")
      .replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "")
      .trim();
    if (!clean || clean.length < 2) return;
    setSavingWord(clean);
    try {
      const res = await fetch("/api/vocab/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: clean,
          exampleSentence: currentSeg.text.slice(0, 480),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showSavedNotice({
          kind: "success",
          text: data.alreadySaved
            ? t.transcript.wordAlreadySaved.replace("{word}", clean)
            : t.transcript.wordSaved.replace("{word}", clean),
        });
      } else {
        showSavedNotice({
          kind: "error",
          text: typeof data?.error === "string" ? data.error : t.transcript.saveWordError,
        });
      }
    } catch {
      showSavedNotice({ kind: "error", text: t.transcript.saveWordError });
    } finally {
      setSavingWord(null);
    }
  }

  // Keyboard shortcuts (never trap Tab so keyboard users can navigate all controls freely)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        playSegment();
      } else if (e.ctrlKey && e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.ctrlKey && e.key === "ArrowRight") {
        e.preventDefault();
        if (segIdx + 1 < segments.length) goToSegment(segIdx + 1);
      } else if (e.ctrlKey && e.key === "ArrowLeft") {
        e.preventDefault();
        if (segIdx > 0) goToSegment(segIdx - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToSegment, playSegment, segIdx, segments.length, togglePlay]);

  const trackStats = useMemo(() => {
    if (!currentTrack) return { completed: 0, total: 0, avgAccuracy: 0 };
    let completed = 0;
    let sum = 0;
    for (const seg of currentTrack.segments) {
      const res = resultsByKey[`${currentTrack.id}:${seg.id}`];
      if (res) {
        completed++;
        sum += res.accuracy;
      }
    }
    return {
      completed,
      total: currentTrack.segments.length,
      avgAccuracy: completed > 0 ? Math.round(sum / completed) : 0,
    };
  }, [currentTrack, resultsByKey]);

  function restartTrack() {
    if (!currentTrack) return;
    stopPlayback();
    finishedTracksRef.current.delete(currentTrack.id);
    const nextResults = { ...resultsByKeyRef.current };
    for (const seg of currentTrack.segments) {
      delete nextResults[`${currentTrack.id}:${seg.id}`];
    }
    resultsByKeyRef.current = nextResults;
    setResultsByKey(nextResults);
    setAnswersByKey((prev) => {
      const next = { ...prev };
      for (const seg of currentTrack.segments) {
        delete next[`${currentTrack.id}:${seg.id}`];
      }
      return next;
    });
    setSegIdx(0);
    setAnswer("");
    setRevealAnswer(false);
    setHintCount(0);
    setShowSummary(false);
  }

  if (!currentTrack || !currentSeg) {
    return null;
  }

  const progressPct =
    segments.length > 0 ? Math.round(((segIdx + 1) / segments.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          href={backHref}
          className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
        </Link>
      </div>

      <PageHeader
        eyebrow={t.dictation.eyebrow}
        title={title}
        subtitle={subtitle || t.dictation.subtitle}
      />

      {tracks.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {tracks.map((tr, idx) => (
            <button
              key={tr.id}
              type="button"
              aria-pressed={idx === trackIdx}
              onClick={() => selectTrack(idx)}
              className={idx === trackIdx ? "vibe-pill vibe-pill-active" : "vibe-pill"}
            >
              {tr.label} ({tr.segments.length})
            </button>
          ))}
        </div>
      )}

      {showSummary ? (
        <Card variation="outlined" padding="1.5rem" className="space-y-5 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] text-vibe-brand">
            <Trophy className="h-7 w-7" />
          </div>
          <div>
            <Heading level={4} className="font-bold">
              {t.dictation.summaryTitle}
            </Heading>
            <p className="mt-1 text-sm text-vibe-sub">{t.dictation.summarySubtitle}</p>
          </div>
          <div className="mx-auto grid max-w-md grid-cols-2 gap-3">
            <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
              <div className="text-xs font-semibold text-vibe-sub">{t.dictation.completedLabel}</div>
              <div className="mt-1 font-mono font-tabular text-2xl font-extrabold text-vibe-ink">
                {trackStats.completed}/{trackStats.total}
              </div>
            </div>
            <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
              <div className="text-xs font-semibold text-vibe-sub">{t.dictation.avgAccuracyLabel}</div>
              <div className="mt-1 font-mono font-tabular text-2xl font-extrabold text-vibe-brand">
                {trackStats.avgAccuracy}%
              </div>
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => setShowSummary(false)}>{t.dictation.reviewSentences}</Button>
            <Button variation="primary" onClick={restartTrack}>
              <RotateCcw className="mr-1.5 h-4 w-4" /> {t.dictation.practiceAgain}
            </Button>
          </div>
        </Card>
      ) : (
        <Card variation="outlined" padding="1.5rem" className="space-y-5">
          {/* Progress header */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge size="small" variation="info" className="font-tabular">
                  {t.dictation.sentenceCounter
                    .replace("{current}", String(segIdx + 1))
                    .replace("{total}", String(segments.length))}
                </Badge>
                <span className="font-mono font-tabular text-xs text-vibe-dim">
                  {formatTimestamp(currentSeg.start)} – {formatTimestamp(currentSeg.end)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-vibe-sub">
                {bestByFileId[currentTrack.fileAssetId] && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-tabular text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Trophy className="h-3 w-3" />
                    {t.dictation.bestScoreBadge}:{" "}
                    <span className="font-mono">
                      {Math.round(bestByFileId[currentTrack.fileAssetId].bestAccuracy)}%
                    </span>
                  </span>
                )}
                <span>
                  {t.dictation.completedLabel}:{" "}
                  <strong className="font-mono font-tabular text-vibe-ink">
                    {trackStats.completed}/{trackStats.total}
                  </strong>
                </span>
                {trackStats.completed > 0 && (
                  <>
                    <span>·</span>
                    <span>
                      {t.dictation.avgAccuracyLabel}:{" "}
                      <strong className="font-mono font-tabular text-vibe-ink">{trackStats.avgAccuracy}%</strong>
                    </span>
                  </>
                )}
              </div>
            </div>
            <progress
              className="vibe-progress w-full"
              value={progressPct}
              max={100}
              aria-label={t.dictation.sentenceCounter
                .replace("{current}", String(segIdx + 1))
                .replace("{total}", String(segments.length))}
            />
          </div>

          {/* Media element & playback controls */}
          <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-4">
            {currentTrack.kind === "video" ? (
              <video
                key={currentTrack.fileAssetId}
                ref={(el) => {
                  mediaRef.current = el;
                }}
                src={`/api/files/${currentTrack.fileAssetId}`}
                playsInline
                preload="auto"
                className="mx-auto max-h-60 w-full rounded-lg bg-black"
              />
            ) : (
              <audio
                key={currentTrack.fileAssetId}
                ref={(el) => {
                  mediaRef.current = el;
                }}
                src={`/api/files/${currentTrack.fileAssetId}`}
                preload="auto"
                className="hidden"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={togglePlay} className="vibe-btn-primary vibe-btn-sm">
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" /> {t.dictation.pauseBtn}
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" /> {t.dictation.playSentenceBtn}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => playSegment()}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> {t.dictation.replayBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setLoopSegment((v) => !v)}
                  aria-pressed={loopSegment}
                  className={loopSegment ? "vibe-btn-primary vibe-btn-sm" : "vibe-btn-secondary vibe-btn-sm"}
                >
                  <Repeat className="h-3.5 w-3.5" /> {t.dictation.loopLabel}
                </button>
              </div>

              <div className="vibe-segmented" role="group" aria-label={t.grading.speedLabel}>
                {SPEEDS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    aria-pressed={speed === sp}
                    onClick={() => {
                      setSpeed(sp);
                      if (mediaRef.current) mediaRef.current.playbackRate = sp;
                    }}
                    className={`vibe-segmented-btn font-mono font-tabular ${
                      speed === sp ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {sp}×
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-vibe-dim">{t.dictation.shortcutHint}</p>
          </div>

          {/* Typing area */}
          <div className="space-y-2.5">
            <label
              htmlFor="dictation-input"
              className="block text-xs font-bold uppercase tracking-wider text-vibe-sub"
            >
              {t.dictation.typeWhatYouHear}
            </label>
            <textarea
              id="dictation-input"
              ref={inputRef}
              rows={3}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (currentResult && answer.trim() === (answersByKey[segKey] ?? "").trim()) {
                    if (segIdx + 1 < segments.length) {
                      goToSegment(segIdx + 1);
                    } else {
                      setShowSummary(true);
                    }
                  } else {
                    checkCurrentAnswer();
                  }
                }
              }}
              placeholder={t.dictation.inputPlaceholder}
              className="vibe-textarea p-3.5 leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="small"
                  variation="primary"
                  isDisabled={!answer.trim()}
                  onClick={checkCurrentAnswer}
                >
                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> {t.dictation.checkBtn}
                </Button>
                <Button size="small" onClick={applyHint}>
                  <Lightbulb className="mr-1.5 h-3.5 w-3.5" /> {t.dictation.hintBtn}
                </Button>
                <Button size="small" onClick={() => setRevealAnswer((v) => !v)}>
                  {revealAnswer ? (
                    <>
                      <EyeOff className="mr-1.5 h-3.5 w-3.5" /> {t.dictation.hideAnswerBtn}
                    </>
                  ) : (
                    <>
                      <Eye className="mr-1.5 h-3.5 w-3.5" /> {t.dictation.showAnswerBtn}
                    </>
                  )}
                </Button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="small"
                  isDisabled={segIdx === 0}
                  onClick={() => goToSegment(segIdx - 1)}
                >
                  <ChevronLeft className="mr-1 h-3.5 w-3.5" /> {t.dictation.prevBtn}
                </Button>
                {segIdx + 1 < segments.length ? (
                  <Button size="small" onClick={() => goToSegment(segIdx + 1)}>
                    {t.dictation.nextBtn} <ChevronRight className="ml-1 h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <Button size="small" variation="primary" onClick={() => setShowSummary(true)}>
                    {t.dictation.finishBtn}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {savedNotice && (
            <div
              role={savedNotice.kind === "error" ? "alert" : "status"}
              aria-live={savedNotice.kind === "error" ? "assertive" : "polite"}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                savedNotice.kind === "error"
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
              }`}
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{savedNotice.text}</span>
            </div>
          )}

          {/* Word-by-word diff feedback */}
          {currentResult && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-vibe-border bg-vibe-canvas p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge
                    size="small"
                    variation={
                      currentResult.accuracy >= 90
                        ? "success"
                        : currentResult.accuracy >= 65
                          ? "warning"
                          : "error"
                    }
                  >
                    {currentResult.accuracy}%
                  </Badge>
                  <span className="text-xs font-semibold text-vibe-ink">
                    {currentResult.isPerfect
                      ? t.dictation.perfectMatch
                      : t.dictation.matchedSummary
                          .replace("{matched}", String(currentResult.matchedWords))
                          .replace("{total}", String(currentResult.totalExpectedWords))}
                  </span>
                </div>
                {vocabEnabled && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-vibe-dim">
                    <BookmarkPlus className="h-3 w-3" /> {t.dictation.clickWordToSave}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 text-sm leading-relaxed">
                {currentResult.tokens.map((tok, idx) => {
                  const baseCls =
                    tok.status === "correct"
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60"
                      : tok.status === "missing"
                        ? "bg-amber-50 text-amber-800 border-amber-300 font-semibold dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/70"
                        : "bg-red-50 text-red-700 border-red-200 line-through dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/60";
                  const canSave = vocabEnabled && Boolean(tok.saveableWord && tok.saveableWord.length >= 2);
                  return canSave ? (
                    <button
                      key={`tok-${idx}`}
                      type="button"
                      disabled={savingWord === tok.saveableWord}
                      onClick={() => void saveWordToVocab(tok.saveableWord!)}
                      className={`inline-flex min-h-[40px] items-center rounded-md border px-1.5 py-0.5 transition hover:opacity-80 sm:min-h-0 ${baseCls}`}
                      title={t.dictation.clickWordToSave}
                    >
                      {tok.text}
                    </button>
                  ) : (
                    <span key={`tok-${idx}`} className={`rounded-md border px-1.5 py-0.5 ${baseCls}`}>
                      {tok.text}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional revealed reference sentence */}
          {revealAnswer && (
            <div className="rounded-xl border border-vibe-border bg-vibe-surface px-4 py-3 text-sm text-vibe-ink">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.dictation.referenceSentence}
              </div>
              <p className="leading-relaxed">{currentSeg.text}</p>
            </div>
          )}

          {/* Sentence navigator pills */}
          <div className="border-t border-vibe-border pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
              <Headphones className="h-3.5 w-3.5" /> {t.dictation.jumpToSentence}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {segments.map((seg, i) => {
                const res = resultsByKey[`${currentTrack.id}:${seg.id}`];
                const isCurr = i === segIdx;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => goToSegment(i)}
                    className={`min-h-[40px] min-w-[2.5rem] rounded-lg border px-2 font-mono font-tabular text-xs font-bold transition sm:min-h-[2.125rem] sm:min-w-[2.125rem] ${
                      isCurr
                        ? "vibe-brand-bg border-transparent"
                        : res
                          ? res.accuracy >= 85
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                          : "border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                    }`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
