"use client";

import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Alert, Badge } from "@aws-amplify/ui-react";
import {
  ArrowDownToLine,
  BookmarkPlus,
  Check,
  FileText,
  Headphones,
  Loader2,
  Mic,
  Pencil,
  Play,
  RefreshCw,
  Repeat,
  Save,
  Search,
  Sparkles,
  Square,
  Subtitles,
  Users,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { createSpeechMediaRecorder } from "@/lib/media/compress";
import {
  buildSegmentPrefixMaxEnd,
  findActiveSegmentId,
  formatTimestamp,
  getDistinctSpeakers,
  parseSubtitleFile,
  type SerializedAudioTranscript,
  type TranscriptSegment,
} from "@/lib/asr/segments";

const SPEAKER_BADGE_PALETTES = [
  "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-300",
  "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300",
  "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300",
  "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-800/70 dark:bg-purple-950/40 dark:text-purple-300",
  "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300",
] as const;

function formatSpeakerDisplayName(rawSpeaker: string, defaultPrefix: string): string {
  const m = /^Speaker\s+(\d+)$/i.exec(rawSpeaker.trim());
  if (m) return `${defaultPrefix} ${m[1]}`;
  return rawSpeaker;
}

interface PreparedTranscriptToken {
  text: string;
  clean: string;
  start: number;
  end: number;
}

const EMPTY_TOKENS: PreparedTranscriptToken[] = [];

interface TranscriptRowLabels {
  jumpToTimestamp: string;
  doubleClickSaveWord: string;
  stopLoopBtn: string;
  loopSentenceBtn: string;
  saveSelectionTooltip: string;
}

const TranscriptSegmentRow = memo(function TranscriptSegmentRow({
  seg,
  tokens,
  hasWordTimings,
  isActive,
  activeTimeSec,
  isLooping,
  savingWord,
  vocabEnabled,
  hasToggleLoop,
  speakerDisplay,
  speakerPaletteClass,
  labels,
  onSeek,
  onWordClick,
  onWordDoubleClick,
  onToggleLoop,
  onSaveSelection,
}: {
  seg: TranscriptSegment;
  tokens: PreparedTranscriptToken[];
  hasWordTimings: boolean;
  isActive: boolean;
  activeTimeSec: number;
  isLooping: boolean;
  savingWord: string | null;
  vocabEnabled: boolean;
  hasToggleLoop: boolean;
  speakerDisplay?: string;
  speakerPaletteClass?: string;
  labels: TranscriptRowLabels;
  onSeek: (sec: number) => void;
  onWordClick: (
    e: React.MouseEvent<HTMLButtonElement>,
    token: PreparedTranscriptToken,
    segText: string,
  ) => void;
  onWordDoubleClick: (
    e: React.MouseEvent<HTMLButtonElement>,
    token: PreparedTranscriptToken,
    segText: string,
  ) => void;
  onToggleLoop: (seg: TranscriptSegment, currentlyLooping: boolean) => void;
  onSaveSelection: (seg: TranscriptSegment) => void;
}) {
  return (
    <div
      data-seg-id={seg.id}
      className={`flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
        isActive
          ? "bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] text-vibe-ink"
          : "hover:bg-vibe-muted/60 text-vibe-sub"
      }`}
    >
      <button
        type="button"
        onClick={() => onSeek(seg.start)}
        className="mt-0.5 inline-flex min-h-[40px] shrink-0 items-center rounded bg-vibe-canvas px-1.5 py-0.5 font-mono font-tabular text-[10px] font-bold text-vibe-brand hover:underline sm:min-h-0"
        title={labels.jumpToTimestamp}
      >
        {formatTimestamp(seg.start)}
      </button>
      <div className="min-w-0 flex-1 leading-relaxed text-vibe-ink">
        {speakerDisplay && speakerPaletteClass && (
          <div className="mb-0.5">
            <span
              className={`inline-flex max-w-full items-center truncate rounded-full border px-2 py-0.5 text-[10px] font-bold leading-tight ${speakerPaletteClass}`}
            >
              {speakerDisplay}
            </span>
          </div>
        )}
        {tokens.map((w, wi) => {
          const isWordActive =
            hasWordTimings &&
            isActive &&
            activeTimeSec >= Math.max(0, w.start - 0.05) &&
            activeTimeSec <= w.end + 0.08;
          return (
            <span key={`${seg.id}-w-${wi}`}>
              <button
                type="button"
                data-active-word={isWordActive ? "true" : undefined}
                disabled={savingWord === w.clean}
                onClick={(e) => onWordClick(e, w, seg.text)}
                onDoubleClick={(e) => onWordDoubleClick(e, w, seg.text)}
                className={`inline rounded px-0.5 text-left transition-colors ${
                  isWordActive
                    ? "bg-vibe-primary font-semibold text-white"
                    : "hover:bg-[var(--vibe-primary-soft,rgba(29,78,137,0.14))] hover:text-vibe-brand"
                }`}
                title={
                  hasWordTimings
                    ? `${formatTimestamp(w.start)}${vocabEnabled && w.clean.length >= 2 ? ` · ${labels.doubleClickSaveWord}` : ""}`
                    : vocabEnabled && w.clean.length >= 2
                      ? labels.doubleClickSaveWord
                      : labels.jumpToTimestamp
                }
              >
                {w.text}
              </button>{" "}
            </span>
          );
        })}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {hasToggleLoop && (
          <button
            type="button"
            aria-pressed={isLooping}
            onClick={(e) => {
              e.stopPropagation();
              onToggleLoop(seg, isLooping);
            }}
            className={
              isLooping
                ? "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-primary"
                : "vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
            }
            title={isLooping ? labels.stopLoopBtn : labels.loopSentenceBtn}
            aria-label={isLooping ? labels.stopLoopBtn : labels.loopSentenceBtn}
          >
            <Repeat className="h-3.5 w-3.5" />
          </button>
        )}
        {vocabEnabled && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSaveSelection(seg)}
            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost hidden sm:inline-flex"
            title={labels.saveSelectionTooltip}
            aria-label={labels.saveSelectionTooltip}
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
});

export function SyncedTranscriptPanel({
  fileAssetId,
  dictationHref,
  canManage,
  transcriptionEnabled,
  vocabEnabled = true,
  currentTimeSec = 0,
  onSeekTo,
  onTranscriptReadyChange,
  onCaptionsUpdated,
  fallbackText = null,
  compact = false,
  loopSegment = null,
  onToggleLoopSegment,
}: {
  fileAssetId: string;
  dictationHref?: string | null;
  canManage: boolean;
  transcriptionEnabled: boolean;
  vocabEnabled?: boolean;
  currentTimeSec?: number;
  onSeekTo?: (sec: number) => void;
  onTranscriptReadyChange?: (ready: boolean) => void;
  onCaptionsUpdated?: () => void;
  fallbackText?: string | null;
  compact?: boolean;
  loopSegment?: TranscriptSegment | null;
  onToggleLoopSegment?: (seg: TranscriptSegment | null) => void;
}) {
  const { t } = useLocale();
  const [loading, setLoading] = useState(true);
  const [serverEnabled, setServerEnabled] = useState(transcriptionEnabled);
  const [transcript, setTranscript] = useState<SerializedAudioTranscript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [triggering, setTriggering] = useState(false);

  // Inline edit state
  const [editing, setEditing] = useState(false);
  const [draftSegments, setDraftSegments] = useState<TranscriptSegment[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [uploadingSubtitles, setUploadingSubtitles] = useState(false);
  const subtitleInputRef = useRef<HTMLInputElement>(null);

  // Speaker rename state (teachers/admins on multi-speaker transcripts)
  const renameFieldId = useId();
  const [renamingSpeakers, setRenamingSpeakers] = useState(false);
  const [speakerDraftMap, setSpeakerDraftMap] = useState<Record<string, string>>({});
  const [savingSpeakerNames, setSavingSpeakerNames] = useState(false);

  // Transcript search, auto-follow & quick vocab save
  const [query, setQuery] = useState("");
  const [autoFollow, setAutoFollow] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savingWord, setSavingWord] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showSavedNotice = useCallback((text: string, ms = 2800) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setSavedNotice(text);
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setSavedNotice(null);
    }, ms);
  }, []);

  // Micro-shadowing recorder for A/B looped sentence
  const [loopRecording, setLoopRecording] = useState(false);
  const [loopVoiceUrl, setLoopVoiceUrl] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const loopRecGenRef = useRef(0);
  const loopStartingRef = useRef(false);
  const loopRecorderRef = useRef<MediaRecorder | null>(null);
  const loopStreamRef = useRef<MediaStream | null>(null);
  const loopChunksRef = useRef<Blob[]>([]);
  const loopVoiceUrlRef = useRef<string | null>(null);
  const loopAudioElRef = useRef<HTMLAudioElement | null>(null);

  const stopLoopRecorder = useCallback((discard = false) => {
    if (discard) {
      loopRecGenRef.current += 1;
    }
    const rec = loopRecorderRef.current;
    if (rec) {
      if (discard) rec.onstop = null;
      if (rec.state !== "inactive") {
        try {
          rec.stop();
        } catch {}
      }
      loopRecorderRef.current = null;
    }
    if (loopStreamRef.current) {
      loopStreamRef.current.getTracks().forEach((tr) => tr.stop());
      loopStreamRef.current = null;
    }
    setLoopRecording(false);
  }, []);

  const clearLoopVoice = useCallback(() => {
    if (loopAudioElRef.current) {
      loopAudioElRef.current.pause();
      loopAudioElRef.current = null;
    }
    if (loopVoiceUrlRef.current) {
      URL.revokeObjectURL(loopVoiceUrlRef.current);
      loopVoiceUrlRef.current = null;
    }
    setLoopVoiceUrl(null);
  }, []);

  useEffect(() => {
    stopLoopRecorder(true);
    clearLoopVoice();
  }, [loopSegment?.id, fileAssetId, stopLoopRecorder, clearLoopVoice]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopLoopRecorder(true);
      clearLoopVoice();
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, [stopLoopRecorder, clearLoopVoice]);

  async function toggleLoopRecord() {
    if (loopRecording) {
      stopLoopRecorder(false);
      return;
    }
    if (loopStartingRef.current) return;
    loopStartingRef.current = true;
    const gen = ++loopRecGenRef.current;
    clearLoopVoice();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || loopRecGenRef.current !== gen) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      loopStreamRef.current = stream;
      loopChunksRef.current = [];
      const rec = createSpeechMediaRecorder(stream);
      loopRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) loopChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        if (loopStreamRef.current === stream) {
          stream.getTracks().forEach((tr) => tr.stop());
          loopStreamRef.current = null;
        }
        if (!mountedRef.current || loopRecGenRef.current !== gen) return;
        const blob = new Blob(loopChunksRef.current, { type: rec.mimeType || "audio/webm" });
        if (blob.size > 0) {
          if (loopVoiceUrlRef.current) URL.revokeObjectURL(loopVoiceUrlRef.current);
          const url = URL.createObjectURL(blob);
          loopVoiceUrlRef.current = url;
          setLoopVoiceUrl(url);
        }
      };
      rec.start();
      setLoopRecording(true);
    } catch {
      if (mountedRef.current && loopRecGenRef.current === gen) {
        setLoopRecording(false);
      }
    } finally {
      loopStartingRef.current = false;
    }
  }

  function playLoopVoice() {
    if (!loopVoiceUrlRef.current) return;
    if (loopAudioElRef.current) loopAudioElRef.current.pause();
    const audio = new Audio(loopVoiceUrlRef.current);
    loopAudioElRef.current = audio;
    void audio.play().catch(() => {});
  }

  // Keep callbacks & scroll state in refs so playback ticks or parent re-renders NEVER trigger re-fetches
  const onReadyRef = useRef(onTranscriptReadyChange);
  const onCaptionsUpdatedRef = useRef(onCaptionsUpdated);
  const onSeekToRef = useRef(onSeekTo);
  const onToggleLoopSegmentRef = useRef(onToggleLoopSegment);
  const loadErrorRef = useRef(t.transcript.loadError);
  const lastNotifiedReadyRef = useRef<boolean | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollGenerationRef = useRef(0);
  const clickSeekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onReadyRef.current = onTranscriptReadyChange;
  }, [onTranscriptReadyChange]);

  useEffect(() => {
    onCaptionsUpdatedRef.current = onCaptionsUpdated;
  }, [onCaptionsUpdated]);

  useEffect(() => {
    onSeekToRef.current = onSeekTo;
  }, [onSeekTo]);

  useEffect(() => {
    onToggleLoopSegmentRef.current = onToggleLoopSegment;
  }, [onToggleLoopSegment]);

  useEffect(() => {
    loadErrorRef.current = t.transcript.loadError;
  }, [t.transcript.loadError]);

  const notifyReadyIfChanged = useCallback((ready: boolean) => {
    if (lastNotifiedReadyRef.current !== ready) {
      lastNotifiedReadyRef.current = ready;
      onReadyRef.current?.(ready);
    }
  }, []);

  const fetchTranscript = useCallback(
    async (expectedGen?: number) => {
      try {
        const res = await fetch(`/api/files/${fileAssetId}/transcript`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (expectedGen !== undefined && pollGenerationRef.current !== expectedGen) {
          return null;
        }
        if (!res.ok) {
          setError(data.error ?? loadErrorRef.current);
          return null;
        }
        if (typeof data.enabled === "boolean") {
          setServerEnabled(data.enabled);
        }
        const next = (data.transcript as SerializedAudioTranscript | null) ?? null;
        setTranscript(next);
        const nextReady = Boolean(next && next.status === "READY" && next.segments.length > 0);
        notifyReadyIfChanged(nextReady);
        return next;
      } catch {
        if (expectedGen === undefined || pollGenerationRef.current === expectedGen) {
          setError(loadErrorRef.current);
        }
        return null;
      } finally {
        if (expectedGen === undefined || pollGenerationRef.current === expectedGen) {
          setLoading(false);
        }
      }
    },
    [fileAssetId, notifyReadyIfChanged],
  );

  // Only reset & fetch when fileAssetId changes — never on playback or parent re-renders
  useEffect(() => {
    const gen = ++pollGenerationRef.current;
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    lastNotifiedReadyRef.current = null;
    setLoading(true);
    setError(null);
    setEditing(false);
    setRenamingSpeakers(false);
    setSpeakerDraftMap({});
    setQuery("");

    async function run() {
      const result = await fetchTranscript(gen);
      if (pollGenerationRef.current !== gen) return;
      if (result && (result.status === "QUEUED" || result.status === "PROCESSING")) {
        pollTimerRef.current = setTimeout(run, 3000);
      }
    }

    void run();
    return () => {
      pollGenerationRef.current += 1;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      if (clickSeekTimerRef.current) {
        clearTimeout(clickSeekTimerRef.current);
        clickSeekTimerRef.current = null;
      }
    };
  }, [fetchTranscript]);

  async function triggerTranscription(force = false) {
    const gen = ++pollGenerationRef.current;
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setTriggering(true);
    setRenamingSpeakers(false);
    setSpeakerDraftMap({});
    setError(null);
    try {
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = await res.json().catch(() => ({}));
      if (pollGenerationRef.current !== gen) return;
      if (!res.ok) {
        setError(data.error ?? t.transcript.generateError);
        return;
      }
      const next = (data.transcript as SerializedAudioTranscript | null) ?? null;
      setTranscript(next);
      const nextReady = Boolean(next && next.status === "READY" && next.segments.length > 0);
      notifyReadyIfChanged(nextReady);
      if (nextReady) {
        onCaptionsUpdatedRef.current?.();
      } else if (next && (next.status === "QUEUED" || next.status === "PROCESSING")) {
        const poll = async () => {
          if (pollGenerationRef.current !== gen) return;
          const latest = await fetchTranscript(gen);
          if (pollGenerationRef.current !== gen) return;
          if (latest && (latest.status === "QUEUED" || latest.status === "PROCESSING")) {
            pollTimerRef.current = setTimeout(poll, 3000);
          } else if (latest && latest.status === "READY") {
            onCaptionsUpdatedRef.current?.();
          }
        };
        pollTimerRef.current = setTimeout(poll, 3000);
      }
    } catch {
      if (pollGenerationRef.current === gen) {
        setError(t.transcript.generateError);
      }
    } finally {
      if (pollGenerationRef.current === gen) {
        setTriggering(false);
      }
    }
  }

  function startEditing() {
    if (!transcript) return;
    setRenamingSpeakers(false);
    setDraftSegments(transcript.segments.map((s) => ({ ...s })));
    setEditing(true);
    setError(null);
  }

  function toggleRenameSpeakers() {
    if (!transcript) return;
    if (renamingSpeakers) {
      setRenamingSpeakers(false);
      return;
    }
    const speakers = getDistinctSpeakers(transcript.segments);
    const initial: Record<string, string> = {};
    for (const spk of speakers) {
      initial[spk] = formatSpeakerDisplayName(spk, t.materials.speakerDefaultPrefix);
    }
    setSpeakerDraftMap(initial);
    setRenamingSpeakers(true);
    setError(null);
  }

  async function applySpeakerRenames() {
    if (!transcript) return;
    const speakers = getDistinctSpeakers(transcript.segments);
    const renames: Record<string, string> = {};
    for (const spk of speakers) {
      const defaultDisplayed = formatSpeakerDisplayName(spk, t.materials.speakerDefaultPrefix);
      const nextName = (speakerDraftMap[spk] ?? "").trim().slice(0, 40);
      if (nextName && nextName !== spk && nextName !== defaultDisplayed) {
        renames[spk] = nextName;
      }
    }
    if (Object.keys(renames).length === 0) {
      setRenamingSpeakers(false);
      return;
    }
    setSavingSpeakerNames(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speakerRenames: renames }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.transcript.saveError);
        return;
      }
      const updated = data.transcript as SerializedAudioTranscript;
      setTranscript(updated);
      setRenamingSpeakers(false);
      notifyReadyIfChanged(updated.status === "READY" && updated.segments.length > 0);
      onCaptionsUpdatedRef.current?.();
    } catch {
      setError(t.transcript.saveError);
    } finally {
      setSavingSpeakerNames(false);
    }
  }

  async function saveEdits() {
    if (!transcript) return;
    const cleaned = draftSegments
      .map((s, idx) => ({ ...s, index: idx, text: s.text.trim() }))
      .filter((s) => s.text.length > 0);
    if (cleaned.length === 0) {
      setError(t.transcript.emptyEditError);
      return;
    }
    setSavingEdit(true);
    setError(null);
    try {
      const originalById = new Map(transcript.segments.map((orig) => [orig.id, orig]));
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: cleaned.map((s) => {
            const orig = originalById.get(s.id);
            let wordsPayload: TranscriptSegment["words"] | undefined;
            if (orig && orig.words && orig.words.length > 0) {
              if (orig.text.trim() === s.text) {
                wordsPayload = orig.words;
              } else {
                const newTokens = s.text.split(/\s+/).filter(Boolean);
                if (newTokens.length === orig.words.length) {
                  wordsPayload = orig.words.map((w, i) => ({
                    ...w,
                    text: newTokens[i],
                  }));
                }
              }
            }
            return {
              id: s.id,
              start: s.start,
              end: s.end,
              text: s.text,
              ...(s.speaker ? { speaker: s.speaker } : {}),
              ...(wordsPayload ? { words: wordsPayload } : {}),
            };
          }),
          fullText: cleaned.map((s) => s.text).join(" "),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.transcript.saveError);
        return;
      }
      const updated = data.transcript as SerializedAudioTranscript;
      setTranscript(updated);
      setEditing(false);
      notifyReadyIfChanged(updated.status === "READY" && updated.segments.length > 0);
      onCaptionsUpdatedRef.current?.();
    } catch {
      setError(t.transcript.saveError);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSubtitleFileChange(file: File | null) {
    if (!file) return;
    setUploadingSubtitles(true);
    setError(null);
    try {
      const raw = await file.text();
      const parsedSegments = parseSubtitleFile(raw);
      if (parsedSegments.length === 0) {
        setError(t.transcript.invalidSubtitleFile);
        return;
      }
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: parsedSegments.map((s) => ({
            id: s.id,
            start: s.start,
            end: s.end,
            text: s.text,
            ...(s.speaker ? { speaker: s.speaker } : {}),
          })),
          fullText: parsedSegments.map((s) => s.text).join(" "),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.transcript.saveError);
        return;
      }
      const updated = data.transcript as SerializedAudioTranscript;
      setTranscript(updated);
      setEditing(false);
      setRenamingSpeakers(false);
      setSpeakerDraftMap({});
      notifyReadyIfChanged(true);
      onCaptionsUpdatedRef.current?.();
      showSavedNotice(t.transcript.subtitlesUploaded, 3000);
    } catch {
      setError(t.transcript.saveError);
    } finally {
      setUploadingSubtitles(false);
      if (subtitleInputRef.current) subtitleInputRef.current.value = "";
    }
  }

  const saveWordToVocab = useCallback(
    async (rawWord: string, exampleSentence: string) => {
      const clean = rawWord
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
            exampleSentence: exampleSentence.slice(0, 480),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          showSavedNotice(
            data.alreadySaved
              ? t.transcript.wordAlreadySaved.replace("{word}", clean)
              : t.transcript.wordSaved.replace("{word}", clean),
            2800,
          );
        } else {
          setError(typeof data?.error === "string" ? data.error : t.transcript.saveWordError);
        }
      } catch {
        setError(t.transcript.saveWordError);
      } finally {
        setSavingWord(null);
      }
    },
    [
      showSavedNotice,
      t.transcript.wordAlreadySaved,
      t.transcript.wordSaved,
      t.transcript.saveWordError,
    ],
  );

  const handleRowSeek = useCallback((sec: number) => {
    onSeekToRef.current?.(sec);
  }, []);

  const handleRowWordClick = useCallback(
    (
      e: React.MouseEvent<HTMLButtonElement>,
      token: PreparedTranscriptToken,
      segText: string,
    ) => {
      e.stopPropagation();
      if (vocabEnabled && (e.altKey || e.shiftKey) && token.clean.length >= 2) {
        if (clickSeekTimerRef.current) {
          clearTimeout(clickSeekTimerRef.current);
          clickSeekTimerRef.current = null;
        }
        void saveWordToVocab(token.text, segText);
        return;
      }
      if (vocabEnabled && token.clean.length >= 2) {
        if (clickSeekTimerRef.current) {
          clearTimeout(clickSeekTimerRef.current);
          clickSeekTimerRef.current = null;
        }
        if (e.detail >= 2) return;
        const seekTarget = token.start;
        clickSeekTimerRef.current = setTimeout(() => {
          clickSeekTimerRef.current = null;
          onSeekToRef.current?.(seekTarget);
        }, 220);
      } else {
        onSeekToRef.current?.(token.start);
      }
    },
    [vocabEnabled, saveWordToVocab],
  );

  const handleRowWordDoubleClick = useCallback(
    (
      e: React.MouseEvent<HTMLButtonElement>,
      token: PreparedTranscriptToken,
      segText: string,
    ) => {
      if (!vocabEnabled || token.clean.length < 2) return;
      e.stopPropagation();
      if (clickSeekTimerRef.current) {
        clearTimeout(clickSeekTimerRef.current);
        clickSeekTimerRef.current = null;
      }
      void saveWordToVocab(token.text, segText);
    },
    [vocabEnabled, saveWordToVocab],
  );

  const handleRowToggleLoop = useCallback(
    (seg: TranscriptSegment, currentlyLooping: boolean) => {
      onToggleLoopSegmentRef.current?.(currentlyLooping ? null : seg);
    },
    [],
  );

  const handleRowSaveSelection = useCallback(
    (seg: TranscriptSegment) => {
      const selected = window.getSelection()?.toString().trim();
      if (selected && selected.length <= 60) {
        void saveWordToVocab(selected, seg.text);
      } else {
        onSeekToRef.current?.(seg.start);
      }
    },
    [saveWordToVocab],
  );

  const rowLabels = useMemo<TranscriptRowLabels>(
    () => ({
      jumpToTimestamp: t.transcript.jumpToTimestamp,
      doubleClickSaveWord: t.transcript.doubleClickSaveWord,
      stopLoopBtn: t.transcript.stopLoopBtn,
      loopSentenceBtn: t.transcript.loopSentenceBtn,
      saveSelectionTooltip: t.transcript.saveSelectionTooltip,
    }),
    [
      t.transcript.jumpToTimestamp,
      t.transcript.doubleClickSaveWord,
      t.transcript.stopLoopBtn,
      t.transcript.loopSentenceBtn,
      t.transcript.saveSelectionTooltip,
    ],
  );

  const preparedTokensBySegId = useMemo(() => {
    const map = new Map<string, { tokens: PreparedTranscriptToken[]; hasWordTimings: boolean }>();
    if (!transcript) return map;
    for (const seg of transcript.segments) {
      const hasWordTimings = Boolean(seg.words && seg.words.length > 0);
      const rawWords = hasWordTimings
        ? seg.words!
        : seg.text.split(/\s+/).map((wordText) => ({
            text: wordText,
            start: seg.start,
            end: seg.end,
          }));
      map.set(seg.id, {
        hasWordTimings,
        tokens: rawWords.map((w) => ({
          text: w.text,
          clean: w.text.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, ""),
          start: w.start,
          end: w.end,
        })),
      });
    }
    return map;
  }, [transcript]);

  const sortedSegments = useMemo(() => {
    const segs = transcript?.segments;
    if (!segs || segs.length <= 1) return segs ?? [];
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].start < segs[i - 1].start) {
        return [...segs].sort((a, b) => a.start - b.start);
      }
    }
    return segs;
  }, [transcript]);

  const prefixMaxEnd = useMemo(() => buildSegmentPrefixMaxEnd(sortedSegments), [sortedSegments]);

  const activeSegmentId = useMemo(() => {
    if (!transcript || transcript.status !== "READY" || currentTimeSec < 0) return null;
    return findActiveSegmentId(sortedSegments, currentTimeSec, prefixMaxEnd);
  }, [transcript, sortedSegments, prefixMaxEnd, currentTimeSec]);

  const activeWordKey = useMemo(() => {
    if (!activeSegmentId) return null;
    const prepared = preparedTokensBySegId.get(activeSegmentId);
    if (!prepared?.hasWordTimings) return `${activeSegmentId}:seg`;
    for (let i = 0; i < prepared.tokens.length; i++) {
      const w = prepared.tokens[i];
      if (
        currentTimeSec >= Math.max(0, w.start - 0.05) &&
        currentTimeSec <= w.end + 0.08
      ) {
        return `${activeSegmentId}:${i}`;
      }
    }
    return `${activeSegmentId}:seg`;
  }, [activeSegmentId, preparedTokensBySegId, currentTimeSec]);

  // Smoothly follow the active highlighted word/segment inside the transcript box unless disabled
  useEffect(() => {
    if (!autoFollow || !activeSegmentId || query.trim() || editing) return;
    const box = listRef.current;
    if (!box) return;
    const targetEl =
      box.querySelector<HTMLElement>('[data-active-word="true"]') ??
      box.querySelector<HTMLElement>(`[data-seg-id="${activeSegmentId}"]`);
    if (!targetEl) return;
    const boxRect = box.getBoundingClientRect();
    const elRect = targetEl.getBoundingClientRect();
    const relTop = elRect.top - boxRect.top + box.scrollTop;
    const relBottom = elRect.bottom - boxRect.top + box.scrollTop;
    const topMargin = 20;
    const bottomMargin = 24;
    if (relTop < box.scrollTop + topMargin || relBottom > box.scrollTop + box.clientHeight - bottomMargin) {
      box.scrollTo({
        top: Math.max(0, relTop - box.clientHeight * 0.35),
        behavior: "smooth",
      });
    }
  }, [autoFollow, activeSegmentId, activeWordKey, query, editing]);

  const distinctSpeakers = useMemo(
    () => getDistinctSpeakers(transcript?.segments ?? []),
    [transcript],
  );
  const hasMultipleSpeakers = distinctSpeakers.length >= 2;
  const speakerIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    distinctSpeakers.forEach((name, idx) => map.set(name, idx));
    return map;
  }, [distinctSpeakers]);

  const filteredSegments = useMemo(() => {
    if (!transcript) return [];
    const q = query.trim().toLowerCase();
    if (!q) return transcript.segments;
    return transcript.segments.filter((s) => {
      if (s.text.toLowerCase().includes(q)) return true;
      if (s.speaker) {
        if (s.speaker.toLowerCase().includes(q)) return true;
        const localized = formatSpeakerDisplayName(s.speaker, t.materials.speakerDefaultPrefix);
        if (localized.toLowerCase().includes(q)) return true;
      }
      return false;
    });
  }, [transcript, query, t.materials.speakerDefaultPrefix]);

  const isBusy =
    triggering || transcript?.status === "QUEUED" || transcript?.status === "PROCESSING";
  const isReady = transcript?.status === "READY" && transcript.segments.length > 0;
  const effectiveEnabled = transcriptionEnabled && serverEnabled;

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-vibe-border bg-vibe-canvas px-4 py-3 text-xs text-vibe-sub">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>{t.transcript.loading}</span>
      </div>
    );
  }

  // Hide panel completely for students if no synced transcript AND no fallback text exist
  if (!transcript && !canManage) {
    if (fallbackText?.trim()) {
      return (
        <div
          className={`overflow-y-auto whitespace-pre-wrap rounded-xl border border-vibe-border bg-vibe-surface px-4 py-3 text-sm leading-relaxed text-vibe-ink ${
            compact ? "max-h-52" : "max-h-64"
          }`}
        >
          {fallbackText}
        </div>
      );
    }
    return null;
  }

  return (
    <div
      className={`rounded-xl border border-vibe-border bg-vibe-canvas ${
        compact ? "space-y-2.5 p-3" : "space-y-3 p-4"
      }`}
    >
      {(!compact || canManage || isBusy || transcript?.status === "FAILED") && (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 text-vibe-brand" />
          <span className="text-sm font-bold text-vibe-ink">{t.transcript.panelTitle}</span>
          {isReady && (
            <Badge size="small" variation="success">
              {t.transcript.statusReady}
            </Badge>
          )}
          {transcript?.status === "QUEUED" && (
            <Badge size="small" variation="info">
              {t.transcript.statusQueued}
            </Badge>
          )}
          {transcript?.status === "PROCESSING" && (
            <Badge size="small" variation="warning">
              {t.transcript.statusProcessing}
            </Badge>
          )}
          {transcript?.editedByTeacher && isReady && (
            <Badge size="small">{t.transcript.editedBadge}</Badge>
          )}
          {isReady && hasMultipleSpeakers && (
            <Badge size="small" className="font-tabular">
              {t.materials.speakersCountBadge.replace("{count}", String(distinctSpeakers.length))}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isReady && dictationHref && (
            <Link href={dictationHref} className="vibe-btn-primary vibe-btn-sm">
              <Headphones className="h-3.5 w-3.5" /> {t.dictation.practiceBtn}
            </Link>
          )}

          {canManage && isReady && hasMultipleSpeakers && !editing && (
            <button
              type="button"
              aria-pressed={renamingSpeakers}
              onClick={toggleRenameSpeakers}
              className={
                renamingSpeakers ? "vibe-btn-primary vibe-btn-sm" : "vibe-btn-secondary vibe-btn-sm"
              }
            >
              <Users className="h-3.5 w-3.5" /> {t.materials.renameSpeakersBtn}
            </button>
          )}

          {canManage && isReady && !editing && (
            <button
              type="button"
              onClick={startEditing}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <Pencil className="h-3.5 w-3.5" /> {t.common.edit}
            </button>
          )}

          {canManage && !isBusy && !editing && (
            <>
              <input
                ref={subtitleInputRef}
                type="file"
                accept=".vtt,.srt,text/vtt,application/x-subrip"
                className="hidden"
                onChange={(e) => void handleSubtitleFileChange(e.target.files?.[0] ?? null)}
              />
              <button
                type="button"
                disabled={uploadingSubtitles}
                onClick={() => subtitleInputRef.current?.click()}
                className="vibe-btn-secondary vibe-btn-sm disabled:opacity-60"
              >
                {uploadingSubtitles ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Subtitles className="h-3.5 w-3.5" />
                )}{" "}
                {t.transcript.uploadSubtitlesBtn}
              </button>
            </>
          )}

          {canManage && effectiveEnabled && !isBusy && !editing && (
            <button
              type="button"
              onClick={() => void triggerTranscription(Boolean(transcript))}
              className={
                isReady ? "vibe-btn-secondary vibe-btn-sm" : "vibe-btn-primary vibe-btn-sm"
              }
            >
              {isReady ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5" /> {t.transcript.regenerateBtn}
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" /> {t.transcript.generateBtn}
                </>
              )}
            </button>
          )}
        </div>
      </div>
      )}

      {error && (
        <Alert variation="error" isDismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {savedNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300"
        >
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {isBusy && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-lg border border-vibe-border bg-vibe-surface px-3.5 py-3 text-xs text-vibe-sub"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-vibe-brand" />
          <span>{t.transcript.processingNotice}</span>
        </div>
      )}

      {!isBusy && transcript?.status === "FAILED" && (
        <Alert variation="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {transcript.errorMessage === "CANCELLED_BY_ADMIN" ||
              transcript.errorMessage === "Cancelled by administrator."
                ? t.admin.transcriptCancelledByAdmin
                : transcript.errorMessage || t.transcript.failedFallback}
            </span>
            {canManage && effectiveEnabled && (
              <button
                type="button"
                onClick={() => void triggerTranscription(true)}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <RefreshCw className="h-3.5 w-3.5" /> {t.transcript.retryBtn}
              </button>
            )}
          </div>
        </Alert>
      )}

      {!isBusy && !transcript && canManage && (
        <p className="text-xs text-vibe-sub">
          {effectiveEnabled ? t.transcript.emptyHint : t.transcript.uploadOnlyHint}
        </p>
      )}

      {!isBusy && !isReady && !canManage && fallbackText?.trim() && (
        <div
          className={`overflow-y-auto whitespace-pre-wrap rounded-lg border border-vibe-border bg-vibe-surface px-3.5 py-2.5 text-sm leading-relaxed text-vibe-ink ${
            compact ? "max-h-52" : "max-h-60"
          }`}
        >
          {fallbackText}
        </div>
      )}

      {isReady && editing && (
        <div className="space-y-3">
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {draftSegments.map((seg, idx) => (
              <div key={seg.id} className="flex items-center gap-2">
                <span className="w-12 shrink-0 font-mono font-tabular text-[11px] text-vibe-dim">
                  {formatTimestamp(seg.start)}
                </span>
                <input
                  type="text"
                  aria-label={`${t.common.edit} ${formatTimestamp(seg.start)}`}
                  value={seg.text}
                  onChange={(e) =>
                    setDraftSegments((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)),
                    )
                  }
                  className="vibe-input vibe-input-sm flex-1"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => setEditing(false)}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <X className="h-3.5 w-3.5" /> {t.common.cancel}
            </button>
            <button
              type="button"
              disabled={savingEdit}
              onClick={() => void saveEdits()}
              className="vibe-btn-primary vibe-btn-sm disabled:opacity-60"
            >
              {savingEdit ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}{" "}
              {t.common.save}
            </button>
          </div>
        </div>
      )}

      {isReady && !editing && (
        <div className="space-y-2.5">
          {canManage && hasMultipleSpeakers && renamingSpeakers && (
            <div className="space-y-2.5 rounded-lg border border-vibe-border bg-vibe-surface p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-vibe-ink">
                  <Users className="h-3.5 w-3.5 text-vibe-brand" />
                  {t.materials.renameSpeakersTitle}
                </span>
                <button
                  type="button"
                  disabled={savingSpeakerNames}
                  onClick={() => setRenamingSpeakers(false)}
                  aria-label={t.common.cancel}
                  title={t.common.cancel}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {distinctSpeakers.map((spk, idx) => {
                  const inputId = `${renameFieldId}-${idx}`;
                  const palette = SPEAKER_BADGE_PALETTES[idx % SPEAKER_BADGE_PALETTES.length];
                  return (
                    <div key={spk} className="flex min-w-0 items-center gap-2">
                      <label htmlFor={inputId} className="shrink-0">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold leading-tight ${palette}`}
                        >
                          {formatSpeakerDisplayName(spk, t.materials.speakerDefaultPrefix)}
                        </span>
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        maxLength={40}
                        value={speakerDraftMap[spk] ?? ""}
                        placeholder={t.materials.renameSpeakerPh}
                        onChange={(e) =>
                          setSpeakerDraftMap((prev) => ({ ...prev, [spk]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void applySpeakerRenames();
                          }
                        }}
                        className="vibe-input vibe-input-sm min-w-0 flex-1"
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingSpeakerNames}
                  onClick={() => setRenamingSpeakers(false)}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <X className="h-3.5 w-3.5" /> {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={savingSpeakerNames}
                  onClick={() => void applySpeakerRenames()}
                  className="vibe-btn-primary vibe-btn-sm disabled:opacity-60"
                >
                  {savingSpeakerNames ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}{" "}
                  {t.materials.applySpeakerNamesBtn}
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] text-vibe-dim">
                {vocabEnabled ? t.transcript.clickLineAndWordHint : t.transcript.clickLineHint}
              </p>
              {compact && !canManage && hasMultipleSpeakers && (
                <Badge size="small" className="font-tabular">
                  {t.materials.speakersCountBadge.replace("{count}", String(distinctSpeakers.length))}
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onSeekTo && (
                <button
                  type="button"
                  aria-pressed={autoFollow}
                  title={t.transcript.autoFollowTooltip}
                  onClick={() => setAutoFollow((prev) => !prev)}
                  className={autoFollow ? "vibe-pill vibe-pill-active" : "vibe-pill"}
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  {t.transcript.autoFollowLabel}
                </button>
              )}
              {transcript.segments.length > 6 && (
                <div className="relative min-w-0 w-full sm:w-52">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
                  <input
                    type="text"
                    enterKeyHint="search"
                    aria-label={t.transcript.searchPlaceholder}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t.transcript.searchPlaceholder}
                    className="vibe-input vibe-input-sm pl-9"
                  />
                </div>
              )}
            </div>
          </div>

          {loopSegment && onToggleLoopSegment && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-vibe-primary/40 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] px-3 py-2 text-xs">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Repeat className="h-3.5 w-3.5 shrink-0 text-vibe-brand" />
                <span className="truncate font-semibold text-vibe-ink">
                  {t.transcript.loopingBanner}: &ldquo;{loopSegment.text}&rdquo;
                </span>
                <span className="shrink-0 font-mono font-tabular text-[11px] text-vibe-sub">
                  {formatTimestamp(loopSegment.start)}–{formatTimestamp(loopSegment.end)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void toggleLoopRecord()}
                  className={
                    loopRecording
                      ? "vibe-btn-danger vibe-btn-sm"
                      : "vibe-btn-secondary vibe-btn-sm"
                  }
                >
                  {loopRecording ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      {t.transcript.loopStopRecordBtn}
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" />
                      {t.transcript.loopRecordBtn}
                    </>
                  )}
                </button>
                {loopVoiceUrl && !loopRecording && (
                  <button
                    type="button"
                    onClick={playLoopVoice}
                    className="vibe-btn-secondary vibe-btn-sm"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {t.transcript.loopPlayVoiceBtn}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onToggleLoopSegment(null)}
                  aria-label={t.transcript.stopLoopBtn}
                  title={t.transcript.stopLoopBtn}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          <div
            ref={listRef}
            className={`relative space-y-1 overflow-y-auto rounded-lg border border-vibe-border bg-vibe-surface p-2 ${
              compact ? "max-h-52" : "max-h-60"
            }`}
          >
            {filteredSegments.length === 0 ? (
              <div className="py-4 text-center text-xs text-vibe-dim">
                {t.transcript.noMatchingLines}
              </div>
            ) : (
              filteredSegments.map((seg, segIdx) => {
                const isActive = seg.id === activeSegmentId;
                const prepared = preparedTokensBySegId.get(seg.id);
                const prevSeg = segIdx > 0 ? filteredSegments[segIdx - 1] : null;
                const showSpeakerBadge =
                  hasMultipleSpeakers &&
                  Boolean(seg.speaker) &&
                  seg.speaker !== prevSeg?.speaker;
                const speakerIdx = seg.speaker ? (speakerIndexMap.get(seg.speaker) ?? 0) : 0;
                return (
                  <TranscriptSegmentRow
                    key={seg.id}
                    seg={seg}
                    tokens={prepared?.tokens ?? EMPTY_TOKENS}
                    hasWordTimings={prepared?.hasWordTimings ?? false}
                    isActive={isActive}
                    activeTimeSec={isActive ? currentTimeSec : -1}
                    isLooping={loopSegment?.id === seg.id}
                    savingWord={savingWord}
                    vocabEnabled={vocabEnabled}
                    hasToggleLoop={Boolean(onToggleLoopSegment)}
                    speakerDisplay={
                      showSpeakerBadge && seg.speaker
                        ? formatSpeakerDisplayName(seg.speaker, t.materials.speakerDefaultPrefix)
                        : undefined
                    }
                    speakerPaletteClass={
                      showSpeakerBadge
                        ? SPEAKER_BADGE_PALETTES[speakerIdx % SPEAKER_BADGE_PALETTES.length]
                        : undefined
                    }
                    labels={rowLabels}
                    onSeek={handleRowSeek}
                    onWordClick={handleRowWordClick}
                    onWordDoubleClick={handleRowWordDoubleClick}
                    onToggleLoop={handleRowToggleLoop}
                    onSaveSelection={handleRowSaveSelection}
                  />
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
