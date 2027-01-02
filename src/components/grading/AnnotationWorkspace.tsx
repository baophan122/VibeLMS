"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Button, Card, Text } from "@aws-amplify/ui-react";
import { SpeakingWaveformPlayer } from "./SpeakingWaveformPlayer";
import { SpeakingTranscriptCard } from "./SpeakingTranscriptCard";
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
  parseAudioTimestampInput,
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
import { pickCountUnit } from "@/lib/i18n/helpers";
import { createSpeechMediaRecorder } from "@/lib/media/compress";

export interface GradingSnippet {
  id: string;
  title: string;
  category: string;
  comment: string;
  suggestion: string | null;
}

export function AnnotatedTextWorkspace({
  text,
  targetKey,
  annotations,
  editable,
  snippets: controlledSnippets,
  onSnippetsChange,
  onAddAnnotation,
  onUpdateAnnotation,
  onRemoveAnnotation,
}: {
  text: string;
  targetKey: string;
  annotations: AnnotationSpan[];
  editable: boolean;
  snippets?: GradingSnippet[];
  onSnippetsChange?: React.Dispatch<React.SetStateAction<GradingSnippet[]>>;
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

  // Teacher personal reusable snippets (lifted via props when provided to deduplicate fetches)
  const [localSnippets, setLocalSnippets] = useState<GradingSnippet[]>([]);
  const isControlledSnippets = controlledSnippets !== undefined;
  const snippets = isControlledSnippets ? controlledSnippets : localSnippets;
  const updateSnippets = useCallback(
    (updater: (prev: GradingSnippet[]) => GradingSnippet[]) => {
      if (onSnippetsChange) {
        onSnippetsChange(updater);
      } else {
        setLocalSnippets(updater);
      }
    },
    [onSnippetsChange],
  );
  const [snippetTitle, setSnippetTitle] = useState("");
  const [snippetBusy, setSnippetBusy] = useState(false);
  const [snippetError, setSnippetError] = useState<string | null>(null);
  const [deletingSnippetIds, setDeletingSnippetIds] = useState<Set<string>>(() => new Set());
  const deletingSnippetIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!editable || isControlledSnippets) return;
    let active = true;
    fetch("/api/grading/snippets")
      .then((r) => (r.ok ? r.json().catch(() => null) : null))
      .then((d) => {
        if (active && Array.isArray(d?.snippets)) setLocalSnippets(d.snippets);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [editable, isControlledSnippets]);

  async function saveCurrentAsSnippet() {
    if (snippetBusy || !comment.trim() || !snippetTitle.trim()) return;
    setSnippetBusy(true);
    setSnippetError(null);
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
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.snippet) {
        updateSnippets((prev) => [data.snippet, ...prev]);
        setSnippetTitle("");
      } else {
        setSnippetError(data?.error ?? t.grading.snippetActionFailed);
      }
    } catch {
      setSnippetError(t.grading.snippetActionFailed);
    } finally {
      setSnippetBusy(false);
    }
  }

  async function deleteSnippet(id: string) {
    if (deletingSnippetIdsRef.current.has(id)) return;
    deletingSnippetIdsRef.current.add(id);
    setDeletingSnippetIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setSnippetError(null);
    try {
      const res = await fetch(`/api/grading/snippets/${id}`, { method: "DELETE" });
      if (res.ok) {
        updateSnippets((prev) => prev.filter((s) => s.id !== id));
      } else {
        const data = await res.json().catch(() => ({}));
        setSnippetError(data?.error ?? t.grading.snippetActionFailed);
      }
    } catch {
      setSnippetError(t.grading.snippetActionFailed);
    } finally {
      deletingSnippetIdsRef.current.delete(id);
      setDeletingSnippetIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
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
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-vibe-primary/40 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] px-3 py-2 text-xs text-vibe-sub">
          <span className="flex items-center gap-1.5 font-semibold text-vibe-brand">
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
            aria-pressed={filterCategory === "ALL"}
            onClick={() => setFilterCategory("ALL")}
            className={`vibe-pill ${filterCategory === "ALL" ? "vibe-pill-active" : ""}`}
          >
            {t.vocab.filterAll} ({relevant.length})
          </button>
          {ANNOTATION_CATEGORIES.filter((c) => (countsByCategory.get(c.key) ?? 0) > 0).map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={filterCategory === c.key}
              onClick={() => setFilterCategory(filterCategory === c.key ? "ALL" : c.key)}
              className={`vibe-pill border-transparent ${c.badgeClass} ${
                filterCategory === c.key ? "vibe-annot-active" : ""
              }`}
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
        <Card variation="outlined" padding="1rem" className="border-vibe-primary shadow-sm">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div className="text-xs font-bold text-vibe-brand">
              {t.grading.annotatingPrefix}: &ldquo;{pendingSelection.quoteText.slice(0, 120)}
              {pendingSelection.quoteText.length > 120 ? "…" : ""}&rdquo;
            </div>
            <button
              type="button"
              onClick={() => setPendingSelection(null)}
              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
              aria-label={t.common.close}
              title={t.common.close}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 [&>*]:min-w-0">
            <select
              aria-label={t.grading.annotationCategoryAria}
              className="vibe-select vibe-select-sm font-semibold"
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
              className="vibe-select vibe-select-sm font-semibold"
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
                    className="rounded-md border border-vibe-border bg-vibe-canvas px-2 py-1 text-left text-[11px] text-vibe-sub transition hover:border-vibe-primary hover:text-vibe-ink"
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
                    className="inline-flex items-center gap-0.5 rounded-lg border border-vibe-teal/30 bg-vibe-teal/10 pl-2.5 pr-1 text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setCategory(sn.category);
                        setComment(sn.comment);
                        if (sn.suggestion) setSuggestion(sn.suggestion);
                      }}
                      className="min-h-10 py-1 font-semibold text-vibe-secondary hover:underline sm:min-h-0"
                    >
                      {sn.title}
                    </button>
                    <button
                      type="button"
                      disabled={deletingSnippetIds.has(sn.id)}
                      onClick={() => void deleteSnippet(sn.id)}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost vibe-icon-btn-danger"
                      aria-label={`${t.grading.deleteSnippet} ${sn.title}`}
                      title={`${t.grading.deleteSnippet} ${sn.title}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <textarea
            rows={2}
            autoFocus
            aria-label={t.grading.writeFeedbackPh}
            className="vibe-textarea mt-2.5 text-xs"
            placeholder={t.grading.writeFeedbackPh}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <input
            type="text"
            aria-label={t.grading.suggestedRewritePh}
            className="vibe-input vibe-input-sm mt-2"
            placeholder={t.grading.suggestedRewritePh}
            value={suggestion}
            onChange={(e) => setSuggestion(e.target.value)}
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
              <input
                type="text"
                aria-label={t.grading.snippetTitlePlaceholder}
                className="vibe-input vibe-input-sm flex-1 sm:w-44 sm:flex-none"
                placeholder={t.grading.snippetTitlePlaceholder}
                value={snippetTitle}
                onChange={(e) => setSnippetTitle(e.target.value)}
              />
              <Button
                size="small"
                isDisabled={!comment.trim() || !snippetTitle.trim() || snippetBusy}
                onClick={saveCurrentAsSnippet}
              >
                <BookmarkPlus className="mr-1 h-3.5 w-3.5" /> {t.grading.saveSnippet}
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
          {snippetError && (
            <div
              role="alert"
              className="mt-2 text-xs font-medium text-red-600 dark:text-red-400"
            >
              {snippetError}
            </div>
          )}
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
                onFocusCapture={() => setActiveIds([ann.id])}
                className={`rounded-lg border p-3 text-xs transition ${
                  isHighlighted
                    ? "border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] shadow-xs"
                    : "border-vibe-border bg-vibe-canvas"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    aria-pressed={isHighlighted}
                    onClick={() => setActiveIds([ann.id])}
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vibe-brand"
                  >
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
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
                  </button>
                  {editable && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {onUpdateAnnotation && !isEditing && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            beginEdit(ann);
                          }}
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                          aria-label={t.grading.editAnnotation}
                          title={t.grading.editAnnotation}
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
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                          aria-label={t.grading.removeAnnotation}
                          title={t.grading.removeAnnotation}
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
                      className="vibe-select vibe-select-sm font-semibold sm:w-auto"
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
                      aria-label={t.grading.writeFeedbackPh}
                      className="vibe-textarea text-xs"
                      value={editComment}
                      onChange={(e) => setEditComment(e.target.value)}
                    />
                    <input
                      type="text"
                      aria-label={t.grading.suggestedRewritePh}
                      className="vibe-input vibe-input-sm"
                      placeholder={t.grading.suggestedRewritePh}
                      value={editSuggestion}
                      onChange={(e) => setEditSuggestion(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        {t.common.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(ann.id)}
                        className="vibe-btn-primary vibe-btn-sm"
                      >
                        <Check className="h-3.5 w-3.5" /> {t.common.save}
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
  transcriptionEnabled = true,
  onAddAnnotation,
  onUpdateAnnotation,
  onRemoveAnnotation,
}: {
  audioFileId: string;
  targetKey: string;
  label: string;
  annotations: AnnotationSpan[];
  editable: boolean;
  transcriptionEnabled?: boolean;
  onAddAnnotation?: (ann: Omit<AnnotationSpan, "id">) => void;
  onUpdateAnnotation?: (id: string, patch: Partial<Omit<AnnotationSpan, "id">>) => void;
  onRemoveAnnotation?: (id: string) => void;
}) {
  const { t, locale } = useLocale();
  const audioRef = useRef<HTMLAudioElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const startingRef = useRef(false);
  const chunksRef = useRef<Blob[]>([]);
  const recordingTargetRef = useRef<"new" | "edit">("new");
  const [category, setCategory] = useState("PRONUNCIATION");
  const [comment, setComment] = useState("");
  const [selectedQuote, setSelectedQuote] = useState<{ text: string; sec: number } | null>(null);
  const [speed, setSpeed] = useState<number>(1);
  const [recordingTarget, setRecordingTarget] = useState<"new" | "edit" | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<"new" | "edit" | null>(null);
  const [replyAudioFileId, setReplyAudioFileId] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState("PRONUNCIATION");
  const [editComment, setEditComment] = useState("");
  const [editTimeText, setEditTimeText] = useState("00:00");
  const [editReplyAudioFileId, setEditReplyAudioFileId] = useState<string | null>(null);
  const isRecordingReply = recordingTarget === "new";
  const uploadingReply = uploadingTarget === "new";
  const isRecordingEditReply = recordingTarget === "edit";
  const uploadingEditReply = uploadingTarget === "edit";
  const notes = useMemo(
    () =>
      annotations
        .filter((a) => a.targetKey === targetKey && a.audioTimeSec != null)
        .sort((a, b) => (a.audioTimeSec ?? 0) - (b.audioTimeSec ?? 0)),
    [annotations, targetKey],
  );
  const markers = useMemo(
    () =>
      notes.map((n) => ({
        id: n.id,
        timeSec: n.audioTimeSec ?? 0,
        label: n.comment,
      })),
    [notes],
  );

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

  async function toggleVoiceReply(target: "new" | "edit" = "new") {
    if (recordingTarget && recorderRef.current) {
      recorderRef.current.stop();
      setRecordingTarget(null);
      return;
    }
    if (startingRef.current || uploadingTarget) return;
    startingRef.current = true;
    recordingTargetRef.current = target;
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
        const activeTarget = recordingTargetRef.current;
        const mime = rec.mimeType || "audio/webm";
        const ext = mime.includes("ogg") ? ".ogg" : mime.includes("mp4") ? ".m4a" : ".webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size === 0) return;
        setUploadingTarget(activeTarget);
        try {
          const fd = new FormData();
          fd.append("file", new File([blob], `teacher-reply${ext}`, { type: mime }));
          fd.append("category", "AUDIO");
          fd.append("autoTranscribe", "false");
          const res = await fetch("/api/files/upload", { method: "POST", body: fd });
          const data = await res.json().catch(() => ({}));
          if (res.ok && data?.file?.id && mountedRef.current) {
            if (activeTarget === "edit") {
              setEditReplyAudioFileId(data.file.id);
            } else {
              setReplyAudioFileId(data.file.id);
            }
            setReplyError(null);
          } else if (mountedRef.current) {
            setReplyError(data?.error ?? t.grading.uploadFailed);
          }
        } catch {
          if (mountedRef.current) setReplyError(t.grading.uploadFailed);
        } finally {
          if (mountedRef.current) setUploadingTarget(null);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setReplyError(null);
      setRecordingTarget(target);
    } catch {
      if (mountedRef.current) {
        setRecordingTarget(null);
        setReplyError(t.ielts.micPermissionDenied);
      }
    } finally {
      startingRef.current = false;
    }
  }

  function beginEditNote(n: AnnotationSpan) {
    setEditingNoteId(n.id);
    setEditCategory(n.category);
    setEditComment(n.comment);
    setEditTimeText(formatAudioTime(n.audioTimeSec ?? 0));
    setEditReplyAudioFileId(n.replyAudioFileId ?? null);
    setReplyError(null);
  }

  function cancelEditNote() {
    if (recordingTarget === "edit" && recorderRef.current) {
      recorderRef.current.onstop = null;
      if (recorderRef.current.state !== "inactive") {
        try {
          recorderRef.current.stop();
        } catch {}
      }
      recorderRef.current = null;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
      setRecordingTarget(null);
    }
    setEditingNoteId(null);
  }

  function commitEditNote(n: AnnotationSpan) {
    if (!onUpdateAnnotation) return;
    const trimmed = editComment.trim();
    if (!trimmed && !editReplyAudioFileId) return;
    const parsedTime = parseAudioTimestampInput(editTimeText);
    onUpdateAnnotation(n.id, {
      category: editCategory,
      comment: trimmed || t.grading.voiceFeedbackDefault,
      audioTimeSec: parsedTime ?? n.audioTimeSec ?? 0,
      replyAudioFileId: editReplyAudioFileId,
    });
    setEditingNoteId(null);
  }

  function pinNote() {
    if ((!comment.trim() && !replyAudioFileId) || !onAddAnnotation) return;
    const sec = Number(
      (selectedQuote ? selectedQuote.sec : (audioRef.current?.currentTime ?? 0)).toFixed(1),
    );
    onAddAnnotation({
      targetKey,
      startOffset: null,
      endOffset: null,
      quoteText: selectedQuote ? selectedQuote.text : null,
      audioTimeSec: sec,
      category,
      severity: "MINOR",
      comment: comment.trim() || t.grading.voiceFeedbackDefault,
      suggestion: null,
      replyAudioFileId,
    });
    setComment("");
    setSelectedQuote(null);
    setReplyAudioFileId(null);
  }

  const jumpTo = useCallback((sec: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = Math.max(0, sec);
    audioRef.current.play().catch(() => {});
  }, []);

  const handleSelectWord = useCallback((wordText: string, sec: number) => {
    setSelectedQuote({ text: wordText, sec });
  }, []);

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
          {notes.length}{" "}
          {pickCountUnit(
            notes.length,
            t.grading.audioNoteUnitSingular,
            t.grading.audioNotesUnit,
            locale,
          )}
        </Badge>
      </div>
      <SpeakingWaveformPlayer
        src={`/api/files/${audioFileId}`}
        audioRef={audioRef}
        markers={markers}
      />
      <audio
        ref={audioRef}
        controls
        preload="metadata"
        src={`/api/files/${audioFileId}`}
        className="w-full"
      />
      {replyError && (
        <div
          role="alert"
          className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          {replyError}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => skipBy(-5)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" /> -5s
          </button>
          <button
            type="button"
            onClick={() => skipBy(5)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <RotateCw className="h-3.5 w-3.5" /> +5s
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-vibe-dim">
            {t.grading.speedLabel}
          </span>
          <div className="vibe-segmented" role="group" aria-label={t.grading.speedLabel}>
            {SPEEDS.map((sp) => (
              <button
                key={sp}
                type="button"
                aria-pressed={speed === sp}
                onClick={() => changeSpeed(sp)}
                className={`vibe-segmented-btn font-mono font-tabular ${
                  speed === sp ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>
      </div>

      <SpeakingTranscriptCard
        fileAssetId={audioFileId}
        editable={editable}
        transcriptionEnabled={transcriptionEnabled}
        audioRef={audioRef}
        onSeekTo={jumpTo}
        onSelectWord={editable ? handleSelectWord : undefined}
      />

      {editable && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
          {selectedQuote && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1.5 text-xs">
              <span className="min-w-0 truncate text-vibe-sub">
                {t.grading.selectedQuoteLabel}:{" "}
                <strong className="text-vibe-ink">&ldquo;{selectedQuote.text}&rdquo;</strong>{" "}
                <span className="font-mono font-tabular text-vibe-dim">
                  @{formatAudioTime(selectedQuote.sec)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedQuote(null)}
                aria-label={t.grading.clearQuote}
                title={t.grading.clearQuote}
                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label={t.grading.annotationCategoryAria}
              className="vibe-select vibe-select-sm w-full shrink-0 font-semibold sm:w-44"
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
              enterKeyHint="send"
              aria-label={t.grading.pinCommentPh}
              className="vibe-input vibe-input-sm min-w-0 flex-1"
              placeholder={t.grading.pinCommentPh}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  pinNote();
                }
              }}
            />
          </div>
          {replyAudioFileId && !isRecordingReply && (
            <div className="flex flex-wrap items-center gap-2">
              <audio
                controls
                preload="metadata"
                src={`/api/files/${replyAudioFileId}`}
                className="h-8 w-full max-w-xs"
              />
              <button
                type="button"
                onClick={() => setReplyAudioFileId(null)}
                aria-label={t.grading.removeReplyAudio}
                title={t.grading.removeReplyAudio}
                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border/70 pt-2">
            <button
              type="button"
              disabled={Boolean(uploadingTarget) || isRecordingEditReply}
              onClick={() => void toggleVoiceReply("new")}
              className={
                isRecordingReply
                  ? "vibe-btn-danger vibe-btn-sm"
                  : "vibe-btn-secondary vibe-btn-sm"
              }
            >
              {isRecordingReply ? (
                <>
                  <Square className="h-3.5 w-3.5" /> {t.grading.stopReply}
                </>
              ) : uploadingReply ? (
                t.grading.savingLabel
              ) : replyAudioFileId ? (
                <>
                  <Mic className="h-3.5 w-3.5" /> {t.grading.rerecordReply}
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" /> {t.grading.recordReply}
                </>
              )}
            </button>
            <button
              type="button"
              disabled={
                (!comment.trim() && !replyAudioFileId) || isRecordingReply || uploadingReply
              }
              onClick={pinNote}
              className="vibe-btn-primary vibe-btn-sm disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" /> {t.grading.pinTime}
            </button>
          </div>
        </div>
      )}
      {notes.length > 0 && (
        <div className="mt-3 space-y-2">
          {notes.map((n) => {
            const meta = getAnnotationCategoryMeta(n.category);
            const isEditingThis = editingNoteId === n.id;
            return (
              <div
                key={n.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => jumpTo(n.audioTimeSec ?? 0)}
                      className="vibe-brand-bg inline-flex min-h-[40px] items-center rounded px-2 py-0.5 font-mono font-tabular text-[11px] font-bold hover:opacity-90 sm:min-h-0"
                    >
                      {formatAudioTime(n.audioTimeSec)}
                    </button>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      {locale === "vi" ? meta.labelVi : meta.label}
                    </span>
                    {n.quoteText && (
                      <span className="rounded bg-vibe-surface px-1.5 py-0.5 italic text-vibe-sub">
                        &ldquo;{n.quoteText}&rdquo;
                      </span>
                    )}
                  </div>

                  {isEditingThis ? (
                    <div className="mt-2 space-y-2 rounded-lg border border-vibe-border bg-vibe-surface p-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={t.grading.annotationCategoryAria}
                          className="vibe-select vibe-select-sm w-full font-semibold sm:w-44"
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value)}
                        >
                          <option value="PRONUNCIATION">{t.grading.pronunciationOpt}</option>
                          <option value="COHERENCE">{t.grading.fluencyOpt}</option>
                          <option value="LEXICAL">{t.grading.lexicalOpt}</option>
                          <option value="GRAMMAR">{t.grading.grammarOpt}</option>
                          <option value="PRAISE">{t.grading.praiseOpt}</option>
                        </select>
                        <input
                          type="text"
                          aria-label={t.grading.timestampLabel}
                          value={editTimeText}
                          onChange={(e) => setEditTimeText(e.target.value)}
                          className="vibe-input vibe-input-sm w-24 font-mono font-tabular"
                          placeholder="00:00"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditTimeText(formatAudioTime(audioRef.current?.currentTime ?? 0))
                          }
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          <Clock className="h-3.5 w-3.5" /> {t.grading.useCurrentTimeBtn}
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        aria-label={t.grading.pinCommentPh}
                        className="vibe-textarea text-xs"
                        placeholder={t.grading.pinCommentPh}
                        value={editComment}
                        onChange={(e) => setEditComment(e.target.value)}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={Boolean(uploadingTarget) || isRecordingReply}
                            onClick={() => void toggleVoiceReply("edit")}
                            className={
                              isRecordingEditReply
                                ? "vibe-btn-danger vibe-btn-sm"
                                : "vibe-btn-secondary vibe-btn-sm"
                            }
                          >
                            {isRecordingEditReply ? (
                              <>
                                <Square className="h-3.5 w-3.5" /> {t.grading.stopReply}
                              </>
                            ) : uploadingEditReply ? (
                              t.grading.savingLabel
                            ) : editReplyAudioFileId ? (
                              <>
                                <Mic className="h-3.5 w-3.5" /> {t.grading.rerecordReply}
                              </>
                            ) : (
                              <>
                                <Mic className="h-3.5 w-3.5" /> {t.grading.recordReply}
                              </>
                            )}
                          </button>
                          {editReplyAudioFileId && !isRecordingEditReply && (
                            <button
                              type="button"
                              onClick={() => setEditReplyAudioFileId(null)}
                              aria-label={t.grading.removeReplyAudio}
                              title={t.grading.removeReplyAudio}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={cancelEditNote}
                            className="vibe-btn-secondary vibe-btn-sm"
                          >
                            {t.common.cancel}
                          </button>
                          <button
                            type="button"
                            disabled={
                              (!editComment.trim() && !editReplyAudioFileId) ||
                              isRecordingEditReply ||
                              uploadingEditReply
                            }
                            onClick={() => commitEditNote(n)}
                            className="vibe-btn-primary vibe-btn-sm disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5" /> {t.common.save}
                          </button>
                        </div>
                      </div>
                      {editReplyAudioFileId && (
                        <audio
                          controls
                          preload="metadata"
                          src={`/api/files/${editReplyAudioFileId}`}
                          className="h-8 w-full max-w-xs"
                        />
                      )}
                    </div>
                  ) : (
                    <>
                      <p className="break-words text-vibe-ink">{n.comment}</p>
                      {n.replyAudioFileId && (
                        <audio
                          controls
                          preload="metadata"
                          src={`/api/files/${n.replyAudioFileId}`}
                          className="mt-1.5 h-8 w-full max-w-xs"
                        />
                      )}
                    </>
                  )}
                </div>
                {editable && (onUpdateAnnotation || onRemoveAnnotation) && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {onUpdateAnnotation && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() => beginEditNote(n)}
                        aria-label={t.grading.editAnnotation}
                        title={t.grading.editAnnotation}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {onRemoveAnnotation && (
                      <button
                        type="button"
                        onClick={() => {
                          if (editingNoteId === n.id) cancelEditNote();
                          onRemoveAnnotation(n.id);
                        }}
                        aria-label={t.grading.removeAnnotation}
                        title={t.grading.removeAnnotation}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
