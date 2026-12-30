"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Card } from "@aws-amplify/ui-react";
import { ArrowRight, BookOpen, Clock, Search } from "lucide-react";
import { EmptyState, PageHeader, SkillBadge, StatusBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateShort } from "@/lib/utils";

export interface StudentAssignmentItem {
  assignmentId: string;
  exerciseId: string;
  title: string;
  classroomTitle: string;
  skill: string;
  kind: "ASSIGNMENT" | "EXAM";
  dueAt: string | null;
  maxAttempts?: number;
  attemptsUsed?: number;
  submissionId: string | null;
  status: string | null;
  overallScore: number | null;
  maxScore: number | null;
}

function isCompletedStatus(status: string | null): boolean {
  return Boolean(status && ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(status));
}

export function StudentExercisesClient({
  items,
}: {
  items: StudentAssignmentItem[];
}) {
  const { t, locale } = useLocale();
  const todoCount = useMemo(
    () => items.filter((it) => !isCompletedStatus(it.status)).length,
    [items],
  );
  const completedCount = items.length - todoCount;

  const [statusFilter, setStatusFilter] = useState<"TODO" | "COMPLETED" | "ALL">(() =>
    todoCount > 0 ? "TODO" : "ALL",
  );
  const [kindFilter, setKindFilter] = useState<"ALL" | "ASSIGNMENT" | "EXAM">("ALL");
  const [search, setSearch] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const done = isCompletedStatus(it.status);
      if (statusFilter === "TODO" && done) return false;
      if (statusFilter === "COMPLETED" && !done) return false;
      if (kindFilter !== "ALL" && it.kind !== kindFilter) return false;
      if (
        q &&
        !it.title.toLowerCase().includes(q) &&
        !it.classroomTitle.toLowerCase().includes(q) &&
        !it.skill.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, statusFilter, kindFilter, search]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.exercises.eyebrow}
        title={t.exercises.studentTitle}
        subtitle={t.exercises.studentSubtitle}
      />

      <Card variation="outlined" padding="0.875rem">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-vibe-border bg-vibe-canvas p-1">
              {(
                [
                  { key: "TODO", label: `${t.status.TODO} (${todoCount})` },
                  { key: "COMPLETED", label: `${t.exercises.filterCompleted} (${completedCount})` },
                  { key: "ALL", label: `${t.common.all} (${items.length})` },
                ] as const
              ).map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStatusFilter(s.key)}
                  className={`min-h-[36px] rounded-full px-3 py-1 text-xs font-bold transition sm:min-h-0 ${
                    statusFilter === s.key
                      ? "vibe-brand-bg"
                      : "text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="flex gap-1">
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
                  className={`min-h-[36px] rounded-full px-3 py-1 text-xs font-semibold transition sm:min-h-0 ${
                    kindFilter === k.key
                      ? "border border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary-soft,rgba(29,78,137,0.1))] text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]"
                      : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-2.5 top-3 h-3.5 w-3.5 text-vibe-dim sm:top-2" />
            <input
              type="text"
              placeholder={t.exercises.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-vibe-border bg-vibe-canvas py-1.5 pl-8 pr-3 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0 sm:w-52"
            />
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={t.exercises.studentEmptyTitle}
          description={t.exercises.studentEmptyDesc}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((it) => {
            const isSubmitted =
              it.submissionId &&
              it.status &&
              ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(it.status);
            const href = isSubmitted
              ? `/submissions/${it.submissionId}`
              : `/exercises/${it.exerciseId}/submit?assignmentId=${it.assignmentId}`;
            const actionLabel = isSubmitted
              ? t.exercises.viewFeedback
              : it.status === "IN_PROGRESS" || it.status === "REVISION_REQUESTED"
                ? t.exercises.continueWork
                : t.exercises.openAction;

            return (
              <Card
                key={it.assignmentId}
                variation="outlined"
                padding="1.25rem"
                className="flex flex-col justify-between transition hover:border-[var(--vibe-primary,#1D4E89)] hover:shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SkillBadge skill={it.skill} />
                      <Badge size="small" variation={it.kind === "EXAM" ? "warning" : undefined}>
                        {it.kind === "EXAM" ? t.exercises.kindExam : t.exercises.kindAssignment}
                      </Badge>
                    </div>
                    {it.status ? (
                      <StatusBadge status={it.status} />
                    ) : (
                      <Badge size="small">{t.status.TODO}</Badge>
                    )}
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-vibe-ink">{it.title}</h3>
                  <p className="mt-1 text-xs text-vibe-sub">{it.classroomTitle}</p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
                  {(() => {
                    const dueMs = it.dueAt ? Date.parse(it.dueAt) : null;
                    const isOverdue = Boolean(!isSubmitted && dueMs && nowMs && dueMs < nowMs);
                    const isDueSoon = Boolean(
                      !isSubmitted &&
                        dueMs &&
                        nowMs &&
                        dueMs >= nowMs &&
                        dueMs - nowMs <= 48 * 3600 * 1000,
                    );
                    return (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          isOverdue
                            ? "text-rose-600 dark:text-rose-400"
                            : isDueSoon
                              ? "text-amber-600 dark:text-amber-400"
                              : "text-vibe-dim"
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {formatDateShort(it.dueAt, locale)}
                        {isOverdue ? ` · ${t.exercises.overdueBadge}` : ""}
                      </span>
                    );
                  })()}
                  <div className="flex flex-wrap items-center gap-2">
                    {it.overallScore != null && (
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {it.overallScore}/{it.maxScore ?? "—"}
                      </span>
                    )}
                    {it.status === "GRADED" && (it.maxAttempts ?? 1) > (it.attemptsUsed ?? 1) && (
                      <Link
                        href={`/exercises/${it.exerciseId}/submit?assignmentId=${it.assignmentId}`}
                        className="rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1.5 text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:bg-vibe-muted dark:text-[#60A5FA]"
                      >
                        {t.exercises.newAttemptAction ?? "New Attempt"}
                      </Link>
                    )}
                    <Link
                      href={href}
                      className="vibe-btn-primary inline-flex items-center gap-1 whitespace-nowrap px-3 py-1.5 text-xs"
                    >
                      {actionLabel} <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
