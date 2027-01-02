"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Alert, Badge, Button, Card, Heading } from "@aws-amplify/ui-react";
import { Check, Lock, NotebookPen, Pencil, Plus, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  UserAvatar,
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { STUDENT_NOTE_MAX_LENGTH } from "@/lib/auth/profile-access";
import { formatDateTime } from "@/lib/utils";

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
  } | null;
}

export function StudentNotesCard({
  studentId,
  initialNotes,
}: {
  studentId: string;
  initialNotes: StudentNoteItem[];
}) {
  const { t, locale } = useLocale();
  const deletedUserLabel =
    (t.common as Record<string, string>).deletedUser ??
    (locale === "vi" ? "Người dùng đã xóa" : "Deleted user");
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
  const deleteConfirmLayerId = useId();

  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    pushOverlayLayer(deleteConfirmLayerId, { lockScroll: false });
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(deleteConfirmLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setConfirmDeleteId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      popOverlayLayer(deleteConfirmLayerId);
    };
  }, [confirmDeleteId, deleteConfirmLayerId]);

  async function submitNewNote() {
    const content = draft.trim();
    if (!content || adding) return;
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

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    void submitNewNote();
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
    <Card variation="outlined" padding="1.25rem">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <NotebookPen className="h-4 w-4 text-vibe-secondary" />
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
            aria-label={t.profile.teacherNotesPlaceholder}
            placeholder={t.profile.teacherNotesPlaceholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && draft.trim() && !adding) {
                e.preventDefault();
                void submitNewNote();
              }
            }}
            className="vibe-textarea resize-y"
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
                      <UserAvatar
                        name={note.author?.name ?? deletedUserLabel}
                        avatarFileId={note.author?.avatarFileId ?? null}
                        avatarColor={note.author?.avatarColor ?? "#64748b"}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div
                          className={
                            note.author
                              ? "truncate text-xs font-bold text-vibe-ink"
                              : "truncate text-xs font-semibold italic text-vibe-dim"
                          }
                        >
                          {note.author?.name ?? deletedUserLabel}
                        </div>
                        <div className="text-[11px] text-vibe-dim">
                          {formatDateTime(note.createdAt, locale, mounted ? null : "UTC")}
                          {wasEdited ? ` · ${t.profile.editedLabel}` : ""}
                        </div>
                      </div>
                    </div>

                    {note.canModify && !isEditing && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isConfirmingDelete ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                              {t.profile.deleteNoteConfirm}
                            </span>
                            <button
                              type="button"
                              disabled={deletingId === note.id}
                              onClick={() => handleDelete(note.id)}
                              className="vibe-btn-danger vibe-btn-sm"
                            >
                              <Check className="h-3.5 w-3.5" />
                              {t.common.delete}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === note.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="vibe-icon-btn vibe-icon-btn-sm"
                              aria-label={t.common.cancel}
                              title={t.common.cancel}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(note)}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                              aria-label={t.common.edit}
                              title={t.common.edit}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(note.id)}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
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
                        aria-label={t.profile.teacherNotesTitle}
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && editDraft.trim() && !savingEdit) {
                            e.preventDefault();
                            void handleSaveEdit(note.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            setEditingId(null);
                            setEditDraft("");
                          }
                        }}
                        className="vibe-textarea resize-y"
                      />
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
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
                          type="button"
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
