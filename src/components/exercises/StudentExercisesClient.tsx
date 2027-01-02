"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Card } from "@aws-amplify/ui-react";
import { ArrowRight, BookOpen, Clock, Search } from "lucide-react";
import { EmptyState, PageHeader, SkillBadge, StatusBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { formatDateShort } from "@/lib/utils";

export interface StudentAssignmentItem {
  assignmentId: string;
  exerciseId: string;
  title: string;
  classroomTitle: string;
  skill: string;
  kind: "ASSIGNMENT" | "EXAM";
  isGraded?: boolean;
  openAt?: string | null;
  dueAt: string | null;
  allowLate?: boolean;
  timeLimitMin?: number | null;
  maxAttempts?: number;
  attemptsUsed?: number;
  submissionId: string | null;
  status: string | null;
  overallScore: number | null;
  maxScore: number | null;
  submissions?: Array<{
    id: string;
    attemptNumber: number;
    status: string;
    overallScore: number | null;
    maxScore: number | null;
  }>;
}

const SKILL_FILTERS = [
  "ALL",
  "GRAMMAR",
  "VOCABULARY",
  "READING",
  "LISTENING",
  "WRITING",
  "SPEAKING",
  "MIXED",
];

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
  const [skillFilter, setSkillFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  const availableSkills = useMemo(() => {
    const present = new Set(items.map((it) => it.skill));
    return SKILL_FILTERS.filter((sk) => sk === "ALL" || present.has(sk));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      const done = isCompletedStatus(it.status);
      if (statusFilter === "TODO" && done) return false;
      if (statusFilter === "COMPLETED" && !done) return false;
      if (kindFilter !== "ALL" && it.kind !== kindFilter) return false;
      if (skillFilter !== "ALL" && it.skill !== skillFilter) return false;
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
  }, [items, statusFilter, kindFilter, skillFilter, search]);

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
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.exercises.eyebrow}
        title={t.exercises.studentTitle}
        subtitle={t.exercises.studentSubtitle}
      />

      <Card variation="outlined" padding="0.875rem">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="vibe-segmented"
                role="group"
                aria-label={t.ielts.statusFilterLabel}
              >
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
                    aria-pressed={statusFilter === s.key}
                    onClick={() => setStatusFilter(s.key)}
                    className={`vibe-segmented-btn ${
                      statusFilter === s.key ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div
                className="vibe-segmented"
                role="group"
                aria-label={t.exercises.kindLabel}
              >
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
                    aria-pressed={kindFilter === k.key}
                    onClick={() => setKindFilter(k.key)}
                    className={`vibe-segmented-btn ${
                      kindFilter === k.key ? "vibe-segmented-btn-active" : ""
                    }`}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative min-w-0 w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
              <input
                type="text"
                enterKeyHint="search"
                aria-label={t.exercises.searchPlaceholder}
                placeholder={t.exercises.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="vibe-input vibe-input-sm pl-9"
              />
            </div>
          </div>
          {availableSkills.length > 2 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-vibe-border/70 pt-3">
              <span className="text-xs font-semibold text-vibe-dim">
                {t.exercises.skillFilterLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {availableSkills.map((sk) => (
                  <button
                    key={sk}
                    type="button"
                    aria-pressed={skillFilter === sk}
                    onClick={() => setSkillFilter(sk)}
                    className={`vibe-pill ${skillFilter === sk ? "vibe-pill-active" : ""}`}
                  >
                    {skillLabels[sk] ?? sk}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title={t.exercises.studentEmptyTitle}
          description={t.exercises.studentEmptyDesc}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title={t.common.noMatchingResults}
          action={
            <button
              type="button"
              onClick={() => {
                setStatusFilter("ALL");
                setKindFilter("ALL");
                setSkillFilter("ALL");
                setSearch("");
              }}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              {t.common.clearFilters}
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((it) => {
            const isSubmitted =
              it.submissionId &&
              it.status &&
              ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(it.status);
            const openMs = it.openAt ? Date.parse(it.openAt) : null;
            const dueMs = it.dueAt ? Date.parse(it.dueAt) : null;
            const notOpenYet = Boolean(!isSubmitted && openMs && nowMs && nowMs < openMs);
            const pastDueNoLate = Boolean(dueMs && nowMs && dueMs < nowMs && it.allowLate === false);
            const isClosed = Boolean(
              !isSubmitted &&
                it.status !== "REVISION_REQUESTED" &&
                pastDueNoLate,
            );
            const href = isSubmitted
              ? `/submissions/${it.submissionId}`
              : `/exercises/${it.exerciseId}/submit?assignmentId=${it.assignmentId}`;
            const actionLabel = isSubmitted
              ? t.exercises.viewFeedback
              : it.status === "IN_PROGRESS" || it.status === "REVISION_REQUESTED"
                ? t.exercises.continueWork
                : t.exercises.openAction;
            const previousGraded = (it.submissions ?? []).filter(
              (s) => s.id !== it.submissionId && ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(s.status),
            );

            return (
              <Card
                key={it.assignmentId}
                variation="outlined"
                padding="1.25rem"
                className="flex flex-col justify-between transition hover:border-vibe-primary hover:shadow-sm"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SkillBadge skill={it.skill} />
                      <Badge size="small" variation={it.kind === "EXAM" ? "warning" : undefined}>
                        {it.kind === "EXAM" ? t.exercises.kindExam : t.exercises.kindAssignment}
                      </Badge>
                      {it.isGraded === false && (
                        <Badge size="small" variation="info">
                          {t.exercises.ungradedBadge}
                        </Badge>
                      )}
                      {it.timeLimitMin && (
                        <Badge size="small" variation="info">
                          {it.timeLimitMin}{" "}
                          {pickCountUnit(
                            it.timeLimitMin,
                            t.ielts.minUnitSingular,
                            t.ielts.minsUnit,
                            locale,
                          )}
                        </Badge>
                      )}
                    </div>
                    {notOpenYet ? (
                      <Badge size="small" variation="warning">
                        {t.exercises.notOpenBadge}
                      </Badge>
                    ) : isClosed ? (
                      <Badge size="small" variation="error">
                        {t.exercises.closedBadge}
                      </Badge>
                    ) : it.status ? (
                      <StatusBadge status={it.status} />
                    ) : (
                      <Badge size="small">{t.status.TODO}</Badge>
                    )}
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-vibe-ink">{it.title}</h3>
                  <p className="mt-1 text-xs text-vibe-sub">{it.classroomTitle}</p>
                  {previousGraded.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-vibe-sub">
                      <span className="font-semibold">{t.exercises.previousAttemptsLabel}:</span>
                      {previousGraded.map((prev) => (
                        <Link
                          key={prev.id}
                          href={`/submissions/${prev.id}`}
                          className="vibe-link inline-flex min-h-[40px] items-center rounded border border-vibe-border bg-vibe-canvas px-1.5 py-0.5 font-mono font-tabular sm:min-h-0"
                        >
                          #{prev.attemptNumber}
                          {prev.overallScore != null ? ` (${prev.overallScore}/${prev.maxScore ?? "—"})` : ""}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
                  {(() => {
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
                        {notOpenYet && it.openAt
                          ? `${t.exercises.opensAtPrefix}: ${formatDateShort(it.openAt, locale)}`
                          : formatDateShort(it.dueAt, locale)}
                        {isOverdue && !isClosed ? ` · ${t.exercises.overdueBadge}` : ""}
                      </span>
                    );
                  })()}
                  <div className="flex flex-wrap items-center gap-2">
                    {it.overallScore != null && (
                      <span className="font-mono font-tabular text-xs font-bold text-emerald-700 dark:text-emerald-400">
                        {it.overallScore}/{it.maxScore ?? "—"}
                      </span>
                    )}
                    {it.status === "GRADED" &&
                      (it.maxAttempts ?? 1) > (it.attemptsUsed ?? 1) &&
                      !pastDueNoLate &&
                      !notOpenYet && (
                        <Link
                          href={`/exercises/${it.exerciseId}/submit?assignmentId=${it.assignmentId}`}
                          prefetch={false}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          {t.exercises.newAttemptAction}
                        </Link>
                      )}
                    {!notOpenYet && !isClosed && (
                      <Link
                        href={href}
                        prefetch={false}
                        className="vibe-btn-primary vibe-btn-sm"
                      >
                        {actionLabel} <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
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
