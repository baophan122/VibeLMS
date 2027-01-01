"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, Heading } from "@aws-amplify/ui-react";
import { Check, Lock, NotebookPen, Pencil, Plus, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { STUDENT_NOTE_MAX_LENGTH } from "@/lib/auth/profile-access";
import { formatDateShort, getInitials } from "@/lib/utils";

export interface StudentNoteItem {
  id: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  canModify: boolean;
  author: {
    id: string;
    name: string;
    role: string;
    avatarColor: string;
    avatarFileId: string | null;
  };
}

function formatNoteTimestamp(iso: string, locale: "en" | "vi", useUtc: boolean): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const time = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
    ...(useUtc ? { timeZone: "UTC" } : {}),
  }).format(date);
  return `${formatDateShort(date, locale, useUtc ? "UTC" : null)} · ${time}`;
}

export function StudentNotesCard({
  studentId,
  initialNotes,
}: {
  studentId: string;
  initialNotes: StudentNoteItem[];
}) {
  const { t, locale } = useLocale();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const [notes, setNotes] = useState<StudentNoteItem[]>(initialNotes);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content) return;
    setAdding(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/students/${studentId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.note) {
        setFeedback({ tone: "error", text: data.error ?? t.profile.noteError });
        return;
      }
      setNotes((prev) => [data.note as StudentNoteItem, ...prev]);
      setDraft("");
      setFeedback({ tone: "success", text: t.profile.noteSaved });
    } catch {
      setFeedback({ tone: "error", text: t.profile.noteError });
    } finally {
      setAdding(false);
    }
  }

  function startEdit(note: StudentNoteItem) {
    setEditingId(note.id);
    setEditDraft(note.content);
    setConfirmDeleteId(null);
    setFeedback(null);
  }

  async function handleSaveEdit(noteId: string) {
    const content = editDraft.trim();
    if (!content) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/students/${studentId}/notes/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.note) {
        setFeedback({ tone: "error", text: data.error ?? t.profile.noteError });
        return;
      }
      setNotes((prev) => prev.map((n) => (n.id === noteId ? (data.note as StudentNoteItem) : n)));
      setEditingId(null);
      setEditDraft("");
      setFeedback({ tone: "success", text: t.profile.noteUpdated });
    } catch {
      setFeedback({ tone: "error", text: t.profile.noteError });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(noteId: string) {
    setDeletingId(noteId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/students/${studentId}/notes/${noteId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFeedback({ tone: "error", text: data.error ?? t.profile.noteError });
        return;
      }
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      setConfirmDeleteId(null);
      setFeedback({ tone: "success", text: t.profile.noteDeleted });
    } catch {
      setFeedback({ tone: "error", text: t.profile.noteError });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Card variation="outlined" padding="0">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <NotebookPen className="h-4 w-4 text-[var(--vibe-secondary,#0E7490)]" />
            <Heading level={5} className="font-bold">
              {t.profile.teacherNotesTitle}
            </Heading>
            {notes.length > 0 && <Badge size="small">{notes.length}</Badge>}
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-[11px] font-semibold text-vibe-dim">
            <Lock className="h-3 w-3" />
            {t.profile.teacherNotesPrivate}
          </span>
        </div>

        {feedback && <Alert variation={feedback.tone}>{feedback.text}</Alert>}

        <form onSubmit={handleAdd} className="space-y-2.5">
          <textarea
            rows={3}
            maxLength={STUDENT_NOTE_MAX_LENGTH}
            placeholder={t.profile.teacherNotesPlaceholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full resize-y rounded-xl border border-vibe-border-strong bg-vibe-canvas px-3.5 py-2.5 text-sm leading-relaxed text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              size="small"
              variation="primary"
              isLoading={adding}
              isDisabled={!draft.trim()}
              className="w-full sm:w-auto"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {adding ? t.profile.addingNote : t.profile.addNoteBtn}
            </Button>
          </div>
        </form>

        {notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-vibe-border bg-vibe-canvas/60 px-4 py-5 text-center text-xs text-vibe-sub">
            {t.profile.noNotesYet}
          </div>
        ) : (
          <div className="space-y-3">
            {notes.map((note) => {
              const isEditing = editingId === note.id;
              const isConfirmingDelete = confirmDeleteId === note.id;
              const wasEdited =
                new Date(note.updatedAt).getTime() - new Date(note.createdAt).getTime() > 5000;

              return (
                <div
                  key={note.id}
                  className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {note.author.avatarFileId ? (
                        <img
                          src={`/api/files/${note.author.avatarFileId}`}
                          alt={note.author.name}
                          className="h-7 w-7 shrink-0 rounded-full border border-vibe-border object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                          style={{ backgroundColor: note.author.avatarColor }}
                        >
                          {getInitials(note.author.name)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-vibe-ink">
                          {note.author.name}
                        </div>
                        <div className="text-[11px] text-vibe-dim">
                          {formatNoteTimestamp(note.createdAt, locale, !mounted)}
                          {wasEdited ? ` · ${t.profile.editedLabel}` : ""}
                        </div>
                      </div>
                    </div>

                    {note.canModify && !isEditing && (
                      <div className="flex shrink-0 items-center gap-1">
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <span className="hidden text-[11px] font-semibold text-red-600 sm:inline dark:text-red-400">
                              {t.profile.deleteNoteConfirm}
                            </span>
                            <button
                              type="button"
                              disabled={deletingId === note.id}
                              onClick={() => handleDelete(note.id)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-red-600 px-2.5 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50 sm:h-7"
                            >
                              <Check className="h-3 w-3" />
                              {t.common.delete}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === note.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink sm:h-7 sm:w-7"
                              aria-label={t.common.cancel}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(note)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vibe-dim transition hover:bg-vibe-muted hover:text-vibe-ink sm:h-7 sm:w-7"
                              aria-label={t.common.edit}
                              title={t.common.edit}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(note.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-vibe-dim transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 sm:h-7 sm:w-7"
                              aria-label={t.common.delete}
                              title={t.common.delete}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="mt-3 space-y-2">
                      <textarea
                        rows={3}
                        maxLength={STUDENT_NOTE_MAX_LENGTH}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        className="w-full resize-y rounded-lg border border-vibe-border-strong bg-vibe-surface px-3 py-2 text-sm leading-relaxed text-vibe-ink focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
                      />
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          size="small"
                          isDisabled={savingEdit}
                          onClick={() => {
                            setEditingId(null);
                            setEditDraft("");
                          }}
                        >
                          {t.common.cancel}
                        </Button>
                        <Button
                          size="small"
                          variation="primary"
                          isLoading={savingEdit}
                          isDisabled={!editDraft.trim()}
                          onClick={() => handleSaveEdit(note.id)}
                        >
                          {t.common.save}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2.5 whitespace-pre-line break-words text-sm leading-relaxed text-vibe-ink">
                      {note.content}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
