"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Highlighter,
  StickyNote,
  Trash2,
  X,
  Check,
  ArrowUpRight,
} from "lucide-react";
import {
  HIGHLIGHT_COLOR_PALETTE,
  getHighlightColorLabel,
  getHighlightHex,
  type HighlightColor,
  type PassageMark,
} from "@/lib/ielts/passage-marks";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { handleTabListKeyDown } from "@/lib/ui/tablist";

export interface SelectionTooltipState {
  groupId: string;
  quote: string;
  startOffset: number;
  endOffset: number;
  x: number;
  y: number;
  flipBelow: boolean;
}

export interface ActiveMarkPopoverState {
  markIds: string[];
  x: number;
  y: number;
  flipBelow: boolean;
}

const COLOR_OPTIONS = HIGHLIGHT_COLOR_PALETTE;

export function computePopoverCoords(
  rect: DOMRect,
  estimatedWidth = 280,
  estimatedHeight = 180,
): {
  x: number;
  y: number;
  flipBelow: boolean;
} {
  const half = estimatedWidth / 2;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const effectiveHalf = Math.min(half, Math.max(0, (vw - 24) / 2));
  const rawX = rect.left + rect.width / 2;
  const x = Math.max(effectiveHalf + 12, Math.min(vw - effectiveHalf - 12, rawX));
  const flipBelow = rect.top < estimatedHeight + 24;
  const rawY = flipBelow ? rect.bottom + 10 : rect.top - 10;
  const y = flipBelow
    ? Math.min(vh - 24, Math.max(12, rawY))
    : Math.max(estimatedHeight + 12, Math.min(vh - 24, rawY));
  return { x, y, flipBelow };
}

export function SelectionFloatingTooltip({
  state,
  defaultColor,
  enableNotes = true,
  onPickColor,
  onHighlight,
  onSaveNote,
  onBookmark,
  onAddToVocab,
  onClose,
}: {
  state: SelectionTooltipState;
  defaultColor: HighlightColor;
  enableNotes?: boolean;
  onPickColor: (c: HighlightColor) => void;
  onHighlight: (color: HighlightColor) => void;
  onSaveNote: (note: string, color: HighlightColor) => void;
  onBookmark: () => void;
  onAddToVocab?: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const [noteMode, setNoteMode] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [color, setColor] = useState<HighlightColor>(defaultColor);
  const layerId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    pushOverlayLayer(layerId, { lockScroll: false });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(layerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(layerId);
    };
  }, [layerId]);

  const resolvedTop =
    noteMode && !state.flipBelow ? Math.max(200, state.y) : state.y;

  return (
    <div
      data-passage-popover="true"
      role={noteMode ? "dialog" : "toolbar"}
      aria-label={noteMode ? t.ielts.markNote : t.ielts.markHighlight}
      style={{
        position: "fixed",
        left: `${state.x}px`,
        top: `${resolvedTop}px`,
        transform: state.flipBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
        zIndex: 70,
      }}
      className="max-w-[calc(100vw-24px)] rounded-xl border border-slate-700 bg-slate-900 p-2 text-white shadow-2xl"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {!noteMode ? (
        <div className="flex flex-wrap items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => onHighlight(color)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-slate-800 sm:min-h-0"
            aria-label={t.ielts.markHighlight}
          >
            <Highlighter className="h-3.5 w-3.5 text-amber-300" />
            {t.ielts.markHighlight}
          </button>
          <div className="flex items-center gap-0 sm:gap-1 sm:px-1">
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={color === c.key}
                onClick={() => {
                  setColor(c.key);
                  onPickColor(c.key);
                  onHighlight(c.key);
                }}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full transition hover:bg-slate-800 sm:min-h-6 sm:min-w-6 sm:p-1 sm:hover:bg-slate-800/80"
                aria-label={`${t.ielts.markHighlight} (${getHighlightColorLabel(c.key, locale)})`}
                title={`${t.ielts.markHighlight} (${getHighlightColorLabel(c.key, locale)})`}
              >
                <span
                  className={`block h-4 w-4 rounded-full border transition hover:scale-110 ${
                    color === c.key ? "border-white ring-1 ring-white/60" : "border-slate-600"
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              </button>
            ))}
          </div>
          {enableNotes && (
            <>
              <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />
              <button
                type="button"
                onClick={() => setNoteMode(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-slate-800 sm:min-h-0"
                aria-label={t.ielts.markNote}
              >
                <StickyNote className="h-3.5 w-3.5 text-cyan-300" />
                {t.ielts.markNote}
              </button>
              <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />
              <button
                type="button"
                onClick={onBookmark}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-slate-800 sm:min-h-0"
                aria-label={t.ielts.markBookmark}
              >
                <Bookmark className="h-3.5 w-3.5 text-blue-300" />
                {t.ielts.markBookmark}
              </button>
            </>
          )}
          {onAddToVocab && (
            <>
              <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />
              <button
                type="button"
                onClick={onAddToVocab}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-slate-800 sm:min-h-0"
                aria-label={t.ielts.markAddVocab}
              >
                {t.ielts.markAddVocab}
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="w-64 space-y-2 p-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-semibold text-slate-300">
              &ldquo;{state.quote.slice(0, 38)}
              {state.quote.length > 38 ? "…" : ""}&rdquo;
            </span>
            <button
              type="button"
              onClick={onClose}
              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label={t.common.close}
              title={t.common.close}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <textarea
            rows={2}
            autoFocus
            aria-label={t.ielts.markNotePlaceholder}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={t.ielts.markNotePlaceholder}
            className="vibe-textarea border-slate-700 bg-slate-800 text-xs text-white placeholder-slate-400 focus:border-cyan-400"
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && noteText.trim()) {
                onSaveNote(noteText.trim(), color);
              }
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-0 sm:gap-1">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={color === c.key}
                  onClick={() => setColor(c.key)}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full sm:min-h-6 sm:min-w-6 sm:p-1"
                  aria-label={getHighlightColorLabel(c.key, locale)}
                  title={getHighlightColorLabel(c.key, locale)}
                >
                  <span
                    className={`block h-4 w-4 rounded-full border ${
                      color === c.key ? "scale-110 border-white" : "border-slate-600"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!noteText.trim()}
              onClick={() => onSaveNote(noteText.trim(), color)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-vibe-teal px-2.5 py-1 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 sm:min-h-0"
            >
              <Check className="h-3 w-3" /> {t.ielts.markSaveNote}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActiveMarkFloatingPopover({
  state,
  marks,
  enableNotes = true,
  onUpdate,
  onDelete,
  onClose,
}: {
  state: ActiveMarkPopoverState;
  marks: PassageMark[];
  enableNotes?: boolean;
  onUpdate: (id: string, patch: Partial<PassageMark>) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const layerId = useId();
  const editingNoteIdRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    editingNoteIdRef.current = editingNoteId;
  }, [editingNoteId]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    pushOverlayLayer(layerId, { lockScroll: false });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(layerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (editingNoteIdRef.current !== null) {
          setEditingNoteId(null);
        } else {
          onCloseRef.current();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(layerId);
    };
  }, [layerId]);

  const activeMarks = marks.filter((m) => state.markIds.includes(m.id));
  if (activeMarks.length === 0) return null;

  const estimatedTopGuard = Math.min(340, 140 + activeMarks.length * 105);
  const resolvedTop = !state.flipBelow ? Math.max(estimatedTopGuard, state.y) : state.y;

  return (
    <div
      data-passage-popover="true"
      role="dialog"
      aria-label={t.ielts.markEditTitle}
      style={{
        position: "fixed",
        left: `${state.x}px`,
        top: `${resolvedTop}px`,
        transform: state.flipBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
        zIndex: 70,
      }}
      className="max-h-[70vh] w-72 max-w-[calc(100vw-24px)] space-y-2 overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-white shadow-2xl"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {activeMarks.length > 1
            ? t.ielts.markMultiTitle.replace("{count}", String(activeMarks.length))
            : t.ielts.markEditTitle}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label={t.common.close}
          title={t.common.close}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {activeMarks.map((m) => {
        const isEditing = editingNoteId === m.id;
        return (
          <div key={m.id} className="space-y-2 rounded-lg bg-slate-800/80 p-2">
            <div className="truncate text-[11px] italic text-slate-300">
              &ldquo;{m.quote}&rdquo;
            </div>

            {isEditing ? (
              <div className="space-y-1.5">
                <textarea
                  rows={2}
                  autoFocus
                  aria-label={t.ielts.markEditNotePlaceholder}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      onUpdate(m.id, { note: draftNote.trim() || undefined });
                      setEditingNoteId(null);
                    }
                  }}
                  className="vibe-textarea border-slate-600 bg-slate-900 text-xs text-white placeholder-slate-400 focus:border-cyan-400"
                  placeholder={t.ielts.markEditNotePlaceholder}
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingNoteId(null)}
                    className="min-h-10 rounded px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700 sm:min-h-0"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate(m.id, { note: draftNote.trim() || undefined });
                      setEditingNoteId(null);
                    }}
                    className="min-h-10 rounded bg-vibe-teal px-2 py-0.5 text-[11px] font-bold text-white hover:opacity-90 sm:min-h-0"
                  >
                    {t.common.save}
                  </button>
                </div>
              </div>
            ) : (
              m.note && (
                <div className="rounded border border-cyan-500/30 bg-cyan-950/40 px-2 py-1.5 text-[11px] text-cyan-100">
                  {m.note}
                </div>
              )
            )}

            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
              <div className="flex items-center gap-0 sm:gap-1">
                {COLOR_OPTIONS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={Boolean(m.highlighted && m.color === c.key)}
                    onClick={() => onUpdate(m.id, { highlighted: true, color: c.key })}
                    className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full sm:min-h-6 sm:min-w-6 sm:p-1"
                    aria-label={getHighlightColorLabel(c.key, locale)}
                    title={getHighlightColorLabel(c.key, locale)}
                  >
                    <span
                      className={`block h-4 w-4 rounded-full border ${
                        m.highlighted && m.color === c.key ? "scale-110 border-white" : "border-slate-600"
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                {enableNotes && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(m.id);
                        setDraftNote(m.note ?? "");
                      }}
                      className="inline-flex min-h-10 items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700 sm:min-h-0 sm:px-1.5"
                    >
                      <StickyNote className="h-3 w-3" /> {m.note ? t.ielts.markEditNoteBtn : t.ielts.markNote}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdate(m.id, { bookmarked: !m.bookmarked })}
                      className={`vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost hover:bg-slate-700 ${
                        m.bookmarked ? "text-amber-300 hover:text-amber-200" : "text-slate-300 hover:text-white"
                      }`}
                      aria-label={m.bookmarked ? t.ielts.markRemoveBookmark : t.ielts.markAddBookmark}
                      title={m.bookmarked ? t.ielts.markRemoveBookmark : t.ielts.markAddBookmark}
                    >
                      {m.bookmarked ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onDelete(m.id)}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost text-red-400 hover:bg-slate-700 hover:text-red-300"
                  aria-label={t.ielts.markRemove}
                  title={t.ielts.markRemove}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function NotesAndBookmarksDrawer({
  activeTab,
  onTabChange,
  marks,
  groupMeta,
  scratchpad,
  mode = "PRACTICE",
  onScratchpadChange,
  onJumpToMark,
  onToggleBookmark,
  onDeleteMark,
  onClose,
}: {
  activeTab: "bookmarks" | "highlights" | "scratchpad";
  onTabChange: (t: "bookmarks" | "highlights" | "scratchpad") => void;
  marks: PassageMark[];
  groupMeta: Map<string, { label: string; skill: string }>;
  scratchpad: string;
  mode?: "EXAM" | "PRACTICE";
  onScratchpadChange: (val: string) => void;
  onJumpToMark: (mark: PassageMark) => void;
  onToggleBookmark: (mark: PassageMark) => void;
  onDeleteMark: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const bookmarks = marks.filter((m) => m.bookmarked);
  const notesAndHl = marks.filter((m) => m.highlighted || m.note);
  const drawerLayerId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    pushOverlayLayer(drawerLayerId, { lockScroll: false });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(drawerLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(drawerLayerId);
    };
  }, [drawerLayerId]);

  return (
    <aside
      aria-label={t.ielts.notes}
      className="fixed bottom-16 right-4 z-40 flex max-h-[65vh] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-vibe-border bg-vibe-surface shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-vibe-border px-3 py-2">
        <div
          className="vibe-segmented min-w-0 overflow-x-auto"
          role="tablist"
          aria-label={t.ielts.notes}
          onKeyDown={(e) =>
            handleTabListKeyDown(
              e,
              ["bookmarks", "highlights", "scratchpad"] as const,
              activeTab,
              onTabChange,
            )
          }
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bookmarks"}
            tabIndex={activeTab === "bookmarks" ? 0 : -1}
            onClick={() => onTabChange("bookmarks")}
            className={`vibe-segmented-btn font-tabular focus-visible:outline-offset-[-2px] ${
              activeTab === "bookmarks" ? "vibe-segmented-btn-active" : ""
            }`}
          >
            {t.ielts.drawerBookmarks} ({bookmarks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "highlights"}
            tabIndex={activeTab === "highlights" ? 0 : -1}
            onClick={() => onTabChange("highlights")}
            className={`vibe-segmented-btn font-tabular focus-visible:outline-offset-[-2px] ${
              activeTab === "highlights" ? "vibe-segmented-btn-active" : ""
            }`}
          >
            {t.ielts.drawerNotes} ({notesAndHl.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "scratchpad"}
            tabIndex={activeTab === "scratchpad" ? 0 : -1}
            onClick={() => onTabChange("scratchpad")}
            className={`vibe-segmented-btn focus-visible:outline-offset-[-2px] ${
              activeTab === "scratchpad" ? "vibe-segmented-btn-active" : ""
            }`}
          >
            {t.ielts.drawerPad}
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.ielts.drawerClose}
          title={t.ielts.drawerClose}
          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div role="tabpanel" className="flex-1 overflow-y-auto p-3">
        {activeTab === "scratchpad" ? (
          <textarea
            rows={9}
            spellCheck={mode === "PRACTICE"}
            autoCorrect={mode === "EXAM" ? "off" : undefined}
            autoCapitalize={mode === "EXAM" ? "off" : undefined}
            autoComplete="off"
            aria-label={t.ielts.drawerScratchpadPh}
            className="vibe-textarea resize-none text-xs leading-relaxed"
            placeholder={t.ielts.drawerScratchpadPh}
            value={scratchpad}
            onChange={(e) => onScratchpadChange(e.target.value)}
          />
        ) : activeTab === "bookmarks" ? (
          bookmarks.length === 0 ? (
            <div className="py-8 text-center text-xs text-vibe-dim">
              {t.ielts.drawerBookmarksEmpty}
            </div>
          ) : (
            <div className="space-y-2">
              {bookmarks.map((m) => {
                const gm = groupMeta.get(m.groupId);
                return (
                  <div key={m.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate text-[10px] font-bold uppercase tracking-wider text-vibe-brand">
                        {gm ? gm.label : t.ielts.passageUnit}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onJumpToMark(m)}
                          className="vibe-btn-ghost vibe-btn-sm text-vibe-brand"
                        >
                          {t.ielts.drawerJump} <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(m)}
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                          aria-label={t.ielts.markRemoveBookmark}
                          title={t.ielts.markRemoveBookmark}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="line-clamp-2 italic text-vibe-ink">
                      &ldquo;{m.quote}&rdquo;
                    </div>
                    {m.note && (
                      <div className="mt-1 rounded bg-cyan-50 px-2 py-1 text-[11px] text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
                        {m.note}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : notesAndHl.length === 0 ? (
          <div className="py-8 text-center text-xs text-vibe-dim">
            {t.ielts.drawerNotesEmpty}
          </div>
        ) : (
          <div className="space-y-2">
            {notesAndHl.map((m) => {
              const gm = groupMeta.get(m.groupId);
              return (
                <div key={m.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: getHighlightHex(m.color) }}
                      />
                      <span className="truncate text-[10px] font-bold uppercase tracking-wider text-vibe-sub">
                        {gm ? gm.label : t.ielts.passageUnit}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onJumpToMark(m)}
                          className="vibe-btn-ghost vibe-btn-sm text-vibe-brand"
                        >
                          {t.ielts.drawerGo} <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMark(m.id)}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        aria-label={t.ielts.markRemove}
                        title={t.ielts.markRemove}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="line-clamp-2 italic text-vibe-ink">
                    &ldquo;{m.quote}&rdquo;
                  </div>
                  {m.note && (
                    <div className="mt-1 rounded bg-cyan-50 px-2 py-1 text-[11px] text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200">
                      {m.note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
