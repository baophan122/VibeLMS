"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, SelectField, TextField } from "@aws-amplify/ui-react";
import { BookOpen, Copy, FileText, Plus, Search, Send } from "lucide-react";
import { EmptyState, ModalDialog, PageHeader, SkillBadge, StatusBadge } from "@/components/ui";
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
  isWorksheet: boolean;
  questionCount: number;
  assignedCount: number;
  updatedAt: string;
}

const SKILL_FILTERS = ["ALL", "GRAMMAR", "VOCABULARY", "READING", "LISTENING", "WRITING", "SPEAKING", "MIXED"];

export function ExercisesClient({
  initialExercises,
  classrooms,
  generalStudents = [],
}: {
  initialExercises: ExerciseSummary[];
  classrooms: Array<{ id: string; title: string }>;
  generalStudents?: Array<{ id: string; name: string; email: string }>;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [exercises, setExercises] = useState(initialExercises);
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
  const [dueAt, setDueAt] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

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
    try {
      const res = await fetch(`/api/exercises/${ex.id}/duplicate`, { method: "POST" });
      if (res.ok) {
        const data = await res.json();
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
      }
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
      const res = await fetch(`/api/exercises/${assignTarget.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetScope,
          classroomId: targetScope === "CLASSROOM" ? classroomId : null,
          targetStudentId: targetScope === "DIRECT_STUDENT" ? targetStudentId : null,
          title: assignTitle.trim() || assignTarget.title,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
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
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={duplicatingId === ex.id}
                      onClick={() => duplicateExercise(ex)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-[11px] font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-0 sm:px-2 sm:py-1"
                    >
                      <Copy className="h-3 w-3" />
                      {duplicatingId === ex.id ? t.exercises.duplicating : t.exercises.duplicate}
                    </button>
                    {ex.status === "DRAFT" ? (
                      <Link
                        href={`/exercises/${ex.id}/edit`}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 hover:opacity-85 dark:text-amber-300 sm:min-h-0 sm:px-2 sm:py-1"
                      >
                        {t.common.edit}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignTarget(ex);
                          setTargetScope(classrooms.length > 0 ? "CLASSROOM" : "GENERAL_STUDENTS");
                          setAssignTitle(ex.title);
                          setDueAt("");
                          setAssignError(null);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded border border-[var(--vibe-primary,#1D4E89)]/30 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--vibe-primary,#1D4E89)] hover:opacity-85 dark:text-[#93C5FD] sm:min-h-0 sm:px-2 sm:py-1"
                      >
                        <Send className="h-3 w-3" /> {t.exercises.assign}
                      </button>
                    )}
                  </div>
                  <Link
                    href={`/exercises/${ex.id}/edit`}
                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center px-1.5 font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#60A5FA] sm:min-h-0 sm:min-w-0 sm:px-0"
                  >
                    {t.common.edit}
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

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
            <TextField
              label={locale === "vi" ? "Hạn nộp (không bắt buộc)" : "Due date (optional)"}
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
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
    </div>
  );
}
