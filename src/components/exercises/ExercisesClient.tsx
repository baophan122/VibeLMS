"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Flex,
  SelectField,
  SwitchField,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import { BookOpen, ClipboardCheck, Copy, FileText, Pencil, Plus, Search, Send, Trash2, Users } from "lucide-react";
import { EmptyState, ModalDialog, PageHeader, SkillBadge, StatusBadge } from "@/components/ui";
import { formatAudienceBadgeLabel } from "@/components/ui/AudienceSelector";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateShort } from "@/lib/utils";

export interface ExerciseSummary {
  id: string;
  title: string;
  description: string;
  skill: string;
  kind: "ASSIGNMENT" | "EXAM";
  level: string;
  status?: string;
  audienceScope?: string;
  audienceClassroomId?: string | null;
  audienceClassroomTitle?: string | null;
  audienceStudentId?: string | null;
  audienceStudentName?: string | null;
  isWorksheet: boolean;
  questionCount: number;
  assignedCount: number;
  updatedAt: string;
}

export interface DirectAssignmentSummary {
  id: string;
  title: string;
  instructions?: string;
  targetScope: string;
  targetStudentName: string | null;
  exerciseTitle: string;
  skill: string;
  openAt?: string | null;
  dueAt: string | null;
  timeLimitMin?: number | null;
  maxAttempts: number;
  allowLate?: boolean;
  showAnswerKey?: boolean;
  submittedCount: number;
}

const SKILL_FILTERS = ["ALL", "GRAMMAR", "VOCABULARY", "READING", "LISTENING", "WRITING", "SPEAKING", "MIXED"];

export function ExercisesClient({
  initialExercises,
  classrooms,
  generalStudents = [],
  initialDirectAssignments = [],
}: {
  initialExercises: ExerciseSummary[];
  classrooms: Array<{ id: string; title: string }>;
  generalStudents?: Array<{ id: string; name: string; email: string }>;
  initialDirectAssignments?: DirectAssignmentSummary[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [exercises, setExercises] = useState(initialExercises);
  const [directAssignments, setDirectAssignments] = useState(initialDirectAssignments);
  const [editDirectTarget, setEditDirectTarget] = useState<DirectAssignmentSummary | null>(null);
  const [editDirectTitle, setEditDirectTitle] = useState("");
  const [editDirectInstructions, setEditDirectInstructions] = useState("");
  const [editDirectOpen, setEditDirectOpen] = useState("");
  const [editDirectDue, setEditDirectDue] = useState("");
  const [editDirectTimeLimit, setEditDirectTimeLimit] = useState("");
  const [editDirectMaxAttempts, setEditDirectMaxAttempts] = useState("1");
  const [editDirectAllowLate, setEditDirectAllowLate] = useState(true);
  const [editDirectShowKey, setEditDirectShowKey] = useState(true);
  const [editDirectBusy, setEditDirectBusy] = useState(false);
  const [unassignDirectTarget, setUnassignDirectTarget] = useState<DirectAssignmentSummary | null>(null);
  const [unassignDirectBusy, setUnassignDirectBusy] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    setExercises(initialExercises);
  }, [initialExercises]);

  useEffect(() => {
    setDirectAssignments(initialDirectAssignments);
  }, [initialDirectAssignments]);
  const [kindFilter, setKindFilter] = useState<"ALL" | "ASSIGNMENT" | "EXAM">("ALL");
  const [skillFilter, setSkillFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Assign modal
  const [assignTarget, setAssignTarget] = useState<ExerciseSummary | null>(null);
  const [targetScope, setTargetScope] = useState<"CLASSROOM" | "GENERAL_STUDENTS" | "DIRECT_STUDENT">(
    classrooms.length > 0 ? "CLASSROOM" : "GENERAL_STUDENTS",
  );
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [targetStudentId, setTargetStudentId] = useState(generalStudents[0]?.id ?? "");
  const [assignTitle, setAssignTitle] = useState("");
  const [assignInstructions, setAssignInstructions] = useState("");
  const [openAt, setOpenAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [timeLimitMin, setTimeLimitMin] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [allowLate, setAllowLate] = useState(true);
  const [showAnswerKey, setShowAnswerKey] = useState(true);
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ExerciseSummary | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/exercises/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setDeleteError(data.error ?? t.exercises.deleteError);
        return;
      }
      setExercises((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setDeleteError(t.exercises.deleteError);
    } finally {
      setDeleteBusy(false);
    }
  }

  async function saveEditDirectAssignment(e: FormEvent) {
    e.preventDefault();
    if (!editDirectTarget || !editDirectTitle.trim()) return;
    setEditDirectBusy(true);
    setDirectError(null);
    try {
      const openAtIso = editDirectOpen
        ? editDirectOpen.includes("T")
          ? new Date(editDirectOpen).toISOString()
          : new Date(`${editDirectOpen}T00:00:00`).toISOString()
        : null;
      const dueAtIso = editDirectDue
        ? editDirectDue.includes("T")
          ? new Date(editDirectDue).toISOString()
          : new Date(`${editDirectDue}T23:59:59`).toISOString()
        : null;
      const parsedLimit = editDirectTimeLimit.trim()
        ? Math.max(1, Math.min(300, Math.round(Number(editDirectTimeLimit))))
        : null;
      const res = await fetch(`/api/assignments/${editDirectTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editDirectTitle.trim(),
          instructions: editDirectInstructions,
          openAt: openAtIso,
          dueAt: dueAtIso,
          timeLimitMin: parsedLimit,
          maxAttempts: Math.max(1, Math.min(20, Number(editDirectMaxAttempts) || 1)),
          allowLate: editDirectAllowLate,
          showAnswerKey: editDirectShowKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.assignment) {
        setDirectAssignments((prev) =>
          prev.map((a) =>
            a.id === editDirectTarget.id
              ? {
                  ...a,
                  title: data.assignment.title,
                  instructions: data.assignment.instructions,
                  openAt: data.assignment.openAt,
                  dueAt: data.assignment.dueAt,
                  timeLimitMin: data.assignment.timeLimitMin,
                  maxAttempts: data.assignment.maxAttempts,
                  allowLate: data.assignment.allowLate,
                  showAnswerKey: data.assignment.showAnswerKey,
                }
              : a,
          ),
        );
        setEditDirectTarget(null);
        router.refresh();
      } else {
        setDirectError(data.error ?? t.classrooms.updateAssignmentError);
      }
    } catch {
      setDirectError(t.classrooms.updateAssignmentError);
    } finally {
      setEditDirectBusy(false);
    }
  }

  async function confirmUnassignDirect() {
    if (!unassignDirectTarget) return;
    setUnassignDirectBusy(true);
    setDirectError(null);
    try {
      const res = await fetch(`/api/assignments/${unassignDirectTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setDirectAssignments((prev) => prev.filter((a) => a.id !== unassignDirectTarget.id));
        setUnassignDirectTarget(null);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setDirectError(data.error ?? t.classrooms.unassignError);
        setUnassignDirectTarget(null);
      }
    } catch {
      setDirectError(t.classrooms.unassignError);
      setUnassignDirectTarget(null);
    } finally {
      setUnassignDirectBusy(false);
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exercises.filter((ex) => {
      if (kindFilter !== "ALL" && ex.kind !== kindFilter) return false;
      if (skillFilter !== "ALL" && ex.skill !== skillFilter) return false;
      if (
        q &&
        !ex.title.toLowerCase().includes(q) &&
        !ex.description.toLowerCase().includes(q) &&
        !ex.level.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [exercises, kindFilter, skillFilter, search]);

  async function duplicateExercise(ex: ExerciseSummary) {
    setDuplicatingId(ex.id);
    setPageError(null);
    try {
      const res = await fetch(`/api/exercises/${ex.id}/duplicate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.exercise) {
        const copy: ExerciseSummary = {
          ...ex,
          id: data.exercise.id,
          title: data.exercise.title,
          status: data.exercise.status ?? "DRAFT",
          assignedCount: 0,
          updatedAt: new Date().toISOString(),
        };
        setExercises((prev) => [copy, ...prev]);
        router.refresh();
      } else {
        setPageError(data.error ?? t.exercises.duplicateError);
      }
    } catch {
      setPageError(t.exercises.duplicateError);
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    if (!assignTarget) return;
    if (targetScope === "CLASSROOM" && !classroomId) return;
    if (targetScope === "DIRECT_STUDENT" && !targetStudentId) return;
    setAssignBusy(true);
    setAssignError(null);
    try {
      const parsedLimit = timeLimitMin.trim()
        ? Math.max(1, Math.min(300, Math.round(Number(timeLimitMin))))
        : null;
      const res = await fetch(`/api/exercises/${assignTarget.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetScope,
          classroomId: targetScope === "CLASSROOM" ? classroomId : null,
          targetStudentId: targetScope === "DIRECT_STUDENT" ? targetStudentId : null,
          title: assignTitle.trim() || assignTarget.title,
          instructions: assignInstructions.trim(),
          openAt: openAt ? new Date(openAt).toISOString() : null,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
          timeLimitMin: parsedLimit,
          maxAttempts: Math.max(1, Math.min(20, Number(maxAttempts) || 1)),
          allowLate,
          showAnswerKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAssignError(data.error ?? "Unable to assign exercise");
        return;
      }
      setExercises((prev) =>
        prev.map((row) =>
          row.id === assignTarget.id ? { ...row, assignedCount: row.assignedCount + 1 } : row,
        ),
      );
      setAssignTarget(null);
      setToast(t.exercises.assignSuccess);
      setTimeout(() => setToast(null), 3000);
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.exercises.eyebrow}
        title={t.exercises.title}
        subtitle={t.exercises.subtitle}
        actions={
          <Link
            href="/exercises/new"
            className="vibe-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-sm sm:min-h-0"
          >
            <Plus className="h-4 w-4" />
            {t.exercises.newExercise}
          </Link>
        }
      />

      {toast && <Alert variation="success">{toast}</Alert>}
      {pageError && (
        <Alert variation="error" isDismissible onDismiss={() => setPageError(null)}>
          {pageError}
        </Alert>
      )}

      <Card variation="outlined" padding="0.875rem">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-vibe-dim">{t.exercises.kindLabel}</span>
              <div className="inline-flex flex-wrap gap-1 rounded-full border border-vibe-border bg-vibe-canvas p-1">
                {(
                  [
                    { key: "ALL", label: t.common.all },
                    { key: "ASSIGNMENT", label: t.exercises.kindAssignment },
                    { key: "EXAM", label: t.exercises.kindExam },
                  ] as const
                ).map((k) => (
                  <button
                    key={k.key}
                    type="button"
                    onClick={() => setKindFilter(k.key)}
                    className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition sm:min-h-0 ${
                      kindFilter === k.key
                        ? "vibe-brand-bg"
                        : "text-vibe-sub hover:text-vibe-ink"
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-3 h-3.5 w-3.5 text-vibe-dim sm:top-2.5" />
              <input
                type="text"
                placeholder={t.exercises.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-[34px]"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-vibe-border/70 pt-3">
            <span className="text-xs font-semibold text-vibe-dim">
              {t.exercises.skillFilterLabel}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SKILL_FILTERS.map((sk) => {
                const skillLabels: Record<string, string> = {
                  ALL: t.common.all,
                  GRAMMAR: t.exercises.skillGrammar,
                  VOCABULARY: t.exercises.skillVocabulary,
                  READING: t.ielts.skillReading,
                  LISTENING: t.ielts.skillListening,
                  WRITING: t.ielts.skillWriting,
                  SPEAKING: t.ielts.skillSpeaking,
                  MIXED: t.exercises.skillMixed,
                };
                return (
                  <button
                    key={sk}
                    type="button"
                    onClick={() => setSkillFilter(sk)}
                    className={`min-h-[36px] rounded-full px-3.5 py-1 text-xs font-semibold transition sm:min-h-0 ${
                      skillFilter === sk
                        ? "vibe-brand-bg"
                        : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                    }`}
                  >
                    {skillLabels[sk] ?? sk.charAt(0) + sk.slice(1).toLowerCase()}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={t.exercises.emptyTitle}
          description={t.exercises.emptyDesc}
          action={
            <Link href="/exercises/new" className="vibe-btn-primary px-4 py-2 text-sm">
              {t.exercises.createExercise}
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ex) => (
            <Card key={ex.id} variation="outlined" padding="1.25rem" className="flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SkillBadge skill={ex.skill} />
                    <Badge
                      size="small"
                      variation={ex.kind === "EXAM" ? "warning" : undefined}
                    >
                      {ex.kind === "EXAM" ? t.exercises.kindExam : t.exercises.kindAssignment}
                    </Badge>
                    {ex.status === "DRAFT" && <StatusBadge status="DRAFT" />}
                    {ex.audienceScope && ex.audienceScope !== "ALL" && (
                      <Badge size="small" variation={ex.audienceScope === "PRIVATE" ? "warning" : "info"}>
                        {formatAudienceBadgeLabel(
                          ex.audienceScope,
                          ex.audienceClassroomTitle,
                          ex.audienceStudentName,
                          t,
                        )}
                      </Badge>
                    )}
                  </div>
                  {ex.isWorksheet && (
                    <Badge size="small" variation="success">
                      <FileText className="mr-1 h-3 w-3" /> {t.exercises.worksheet}
                    </Badge>
                  )}
                </div>
                <h3 className="mt-3 text-base font-extrabold text-vibe-ink">{ex.title}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-vibe-sub">{ex.description}</p>
              </div>
              <div className="mt-4 space-y-2.5 border-t border-vibe-border pt-3 text-xs text-vibe-sub">
                <div className="flex items-center justify-between">
                  <span className="font-mono">
                    {ex.questionCount} {t.exercises.questionsUnit} · {ex.assignedCount} {t.exercises.assignedUnit}
                  </span>
                  <span className="text-[11px] text-vibe-dim">{formatDateShort(ex.updatedAt, locale)}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={duplicatingId === ex.id}
                      onClick={() => duplicateExercise(ex)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {duplicatingId === ex.id ? t.exercises.duplicating : t.exercises.duplicate}
                    </button>
                    {ex.status !== "DRAFT" && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignTarget(ex);
                          if (
                            ex.audienceScope === "CLASSROOM" &&
                            ex.audienceClassroomId &&
                            classrooms.some((c) => c.id === ex.audienceClassroomId)
                          ) {
                            setTargetScope("CLASSROOM");
                            setClassroomId(ex.audienceClassroomId);
                          } else if (ex.audienceScope === "GENERAL_STUDENTS") {
                            setTargetScope("GENERAL_STUDENTS");
                          } else if (
                            ex.audienceScope === "DIRECT_STUDENT" &&
                            ex.audienceStudentId &&
                            generalStudents.some((s) => s.id === ex.audienceStudentId)
                          ) {
                            setTargetScope("DIRECT_STUDENT");
                            setTargetStudentId(ex.audienceStudentId);
                          } else {
                            setTargetScope(classrooms.length > 0 ? "CLASSROOM" : "GENERAL_STUDENTS");
                            setClassroomId(classrooms[0]?.id ?? "");
                            setTargetStudentId(generalStudents[0]?.id ?? "");
                          }
                          setAssignTitle(ex.title);
                          setAssignInstructions("");
                          setOpenAt("");
                          setDueAt("");
                          setTimeLimitMin("");
                          setMaxAttempts("1");
                          setAllowLate(true);
                          setShowAnswerKey(true);
                          setAssignError(null);
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--vibe-primary,#1D4E89)]/30 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] px-2.5 text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:opacity-85 dark:text-[#93C5FD]"
                      >
                        <Send className="h-3.5 w-3.5" /> {t.exercises.assign}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/exercises/${ex.id}/edit`}
                      className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition ${
                        ex.status === "DRAFT"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-700 hover:opacity-85 dark:text-amber-300"
                          : "border-vibe-border bg-vibe-canvas text-[var(--vibe-primary,#1D4E89)] hover:bg-vibe-muted dark:text-[#60A5FA]"
                      }`}
                    >
                      <Pencil className="h-3.5 w-3.5" /> {t.common.edit}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(ex);
                      }}
                      aria-label={`${t.common.delete} ${ex.title}`}
                      title={t.common.delete}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50/70 text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {directAssignments.length > 0 && (
        <Card variation="outlined" padding="1.25rem">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-extrabold text-vibe-ink">
                <Users className="h-4 w-4 text-[var(--vibe-secondary,#0E7490)]" />
                {t.exercises.activeDirectTitle}
                <Badge size="small">{directAssignments.length}</Badge>
              </div>
              <p className="mt-0.5 text-xs text-vibe-sub">{t.exercises.activeDirectSub}</p>
            </div>
          </div>
          {directError && (
            <div className="mb-3">
              <Alert variation="error" isDismissible onDismiss={() => setDirectError(null)}>
                {directError}
              </Alert>
            </div>
          )}
          <div className="divide-y divide-vibe-border">
            {directAssignments.map((a) => (
              <div
                key={a.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-vibe-ink">{a.title}</span>
                    <SkillBadge skill={a.skill} />
                    <Badge size="small" variation="info">
                      {a.targetScope === "DIRECT_STUDENT" && a.targetStudentName
                        ? a.targetStudentName
                        : t.exercises.scopeGeneralStudents}
                    </Badge>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-vibe-sub">
                    <span>
                      {t.classrooms.duePrefix} {formatDateShort(a.dueAt, locale)}
                    </span>
                    <span className="font-mono">
                      {a.submittedCount} {t.classrooms.submittedUnit}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {a.submittedCount > 0 && (
                    <Link
                      href="/grading"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--vibe-primary,#1D4E89)]/30 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] px-2.5 text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] transition hover:opacity-85 dark:text-[#93C5FD]"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" /> {t.exercises.viewGradingLink}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditDirectTarget(a);
                      setEditDirectTitle(a.title);
                      setEditDirectInstructions(a.instructions ?? "");
                      setEditDirectOpen(a.openAt ? a.openAt.slice(0, 10) : "");
                      setEditDirectDue(a.dueAt ? a.dueAt.slice(0, 10) : "");
                      setEditDirectTimeLimit(a.timeLimitMin ? String(a.timeLimitMin) : "");
                      setEditDirectMaxAttempts(String(a.maxAttempts ?? 1));
                      setEditDirectAllowLate(a.allowLate ?? true);
                      setEditDirectShowKey(a.showAnswerKey ?? true);
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 text-xs font-semibold text-vibe-sub transition hover:text-[var(--vibe-primary,#1D4E89)]"
                  >
                    <Pencil className="h-3.5 w-3.5" /> {t.common.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() => setUnassignDirectTarget(a)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {t.classrooms.unassignBtn}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <ModalDialog
        open={Boolean(editDirectTarget)}
        onClose={() => !editDirectBusy && setEditDirectTarget(null)}
        title={t.classrooms.editAssignmentTitle}
      >
        <form onSubmit={saveEditDirectAssignment}>
          <Flex direction="column" gap="1rem">
            <TextField
              label={t.classrooms.customTitleOptional}
              required
              value={editDirectTitle}
              onChange={(e) => setEditDirectTitle(e.target.value)}
            />
            <TextAreaField
              label={t.exercises.instructionsOptionalLabel}
              rows={2}
              value={editDirectInstructions}
              onChange={(e) => setEditDirectInstructions(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t.classrooms.openDateOptional}
                type="date"
                value={editDirectOpen}
                onChange={(e) => setEditDirectOpen(e.target.value)}
              />
              <TextField
                label={t.classrooms.dueDateOptional}
                type="date"
                value={editDirectDue}
                onChange={(e) => setEditDirectDue(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t.exercises.timeLimitMinLabel}
                type="number"
                min={1}
                max={300}
                value={editDirectTimeLimit}
                onChange={(e) => setEditDirectTimeLimit(e.target.value)}
              />
              <TextField
                label={t.classrooms.maxAttemptsLabel}
                type="number"
                min={1}
                max={20}
                value={editDirectMaxAttempts}
                onChange={(e) => setEditDirectMaxAttempts(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <SwitchField
                label={t.exercises.allowLateLabel}
                isChecked={editDirectAllowLate}
                onChange={(e) => setEditDirectAllowLate(e.target.checked)}
              />
              <SwitchField
                label={t.ielts.assignShowAnswerKeyLabel}
                isChecked={editDirectShowKey}
                onChange={(e) => setEditDirectShowKey(e.target.checked)}
              />
            </div>
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button isDisabled={editDirectBusy} onClick={() => setEditDirectTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editDirectBusy}>
                {t.common.save}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(unassignDirectTarget)}
        onClose={() => !unassignDirectBusy && setUnassignDirectTarget(null)}
        title={t.classrooms.unassignConfirmTitle}
        subtitle={unassignDirectTarget?.title ?? ""}
      >
        <p className="text-sm text-vibe-sub">{t.classrooms.unassignConfirmBody}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button isDisabled={unassignDirectBusy} onClick={() => setUnassignDirectTarget(null)}>
            {t.common.cancel}
          </Button>
          <Button variation="destructive" isLoading={unassignDirectBusy} onClick={confirmUnassignDirect}>
            <Trash2 className="mr-1.5 h-4 w-4" /> {t.classrooms.unassignBtn}
          </Button>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={t.exercises.assignModalTitle}
        subtitle={assignTarget?.title ?? ""}
      >
        <form onSubmit={handleAssign}>
          <Flex direction="column" gap="1rem">
            {assignError && <Alert variation="error">{assignError}</Alert>}
            <SelectField
              label={t.exercises.assignScopeLabel}
              value={targetScope}
              onChange={(e) =>
                setTargetScope(
                  e.target.value as "CLASSROOM" | "GENERAL_STUDENTS" | "DIRECT_STUDENT",
                )
              }
            >
              {classrooms.length > 0 && (
                <option value="CLASSROOM">{t.exercises.scopeClassroom}</option>
              )}
              <option value="GENERAL_STUDENTS">{t.exercises.scopeGeneralStudents}</option>
              <option value="DIRECT_STUDENT">{t.exercises.scopeDirectStudent}</option>
            </SelectField>
            {targetScope === "CLASSROOM" && classrooms.length > 0 && (
              <SelectField
                label={t.vocab.classroom}
                value={classroomId}
                onChange={(e) => setClassroomId(e.target.value)}
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </SelectField>
            )}
            {targetScope === "DIRECT_STUDENT" && (
              <SelectField
                label={t.exercises.selectStudentLabel}
                value={targetStudentId}
                onChange={(e) => setTargetStudentId(e.target.value)}
              >
                {generalStudents.length === 0 ? (
                  <option value="">{t.exercises.noGeneralStudentsOption}</option>
                ) : (
                  generalStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.email})
                    </option>
                  ))
                )}
              </SelectField>
            )}
            <TextField
              label={t.materials.titleLabel}
              value={assignTitle}
              onChange={(e) => setAssignTitle(e.target.value)}
            />
            <TextAreaField
              label={t.exercises.instructionsOptionalLabel}
              rows={2}
              value={assignInstructions}
              onChange={(e) => setAssignInstructions(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t.classrooms.openDateOptional}
                type="datetime-local"
                value={openAt}
                onChange={(e) => setOpenAt(e.target.value)}
              />
              <TextField
                label={t.classrooms.dueDateOptional}
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t.exercises.timeLimitMinLabel}
                type="number"
                min={1}
                max={300}
                value={timeLimitMin}
                onChange={(e) => setTimeLimitMin(e.target.value)}
              />
              <TextField
                label={t.classrooms.maxAttemptsLabel}
                type="number"
                min={1}
                max={20}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <SwitchField
                label={t.exercises.allowLateLabel}
                isChecked={allowLate}
                onChange={(e) => setAllowLate(e.target.checked)}
              />
              <SwitchField
                label={t.ielts.assignShowAnswerKeyLabel}
                isChecked={showAnswerKey}
                onChange={(e) => setShowAnswerKey(e.target.checked)}
              />
            </div>
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button onClick={() => setAssignTarget(null)}>{t.common.cancel}</Button>
              <Button
                type="submit"
                variation="primary"
                isLoading={assignBusy}
                isDisabled={
                  (targetScope === "CLASSROOM" && !classroomId) ||
                  (targetScope === "DIRECT_STUDENT" && !targetStudentId)
                }
              >
                {t.exercises.assignNowBtn}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteBusy) setDeleteTarget(null);
        }}
        title={t.exercises.deleteConfirmTitle}
        subtitle={deleteTarget?.title ?? ""}
      >
        <div className="space-y-4">
          {deleteError && <Alert variation="error">{deleteError}</Alert>}
          <p className="text-sm text-vibe-sub">{t.exercises.deleteConfirmBody}</p>
          <div className="flex justify-end gap-2.5">
            <Button isDisabled={deleteBusy} onClick={() => setDeleteTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button variation="destructive" isLoading={deleteBusy} onClick={handleConfirmDelete}>
              {t.common.delete}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
