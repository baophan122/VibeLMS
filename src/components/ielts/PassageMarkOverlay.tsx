"use client";

import { useEffect, useState } from "react";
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

export function computePopoverCoords(rect: DOMRect, estimatedWidth = 280): {
  x: number;
  y: number;
  flipBelow: boolean;
} {
  const half = estimatedWidth / 2;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const effectiveHalf = Math.min(half, Math.max(0, (vw - 24) / 2));
  const rawX = rect.left + rect.width / 2;
  const x = Math.max(effectiveHalf + 12, Math.min(vw - effectiveHalf - 12, rawX));
  const flipBelow = rect.top < 140;
  const y = flipBelow ? rect.bottom + 10 : rect.top - 10;
  return { x, y, flipBelow };
}

export function SelectionFloatingTooltip({
  state,
  defaultColor,
  onPickColor,
  onHighlight,
  onSaveNote,
  onBookmark,
  onAddToVocab,
  onClose,
}: {
  state: SelectionTooltipState;
  defaultColor: HighlightColor;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      data-passage-popover="true"
      style={{
        position: "fixed",
        left: `${state.x}px`,
        top: `${state.y}px`,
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
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-slate-800 sm:min-h-0"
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
                onClick={() => {
                  setColor(c.key);
                  onPickColor(c.key);
                  onHighlight(c.key);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-slate-800 sm:h-auto sm:w-auto sm:p-0.5 sm:hover:bg-transparent"
                aria-label={`${t.ielts.markHighlight} (${getHighlightColorLabel(c.key, locale)})`}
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
          <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />
          <button
            type="button"
            onClick={() => setNoteMode(true)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-slate-800 sm:min-h-0"
            aria-label={t.ielts.markNote}
          >
            <StickyNote className="h-3.5 w-3.5 text-cyan-300" />
            {t.ielts.markNote}
          </button>
          <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />
          <button
            type="button"
            onClick={onBookmark}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition hover:bg-slate-800 sm:min-h-0"
            aria-label={t.ielts.markBookmark}
          >
            <Bookmark className="h-3.5 w-3.5 text-blue-300" />
            {t.ielts.markBookmark}
          </button>
          {onAddToVocab && (
            <>
              <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />
              <button
                type="button"
                onClick={onAddToVocab}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-slate-800 sm:min-h-0"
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
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-white sm:h-auto sm:w-auto sm:hover:bg-transparent"
              aria-label={t.common.cancel}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <textarea
            rows={2}
            autoFocus
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={t.ielts.markNotePlaceholder}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white placeholder-slate-400 focus:border-cyan-400 focus:outline-none"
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
                  onClick={() => setColor(c.key)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full sm:h-auto sm:w-auto"
                  aria-label={getHighlightColorLabel(c.key, locale)}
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
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#0E7490] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#0891B2] disabled:opacity-50 sm:min-h-0"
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
  onUpdate,
  onDelete,
  onClose,
}: {
  state: ActiveMarkPopoverState;
  marks: PassageMark[];
  onUpdate: (id: string, patch: Partial<PassageMark>) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const activeMarks = marks.filter((m) => state.markIds.includes(m.id));
  if (activeMarks.length === 0) return null;

  return (
    <div
      data-passage-popover="true"
      style={{
        position: "fixed",
        left: `${state.x}px`,
        top: `${state.y}px`,
        transform: state.flipBelow ? "translate(-50%, 0)" : "translate(-50%, -100%)",
        zIndex: 70,
      }}
      className="w-72 max-w-[calc(100vw-24px)] space-y-2 rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-white shadow-2xl"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          {activeMarks.length > 1
            ? t.ielts.markMultiTitle.replace("{count}", String(activeMarks.length))
            : t.ielts.markEditTitle}
        </span>
        <button type="button" onClick={onClose} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-white sm:h-auto sm:w-auto sm:hover:bg-transparent" aria-label={t.common.close}>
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
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  className="w-full rounded border border-slate-600 bg-slate-900 px-2 py-1 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  placeholder={t.ielts.markEditNotePlaceholder}
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingNoteId(null)}
                    className="min-h-[36px] rounded px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700 sm:min-h-0"
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate(m.id, { note: draftNote.trim() || undefined });
                      setEditingNoteId(null);
                    }}
                    className="min-h-[36px] rounded bg-[#0E7490] px-2 py-0.5 text-[11px] font-bold text-white sm:min-h-0"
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
                    onClick={() => onUpdate(m.id, { highlighted: true, color: c.key })}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full sm:h-auto sm:w-auto"
                    aria-label={getHighlightColorLabel(c.key, locale)}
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
                <button
                  type="button"
                  onClick={() => {
                    setEditingNoteId(m.id);
                    setDraftNote(m.note ?? "");
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700 sm:min-h-0 sm:px-1.5"
                >
                  <StickyNote className="h-3 w-3" /> {m.note ? t.ielts.markEditNoteBtn : t.ielts.markNote}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate(m.id, { bookmarked: !m.bookmarked })}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded text-[11px] font-semibold hover:bg-slate-700 sm:h-auto sm:w-auto sm:px-1.5 sm:py-1 ${
                    m.bookmarked ? "text-amber-300" : "text-slate-300"
                  }`}
                  aria-label={m.bookmarked ? t.ielts.markRemoveBookmark : t.ielts.markAddBookmark}
                >
                  {m.bookmarked ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(m.id)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded p-1 text-red-400 hover:bg-slate-700 sm:h-auto sm:w-auto"
                  aria-label={t.ielts.markRemove}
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
  onScratchpadChange: (val: string) => void;
  onJumpToMark: (mark: PassageMark) => void;
  onToggleBookmark: (mark: PassageMark) => void;
  onDeleteMark: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const bookmarks = marks.filter((m) => m.bookmarked);
  const notesAndHl = marks.filter((m) => m.highlighted || m.note);

  return (
    <aside className="fixed bottom-16 right-4 z-40 flex max-h-[65vh] w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-vibe-border bg-vibe-surface shadow-2xl">
      <div className="flex items-center justify-between gap-2 border-b border-vibe-border px-3 py-2">
        <div className="flex flex-wrap gap-1 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => onTabChange("bookmarks")}
            className={`min-h-[36px] rounded-md px-2 py-1 sm:min-h-0 ${
              activeTab === "bookmarks"
                ? "bg-[#1D4E89] text-white"
                : "text-vibe-sub hover:bg-vibe-muted"
            }`}
          >
            {t.ielts.drawerBookmarks} ({bookmarks.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange("highlights")}
            className={`min-h-[36px] rounded-md px-2 py-1 sm:min-h-0 ${
              activeTab === "highlights"
                ? "bg-[#1D4E89] text-white"
                : "text-vibe-sub hover:bg-vibe-muted"
            }`}
          >
            {t.ielts.drawerNotes} ({notesAndHl.length})
          </button>
          <button
            type="button"
            onClick={() => onTabChange("scratchpad")}
            className={`min-h-[36px] min-w-[36px] rounded-md px-2 py-1 sm:min-h-0 sm:min-w-0 ${
              activeTab === "scratchpad"
                ? "bg-[#1D4E89] text-white"
                : "text-vibe-sub hover:bg-vibe-muted"
            }`}
          >
            {t.ielts.drawerPad}
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.ielts.drawerClose}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded hover:bg-vibe-muted sm:h-auto sm:w-auto sm:hover:bg-transparent"
        >
          <X className="h-4 w-4 text-vibe-dim hover:text-vibe-ink" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === "scratchpad" ? (
          <textarea
            rows={9}
            className="w-full resize-none rounded-lg border border-vibe-border bg-vibe-canvas p-2.5 text-xs leading-relaxed focus:border-[#1D4E89] focus:outline-none"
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
                      <span className="truncate text-[10px] font-bold uppercase tracking-wider text-[#1D4E89] dark:text-[#60A5FA]">
                        {gm ? gm.label : t.ielts.passageUnit}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onJumpToMark(m)}
                          className="inline-flex min-h-[36px] items-center gap-0.5 rounded bg-[#1D4E89]/10 px-2 py-0.5 text-[10px] font-bold text-[#1D4E89] hover:bg-[#1D4E89]/20 dark:text-[#93C5FD] sm:min-h-0 sm:px-1.5"
                        >
                          {t.ielts.drawerJump} <ArrowUpRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(m)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded text-vibe-dim hover:bg-vibe-muted hover:text-red-600 sm:h-auto sm:w-auto sm:hover:bg-transparent"
                          aria-label={t.ielts.markRemoveBookmark}
                        >
                          <Trash2 className="h-3 w-3" />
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
                        className="inline-flex min-h-[36px] items-center gap-0.5 rounded bg-vibe-muted px-2 py-0.5 text-[10px] font-bold text-vibe-ink hover:opacity-80 sm:min-h-0 sm:px-1.5"
                      >
                        {t.ielts.drawerGo} <ArrowUpRight className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMark(m.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded text-vibe-dim hover:bg-vibe-muted hover:text-red-600 sm:h-auto sm:w-auto sm:hover:bg-transparent"
                        aria-label={t.ielts.markRemove}
                      >
                        <Trash2 className="h-3 w-3" />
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
