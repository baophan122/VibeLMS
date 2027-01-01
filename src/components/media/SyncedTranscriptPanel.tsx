"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Alert, Badge, Button } from "@aws-amplify/ui-react";
import {
  BookmarkPlus,
  Check,
  FileText,
  Headphones,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  formatTimestamp,
  type SerializedAudioTranscript,
  type TranscriptSegment,
} from "@/lib/asr/segments";

export function SyncedTranscriptPanel({
  fileAssetId,
  dictationHref,
  canManage,
  transcriptionEnabled,
  vocabEnabled = true,
  currentTimeSec = 0,
  onSeekTo,
  onTranscriptReadyChange,
}: {
  fileAssetId: string;
  dictationHref?: string | null;
  canManage: boolean;
  transcriptionEnabled: boolean;
  vocabEnabled?: boolean;
  currentTimeSec?: number;
  onSeekTo?: (sec: number) => void;
  onTranscriptReadyChange?: (ready: boolean) => void;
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

  // Transcript search & quick vocab save
  const [query, setQuery] = useState("");
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savingWord, setSavingWord] = useState<string | null>(null);

  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchTranscript = useCallback(async () => {
    try {
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.transcript.loadError);
        return null;
      }
      if (typeof data.enabled === "boolean") {
        setServerEnabled(data.enabled);
      }
      const next = (data.transcript as SerializedAudioTranscript | null) ?? null;
      setTranscript(next);
      onTranscriptReadyChange?.(Boolean(next && next.status === "READY" && next.segments.length > 0));
      return next;
    } catch {
      setError(t.transcript.loadError);
      return null;
    } finally {
      setLoading(false);
    }
  }, [fileAssetId, onTranscriptReadyChange, t.transcript.loadError]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setEditing(false);
    setQuery("");

    async function run() {
      const result = await fetchTranscript();
      if (!active) return;
      if (result && (result.status === "QUEUED" || result.status === "PROCESSING")) {
        pollTimerRef.current = setTimeout(run, 2500);
      }
    }

    void run();
    return () => {
      active = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, [fetchTranscript]);

  async function triggerTranscription(force = false) {
    setTriggering(true);
    setError(null);
    try {
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.transcript.generateError);
        return;
      }
      const next = (data.transcript as SerializedAudioTranscript | null) ?? null;
      setTranscript(next);
      if (next && (next.status === "QUEUED" || next.status === "PROCESSING")) {
        if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
        const poll = async () => {
          const latest = await fetchTranscript();
          if (latest && (latest.status === "QUEUED" || latest.status === "PROCESSING")) {
            pollTimerRef.current = setTimeout(poll, 2500);
          }
        };
        pollTimerRef.current = setTimeout(poll, 2500);
      }
    } catch {
      setError(t.transcript.generateError);
    } finally {
      setTriggering(false);
    }
  }

  function startEditing() {
    if (!transcript) return;
    setDraftSegments(transcript.segments.map((s) => ({ ...s })));
    setEditing(true);
    setError(null);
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
      const res = await fetch(`/api/files/${fileAssetId}/transcript`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segments: cleaned.map((s) => ({
            id: s.id,
            start: s.start,
            end: s.end,
            text: s.text,
          })),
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
      onTranscriptReadyChange?.(updated.status === "READY" && updated.segments.length > 0);
    } catch {
      setError(t.transcript.saveError);
    } finally {
      setSavingEdit(false);
    }
  }

  async function saveWordToVocab(rawWord: string, exampleSentence: string) {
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
        setSavedNotice(
          data.alreadySaved
            ? t.transcript.wordAlreadySaved.replace("{word}", clean)
            : t.transcript.wordSaved.replace("{word}", clean),
        );
        setTimeout(() => setSavedNotice(null), 2800);
      }
    } finally {
      setSavingWord(null);
    }
  }

  const activeSegmentId = useMemo(() => {
    if (!transcript || transcript.status !== "READY") return null;
    const hit = transcript.segments.find(
      (s) => currentTimeSec >= Math.max(0, s.start - 0.1) && currentTimeSec <= s.end + 0.15,
    );
    return hit?.id ?? null;
  }, [transcript, currentTimeSec]);

  const filteredSegments = useMemo(() => {
    if (!transcript) return [];
    const q = query.trim().toLowerCase();
    if (!q) return transcript.segments;
    return transcript.segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [transcript, query]);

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

  // Hide panel completely for students if no transcript exists and they cannot generate one
  if (!transcript && (!canManage || !effectiveEnabled)) {
    return null;
  }

  return (
    <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <FileText className="h-4 w-4 text-[var(--vibe-primary,#1D4E89)]" />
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
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isReady && dictationHref && (
            <Link href={dictationHref} className="vibe-btn-primary vibe-btn-sm">
              <Headphones className="h-3.5 w-3.5" /> {t.dictation.practiceBtn}
            </Link>
          )}

          {canManage && isReady && !editing && (
            <Button size="small" onClick={startEditing}>
              <Pencil className="mr-1 h-3.5 w-3.5" /> {t.common.edit}
            </Button>
          )}

          {canManage && effectiveEnabled && !isBusy && !editing && (
            <Button
              size="small"
              variation={isReady ? undefined : "primary"}
              onClick={() => void triggerTranscription(Boolean(transcript))}
            >
              {isReady ? (
                <>
                  <RefreshCw className="mr-1 h-3.5 w-3.5" /> {t.transcript.regenerateBtn}
                </>
              ) : (
                <>
                  <Sparkles className="mr-1 h-3.5 w-3.5" /> {t.transcript.generateBtn}
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variation="error" isDismissible onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}

      {savedNotice && (
        <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {isBusy && (
        <div className="flex items-center gap-2.5 rounded-lg border border-vibe-border bg-vibe-surface px-3.5 py-3 text-xs text-vibe-sub">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--vibe-primary,#1D4E89)]" />
          <span>{t.transcript.processingNotice}</span>
        </div>
      )}

      {!isBusy && transcript?.status === "FAILED" && (
        <Alert variation="warning">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{transcript.errorMessage || t.transcript.failedFallback}</span>
            {canManage && effectiveEnabled && (
              <Button size="small" onClick={() => void triggerTranscription(true)}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" /> {t.transcript.retryBtn}
              </Button>
            )}
          </div>
        </Alert>
      )}

      {!isBusy && !transcript && canManage && effectiveEnabled && (
        <p className="text-xs text-vibe-sub">{t.transcript.emptyHint}</p>
      )}

      {isReady && editing && (
        <div className="space-y-3">
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {draftSegments.map((seg, idx) => (
              <div key={seg.id} className="flex items-start gap-2">
                <span className="mt-2 w-12 shrink-0 font-mono text-[11px] text-vibe-dim">
                  {formatTimestamp(seg.start)}
                </span>
                <input
                  type="text"
                  value={seg.text}
                  onChange={(e) =>
                    setDraftSegments((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)),
                    )
                  }
                  className="w-full rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1.5 text-xs text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button size="small" isDisabled={savingEdit} onClick={() => setEditing(false)}>
              <X className="mr-1 h-3.5 w-3.5" /> {t.common.cancel}
            </Button>
            <Button size="small" variation="primary" isLoading={savingEdit} onClick={saveEdits}>
              <Save className="mr-1 h-3.5 w-3.5" /> {t.common.save}
            </Button>
          </div>
        </div>
      )}

      {isReady && !editing && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-vibe-dim">
              {vocabEnabled ? t.transcript.clickLineAndWordHint : t.transcript.clickLineHint}
            </p>
            {transcript.segments.length > 6 && (
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-vibe-dim" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t.transcript.searchPlaceholder}
                  className="w-full rounded-lg border border-vibe-border bg-vibe-surface py-1 pl-8 pr-2.5 text-xs text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="max-h-60 space-y-1 overflow-y-auto rounded-lg border border-vibe-border bg-vibe-surface p-2">
            {filteredSegments.length === 0 ? (
              <div className="py-4 text-center text-xs text-vibe-dim">
                {t.transcript.noMatchingLines}
              </div>
            ) : (
              filteredSegments.map((seg) => {
                const isActive = seg.id === activeSegmentId;
                const words = seg.text.split(/\s+/);
                return (
                  <div
                    key={seg.id}
                    className={`flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-xs transition ${
                      isActive
                        ? "bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] text-vibe-ink"
                        : "hover:bg-vibe-muted/60 text-vibe-sub"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSeekTo?.(seg.start)}
                      className="mt-0.5 shrink-0 rounded bg-vibe-canvas px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--vibe-primary,#1D4E89)] hover:underline"
                      title={t.transcript.jumpToTimestamp}
                    >
                      {formatTimestamp(seg.start)}
                    </button>
                    <div
                      className="min-w-0 flex-1 leading-relaxed text-vibe-ink"
                      onClick={() => onSeekTo?.(seg.start)}
                    >
                      {vocabEnabled
                        ? words.map((w, wi) => {
                            const clean = w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "");
                            return (
                              <span key={`${seg.id}-w-${wi}`}>
                                <button
                                  type="button"
                                  disabled={savingWord === clean || clean.length < 2}
                                  onClick={(e) => {
                                    if (e.altKey || e.shiftKey) {
                                      e.stopPropagation();
                                      void saveWordToVocab(w, seg.text);
                                    }
                                  }}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    void saveWordToVocab(w, seg.text);
                                  }}
                                  className="inline rounded px-0.5 text-left hover:bg-[var(--vibe-primary-soft,rgba(29,78,137,0.14))] hover:text-[var(--vibe-primary,#1D4E89)]"
                                  title={
                                    clean.length >= 2 ? t.transcript.doubleClickSaveWord : undefined
                                  }
                                >
                                  {w}
                                </button>{" "}
                              </span>
                            );
                          })
                        : seg.text}
                    </div>
                    {vocabEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          const selected = window.getSelection()?.toString().trim();
                          if (selected && selected.length <= 60) {
                            void saveWordToVocab(selected, seg.text);
                          } else {
                            onSeekTo?.(seg.start);
                          }
                        }}
                        className="mt-0.5 hidden shrink-0 text-vibe-dim hover:text-[var(--vibe-primary,#1D4E89)] sm:inline-flex"
                        title={t.transcript.saveSelectionTooltip}
                        aria-label={t.transcript.saveSelectionTooltip}
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
