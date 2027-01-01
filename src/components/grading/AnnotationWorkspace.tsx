"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, Text } from "@aws-amplify/ui-react";
import { SpeakingWaveformPlayer } from "./SpeakingWaveformPlayer";
import {
  MessageSquarePlus,
  Trash2,
  Clock,
  Pencil,
  Check,
  X,
  RotateCcw,
  RotateCw,
  Sparkles,
  BookmarkPlus,
  Mic,
  Square,
} from "lucide-react";
import {
  formatAudioTime,
  normalizeLineEndings,
  sliceAnnotatedText,
  type AnnotationSpan,
} from "@/lib/grading/annotations";
import {
  ANNOTATION_CATEGORIES,
  QUICK_FEEDBACK_TEMPLATES,
  QUICK_FEEDBACK_TEMPLATES_VI,
  getAnnotationCategoryMeta,
} from "@/lib/ielts/rubrics";
import { useLocale } from "@/components/providers/LocaleProvider";
import { createSpeechMediaRecorder } from "@/lib/media/compress";

export function AnnotatedTextWorkspace({
  text,
  targetKey,
  annotations,
  editable,
  onAddAnnotation,
  onUpdateAnnotation,
  onRemoveAnnotation,
}: {
  text: string;
  targetKey: string;
  annotations: AnnotationSpan[];
  editable: boolean;
  onAddAnnotation?: (ann: Omit<AnnotationSpan, "id">) => void;
  onUpdateAnnotation?: (id: string, patch: Partial<Omit<AnnotationSpan, "id">>) => void;
  onRemoveAnnotation?: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { t, locale } = useLocale();
  const [pendingSelection, setPendingSelection] = useState<{
    startOffset: number;
    endOffset: number;
    quoteText: string;
  } | null>(null);
  const [category, setCategory] = useState<string>("GRAMMAR");
  const [severity, setSeverity] = useState<"INFO" | "MINOR" | "MAJOR">("MINOR");
  const [comment, setComment] = useState("");
  const [suggestion, setSuggestion] = useState("");
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const [filterCategory, setFilterCategory] = useState<string>("ALL");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editComment, setEditComment] = useState("");
  const [editSuggestion, setEditSuggestion] = useState("");
  const [editCategory, setEditCategory] = useState("GRAMMAR");

  // Teacher personal reusable snippets
  const [snippets, setSnippets] = useState<
    Array<{ id: string; title: string; category: string; comment: string; suggestion: string | null }>
  >([]);
  const [snippetTitle, setSnippetTitle] = useState("");
  const [snippetBusy, setSnippetBusy] = useState(false);

  useEffect(() => {
    if (!editable) return;
    let active = true;
    fetch("/api/grading/snippets")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && Array.isArray(d?.snippets)) setSnippets(d.snippets);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [editable]);

  async function saveCurrentAsSnippet() {
    if (!comment.trim() || !snippetTitle.trim()) return;
    setSnippetBusy(true);
    try {
      const res = await fetch("/api/grading/snippets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: snippetTitle.trim(),
          category,
          comment: comment.trim(),
          suggestion: suggestion.trim() || null,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSnippets((prev) => [data.snippet, ...prev]);
        setSnippetTitle("");
      }
    } finally {
      setSnippetBusy(false);
    }
  }

  async function deleteSnippet(id: string) {
    const res = await fetch(`/api/grading/snippets/${id}`, { method: "DELETE" });
    if (res.ok) {
      setSnippets((prev) => prev.filter((s) => s.id !== id));
    }
  }

  const normalized = normalizeLineEndings(text || "");
  const relevant = useMemo(
    () => annotations.filter((a) => a.targetKey === targetKey && a.audioTimeSec == null),
    [annotations, targetKey],
  );
  const filteredRelevant = useMemo(
    () => (filterCategory === "ALL" ? relevant : relevant.filter((a) => a.category === filterCategory)),
    [relevant, filterCategory],
  );

  const countsByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of relevant) {
      map.set(a.category, (map.get(a.category) ?? 0) + 1);
    }
    return map;
  }, [relevant]);

  const { segments } = useMemo(
    () => sliceAnnotatedText(normalized, filteredRelevant),
    [normalized, filteredRelevant],
  );

  function captureSelection() {
    if (!editable || !containerRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!containerRef.current.contains(range.commonAncestorContainer)) return;

    const quote = sel.toString().replace(/\r\n/g, "\n");
    if (!quote.trim()) return;

    const preRange = document.createRange();
    preRange.selectNodeContents(containerRef.current);
    preRange.setEnd(range.startContainer, range.startOffset);
    const startOffset = preRange.toString().replace(/\r\n/g, "\n").length;
    const endOffset = startOffset + quote.length;

    if (normalized.slice(startOffset, endOffset) !== quote) {
      const fallbackIdx = normalized.indexOf(quote);
      if (fallbackIdx === -1) return;
      setPendingSelection({
        startOffset: fallbackIdx,
        endOffset: fallbackIdx + quote.length,
        quoteText: quote,
      });
      return;
    }

    setPendingSelection({ startOffset, endOffset, quoteText: quote });
  }

  function submitAnnotation() {
    if (!pendingSelection || !comment.trim() || !onAddAnnotation) return;
    onAddAnnotation({
      targetKey,
      startOffset: pendingSelection.startOffset,
      endOffset: pendingSelection.endOffset,
      quoteText: pendingSelection.quoteText,
      audioTimeSec: null,
      category,
      severity,
      comment: comment.trim(),
      suggestion: suggestion.trim() || null,
    });
    setPendingSelection(null);
    setComment("");
    setSuggestion("");
    window.getSelection()?.removeAllRanges();
  }

  function beginEdit(ann: AnnotationSpan) {
    setEditingId(ann.id);
    setEditComment(ann.comment);
    setEditSuggestion(ann.suggestion ?? "");
    setEditCategory(ann.category);
  }

  function saveEdit(id: string) {
    if (!editComment.trim() || !onUpdateAnnotation) return;
    onUpdateAnnotation(id, {
      category: editCategory,
      comment: editComment.trim(),
      suggestion: editSuggestion.trim() || null,
    });
    setEditingId(null);
  }

  const templates = QUICK_FEEDBACK_TEMPLATES[category] ?? [];

  return (
    <div className="space-y-4">
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-[#1D4E89]/40 bg-[#1D4E89]/5 px-3 py-2 text-xs text-vibe-sub">
          <span className="flex items-center gap-1.5 font-semibold text-[#1D4E89] dark:text-[#60A5FA]">
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
            {t.grading.selectToAnnotate}
          </span>
        </div>
      )}

      {/* Category Filter & Summary Chips */}
      {relevant.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterCategory("ALL")}
            className={`min-h-[32px] rounded-full px-2.5 py-0.5 text-[11px] font-bold transition sm:min-h-0 ${
              filterCategory === "ALL"
                ? "bg-[#1D4E89] text-white"
                : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
            }`}
          >
            {t.vocab.filterAll} ({relevant.length})
          </button>
          {ANNOTATION_CATEGORIES.filter((c) => (countsByCategory.get(c.key) ?? 0) > 0).map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setFilterCategory(filterCategory === c.key ? "ALL" : c.key)}
              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold transition"
              style={{
                backgroundColor: filterCategory === c.key ? c.color : c.bg,
                color: filterCategory === c.key ? "#ffffff" : c.color,
              }}
            >
              {locale === "vi" ? c.labelVi : c.label} ({countsByCategory.get(c.key)})
            </button>
          ))}
        </div>
      )}

      <div
        ref={containerRef}
        onMouseUp={captureSelection}
        onTouchEnd={() => setTimeout(captureSelection, 80)}
        className="prose-reading select-text whitespace-pre-wrap break-words rounded-xl border border-vibe-border bg-vibe-surface p-4 text-[15.5px] leading-[1.9] text-vibe-ink sm:p-5"
      >
        {segments.length === 0 ? (
          <span className="italic text-vibe-dim">{t.grading.noWrittenResponse}</span>
        ) : (
          segments.map((seg) => {
            if (seg.annotations.length === 0) {
              return <span key={`${seg.start}-${seg.end}`}>{seg.text}</span>;
            }
            const top = seg.annotations[seg.annotations.length - 1];
            const meta = getAnnotationCategoryMeta(top.category);
            const hasOverlap = seg.annotations.length > 1;
            const isActive = seg.annotations.some((a) => activeIds.includes(a.id));
            return (
              <mark
                key={`${seg.start}-${seg.end}`}
                onClick={() => setActiveIds(seg.annotations.map((a) => a.id))}
                data-overlap-count={hasOverlap ? String(seg.annotations.length) : undefined}
                className={`vibe-highlight-mark ${hasOverlap ? "vibe-highlight-overlap" : ""}`}
                style={{
                  backgroundColor: meta.bg,
                  color: "inherit",
                  borderBottom: `2px solid ${meta.color}`,
                  outline: isActive ? `2px solid ${meta.color}` : "none",
                  ["--overlap-color" as string]: meta.color,
                }}
                title={
                  hasOverlap
                    ? `${seg.annotations.length} ${t.grading.overlappingNotes}`
                    : `${locale === "vi" ? meta.labelVi : meta.label}: ${top.comment}`
                }
              >
                {seg.text}
              </mark>
            );
          })
        )}
      </div>

      {editable && pendingSelection && (
        <Card variation="outlined" padding="1rem" className="border-[#1D4E89] shadow-sm">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div className="text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
              {t.grading.annotatingPrefix}: &ldquo;{pendingSelection.quoteText.slice(0, 120)}
              {pendingSelection.quoteText.length > 120 ? "…" : ""}&rdquo;
            </div>
            <button
              type="button"
              onClick={() => setPendingSelection(null)}
              className="flex h-8 w-8 items-center justify-center rounded text-vibe-dim hover:text-vibe-ink"
              aria-label={t.common.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <select
              aria-label={t.grading.annotationCategoryAria}
              className="min-h-[40px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold sm:min-h-0"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {ANNOTATION_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {locale === "vi" ? c.labelVi : c.label}
                </option>
              ))}
            </select>
            <select
              aria-label={t.grading.annotationSeverityAria}
              className="min-h-[40px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold sm:min-h-0"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as "INFO" | "MINOR" | "MAJOR")}
            >
              <option value="INFO">{t.grading.infoPraise}</option>
              <option value="MINOR">{t.grading.minorIssue}</option>
              <option value="MAJOR">{t.grading.majorError}</option>
            </select>
          </div>

          {templates.length > 0 && (
            <div className="mt-2.5">
              <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                <Sparkles className="h-3 w-3" /> {t.grading.quickCommentBank}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {templates.map((tpl) => (
                  <button
                    key={tpl}
                    type="button"
                    title={locale === "vi" ? QUICK_FEEDBACK_TEMPLATES_VI[tpl] : undefined}
                    onClick={() => setComment(tpl)}
                    className="rounded-md border border-vibe-border bg-vibe-canvas px-2 py-1 text-left text-[11px] text-vibe-sub transition hover:border-[#1D4E89] hover:text-vibe-ink dark:hover:border-[#60A5FA]"
                  >
                    {tpl}
                  </button>
                ))}
              </div>
            </div>
          )}

          {snippets.length > 0 && (
            <div className="mt-2.5">
              <div className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
                <BookmarkPlus className="h-3 w-3" /> {t.grading.savedSnippets}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {snippets.map((sn) => (
                  <span
                    key={sn.id}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--vibe-secondary,#0E7490)]/30 bg-[var(--vibe-secondary,#0E7490)]/10 px-2 py-0.5 text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCategory(sn.category);
                        setComment(sn.comment);
                        if (sn.suggestion) setSuggestion(sn.suggestion);
                      }}
                      className="font-semibold text-[var(--vibe-secondary,#0E7490)] hover:underline"
                    >
                      {sn.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSnippet(sn.id)}
                      className="text-vibe-dim hover:text-red-600"
                      aria-label={`${t.grading.deleteSnippet} ${sn.title}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <textarea
            rows={2}
            autoFocus
            className="mt-2.5 w-full rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs"
            placeholder={t.grading.writeFeedbackPh}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <input
            type="text"
            className="mt-2 min-h-[40px] w-full rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs sm:min-h-0"
            placeholder={t.grading.suggestedRewritePh}
            value={suggestion}
            onChange={(e) => setSuggestion(e.target.value)}
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
              <input
                type="text"
                className="min-h-[40px] min-w-0 flex-1 rounded border border-vibe-border bg-vibe-canvas px-2 py-1 text-[11px] sm:min-h-0 sm:w-44 sm:flex-none"
                placeholder={t.grading.snippetTitlePlaceholder}
                value={snippetTitle}
                onChange={(e) => setSnippetTitle(e.target.value)}
              />
              <Button
                size="small"
                isDisabled={!comment.trim() || !snippetTitle.trim() || snippetBusy}
                onClick={saveCurrentAsSnippet}
              >
                <BookmarkPlus className="mr-1 h-3 w-3" /> {t.grading.saveSnippet}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="small" onClick={() => setPendingSelection(null)}>
                {t.common.cancel}
              </Button>
              <Button size="small" variation="primary" onClick={submitAnnotation}>
                {t.grading.addAnnotation}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {filteredRelevant.length > 0 && (
        <div className="space-y-2">
          <Text
            fontSize="0.72rem"
            fontWeight="700"
            variation="tertiary"
            className="uppercase tracking-wider"
          >
            {t.grading.inlineFeedbackNotes} ({filteredRelevant.length})
          </Text>
          {filteredRelevant.map((ann) => {
            const meta = getAnnotationCategoryMeta(ann.category);
            const isHighlighted = activeIds.includes(ann.id);
            const isEditing = editingId === ann.id;
            return (
              <div
                key={ann.id}
                onClick={() => setActiveIds([ann.id])}
                className={`rounded-lg border p-3 text-xs transition ${
                  isHighlighted
                    ? "border-[#1D4E89] bg-[#1D4E89]/6 shadow-xs dark:border-[#60A5FA] dark:bg-[#60A5FA]/10"
                    : "border-vibe-border bg-vibe-canvas"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: meta.bg, color: meta.color }}
                    >
                      {locale === "vi" ? meta.labelVi : meta.label}
                    </span>
                    {ann.severity === "MAJOR" && (
                      <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                        {t.grading.majorBadge}
                      </span>
                    )}
                    {ann.quoteText && (
                      <span className="italic text-vibe-sub">
                        &ldquo;{ann.quoteText.slice(0, 60)}
                        {ann.quoteText.length > 60 ? "…" : ""}&rdquo;
                      </span>
                    )}
                  </div>
                  {editable && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {onUpdateAnnotation && !isEditing && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            beginEdit(ann);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded text-vibe-sub hover:bg-vibe-muted hover:text-[#1D4E89] dark:hover:text-[#60A5FA] sm:h-6 sm:w-6"
                          aria-label={t.grading.editAnnotation}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onRemoveAnnotation && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveAnnotation(ann.id);
                          }}
                          className="flex h-9 w-9 items-center justify-center rounded text-red-600 hover:bg-red-50 hover:opacity-75 sm:h-6 sm:w-6"
                          aria-label={t.grading.removeAnnotation}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isEditing ? (
                  <div className="mt-2 space-y-2" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label={t.grading.annotationCategoryAria}
                      className="min-h-[40px] w-full rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs font-semibold sm:min-h-0 sm:w-auto"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                    >
                      {ANNOTATION_CATEGORIES.map((c) => (
                        <option key={c.key} value={c.key}>
                          {locale === "vi" ? c.labelVi : c.label}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      className="w-full rounded border border-vibe-border bg-vibe-surface px-2.5 py-1.5 text-xs"
                      value={editComment}
                      onChange={(e) => setEditComment(e.target.value)}
                    />
                    <input
                      type="text"
                      className="min-h-[40px] w-full rounded border border-vibe-border bg-vibe-surface px-2.5 py-1 text-xs sm:min-h-0"
                      placeholder={t.grading.suggestedRewritePh}
                      value={editSuggestion}
                      onChange={(e) => setEditSuggestion(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[40px] rounded px-3 py-1 text-xs font-semibold text-vibe-sub hover:bg-vibe-muted sm:min-h-0 sm:px-2 sm:text-[11px]"
                      >
                        {t.common.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(ann.id)}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded bg-[#1D4E89] px-3 py-1 text-xs font-semibold text-white sm:min-h-0 sm:px-2.5 sm:text-[11px]"
                      >
                        <Check className="h-3 w-3" /> {t.common.save}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-1.5 leading-relaxed text-vibe-ink">{ann.comment}</p>
                    {ann.suggestion && (
                      <div className="mt-1.5 rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {t.grading.suggestionPrefix}: {ann.suggestion}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SPEEDS = [0.75, 1, 1.25, 1.5] as const;

export function AudioTimestampFeedback({
  audioFileId,
  targetKey,
  label,
  annotations,
  editable,
  onAddAnnotation,
  onRemoveAnnotation,
}: {
  audioFileId: string;
  targetKey: string;
  label: string;
  annotations: AnnotationSpan[];
  editable: boolean;
  onAddAnnotation?: (ann: Omit<AnnotationSpan, "id">) => void;
  onRemoveAnnotation?: (id: string) => void;
}) {
  const { t, locale } = useLocale();
  const audioRef = useRef<HTMLAudioElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const chunksRef = useRef<Blob[]>([]);
  const [category, setCategory] = useState("PRONUNCIATION");
  const [comment, setComment] = useState("");
  const [speed, setSpeed] = useState<number>(1);
  const [isRecordingReply, setIsRecordingReply] = useState(false);
  const [uploadingReply, setUploadingReply] = useState(false);
  const [replyAudioFileId, setReplyAudioFileId] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const notes = annotations
    .filter((a) => a.targetKey === targetKey && a.audioTimeSec != null)
    .sort((a, b) => (a.audioTimeSec ?? 0) - (b.audioTimeSec ?? 0));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recorderRef.current) {
        recorderRef.current.onstop = null;
        if (recorderRef.current.state !== "inactive") {
          try {
            recorderRef.current.stop();
          } catch {
            // Ignore stop error on unmount
          }
        }
        recorderRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
    };
  }, []);

  async function toggleVoiceReply() {
    if (isRecordingReply && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecordingReply(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }
      streamRef.current = stream;
      const rec = createSpeechMediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        if (!mountedRef.current) return;
        const mime = rec.mimeType || "audio/webm";
        const ext = mime.includes("ogg") ? ".ogg" : mime.includes("mp4") ? ".m4a" : ".webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size === 0) return;
        setUploadingReply(true);
        try {
          const fd = new FormData();
          fd.append("file", new File([blob], `teacher-reply${ext}`, { type: mime }));
          fd.append("category", "AUDIO");
          const res = await fetch("/api/files/upload", { method: "POST", body: fd });
          const data = await res.json().catch(() => ({}));
          if (res.ok && mountedRef.current) {
            setReplyAudioFileId(data.file.id);
            setReplyError(null);
          } else if (mountedRef.current) {
            setReplyError(data.error ?? t.grading.uploadFailed);
          }
        } catch {
          if (mountedRef.current) setReplyError(t.grading.uploadFailed);
        } finally {
          if (mountedRef.current) setUploadingReply(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setReplyError(null);
      setIsRecordingReply(true);
    } catch {
      if (mountedRef.current) {
        setIsRecordingReply(false);
        setReplyError(t.ielts.micPermissionDenied);
      }
    }
  }

  function pinNote() {
    if ((!comment.trim() && !replyAudioFileId) || !onAddAnnotation) return;
    const sec = Number((audioRef.current?.currentTime ?? 0).toFixed(1));
    onAddAnnotation({
      targetKey,
      startOffset: null,
      endOffset: null,
      quoteText: null,
      audioTimeSec: sec,
      category,
      severity: "MINOR",
      comment: comment.trim() || t.grading.voiceFeedbackDefault,
      suggestion: null,
      replyAudioFileId,
    });
    setComment("");
    setReplyAudioFileId(null);
  }

  function jumpTo(sec: number) {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, sec);
    audioRef.current.play().catch(() => {});
  }

  function skipBy(delta: number) {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime + delta);
  }

  function changeSpeed(next: number) {
    setSpeed(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  }

  return (
    <Card variation="outlined" padding="1rem">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words text-sm font-bold">{label}</span>
        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
          {notes.length} {t.grading.audioNotesUnit}
        </Badge>
      </div>
      <SpeakingWaveformPlayer
        src={`/api/files/${audioFileId}`}
        audioRef={audioRef}
        markers={notes
          .filter((n) => n.audioTimeSec != null)
          .map((n) => ({
            id: n.id,
            timeSec: n.audioTimeSec ?? 0,
            label: n.comment,
          }))}
      />
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={`/api/files/${audioFileId}`}
        className="w-full"
      />
      {replyError && (
        <div className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {replyError}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => skipBy(-5)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded border border-vibe-border bg-vibe-canvas px-2.5 py-0.5 text-[11px] font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0 sm:px-2"
          >
            <RotateCcw className="h-3 w-3" /> -5s
          </button>
          <button
            type="button"
            onClick={() => skipBy(5)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded border border-vibe-border bg-vibe-canvas px-2.5 py-0.5 text-[11px] font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0 sm:px-2"
          >
            <RotateCw className="h-3 w-3" /> +5s
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
            {t.grading.speedLabel}
          </span>
          {SPEEDS.map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => changeSpeed(sp)}
              className={`min-h-[40px] min-w-[40px] rounded px-2 py-0.5 font-mono text-[11px] font-bold sm:min-h-0 sm:min-w-0 sm:px-1.5 sm:text-[10px] ${
                speed === sp
                  ? "bg-[#1D4E89] text-white"
                  : "border border-vibe-border bg-vibe-canvas text-vibe-sub"
              }`}
            >
              {sp}×
            </button>
          ))}
        </div>
      </div>

      {editable && (
        <div className="mt-3 flex flex-wrap gap-2">
          <select
            aria-label={t.grading.annotationCategoryAria}
            className="min-h-[40px] rounded-lg border border-vibe-border bg-vibe-canvas px-2 py-1.5 text-xs font-semibold sm:min-h-0"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="PRONUNCIATION">{t.grading.pronunciationOpt}</option>
            <option value="COHERENCE">{t.grading.fluencyOpt}</option>
            <option value="LEXICAL">{t.grading.lexicalOpt}</option>
            <option value="GRAMMAR">{t.grading.grammarOpt}</option>
            <option value="PRAISE">{t.grading.praiseOpt}</option>
          </select>
          <input
            type="text"
            className="min-h-[40px] w-full min-w-0 flex-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs sm:min-h-0 sm:w-auto sm:min-w-[180px]"
            placeholder={t.grading.pinCommentPh}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                pinNote();
              }
            }}
          />
          <button
            type="button"
            disabled={uploadingReply}
            onClick={toggleVoiceReply}
            className={`inline-flex min-h-[40px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition sm:min-h-0 ${
              isRecordingReply
                ? "border-red-500 bg-red-600 text-white"
                : replyAudioFileId
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
            }`}
          >
            {isRecordingReply ? (
              <>
                <Square className="h-3.5 w-3.5" /> {t.grading.stopReply}
              </>
            ) : uploadingReply ? (
              t.grading.savingLabel
            ) : replyAudioFileId ? (
              <>
                <Check className="h-3.5 w-3.5" /> {t.grading.replyAttached}
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" /> {t.grading.recordReply}
              </>
            )}
          </button>
          <Button size="small" variation="primary" onClick={pinNote}>
            <Clock className="mr-1 h-3.5 w-3.5" /> {t.grading.pinTime}
          </Button>
        </div>
      )}
      {notes.length > 0 && (
        <div className="mt-3 space-y-2">
          {notes.map((n) => {
            const meta = getAnnotationCategoryMeta(n.category);
            return (
              <div
                key={n.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => jumpTo(n.audioTimeSec ?? 0)}
                      className="rounded bg-[#1D4E89] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-[#173D6B]"
                    >
                      {formatAudioTime(n.audioTimeSec)}
                    </button>
                    <span
                      className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: meta.bg, color: meta.color }}
                    >
                      {locale === "vi" ? meta.labelVi : meta.label}
                    </span>
                  </div>
                  <p className="break-words text-vibe-ink">{n.comment}</p>
                  {n.replyAudioFileId && (
                    <audio
                      controls
                      preload="metadata"
                      src={`/api/files/${n.replyAudioFileId}`}
                      className="mt-1.5 h-8 w-full max-w-xs"
                    />
                  )}
                </div>
                {editable && onRemoveAnnotation && (
                  <button
                    type="button"
                    onClick={() => onRemoveAnnotation(n.id)}
                    aria-label={t.grading.removeAnnotation}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded text-red-600 hover:bg-red-50 hover:opacity-75 sm:h-6 sm:w-6"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
