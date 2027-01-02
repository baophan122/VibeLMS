"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Card, Heading, Text } from "@aws-amplify/ui-react";
import {
  Award,
  Headphones,
  BookOpen,
  Clock,
  PenTool,
  Mic,
  ArrowRight,
  Search,
  Play,
  MoreHorizontal,
  Copy,
  Download,
  Trash2,
  Pencil,
  Trophy,
  Plus,
  Loader2,
} from "lucide-react";
import {
  ConfirmDialog,
  EmptyState,
  StatusBadge,
  isTopOverlayLayer,
  popOverlayLayer,
  pushOverlayLayer,
} from "@/components/ui";
import { formatAudienceBadgeLabel } from "@/components/ui/AudienceSelector";
import { IeltsAssignButton } from "@/components/ielts/IeltsAssignButton";
import { IeltsHubImportButton } from "@/components/ielts/IeltsHubImportButton";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { formatDateShort } from "@/lib/utils";

const SKILL_ICON = {
  LISTENING: Headphones,
  READING: BookOpen,
  WRITING: PenTool,
  SPEAKING: Mic,
} as const;

export interface IeltsLibraryTestItem {
  id: string;
  title: string;
  description: string;
  module: string;
  status: string;
  audienceScope: string;
  audienceClassroomId: string | null;
  audienceClassroomTitle: string | null;
  audienceStudentName: string | null;
  assignedClassroomNames?: string[];
  attemptCount: number;
  canEdit: boolean;
  canDuplicate: boolean;
  sections: Array<{
    skill: string;
    durationSec: number;
    questionCount: number;
  }>;
}

export interface InProgressAttemptItem {
  id: string;
  testId: string;
  testTitle: string;
  mode: string;
  status?: string;
  currentSkill: string;
  startedAt: string;
}

type FormatFilter = "ALL" | "FULL" | "LISTENING" | "READING" | "WRITING" | "SPEAKING";

export function IeltsLibraryClient({
  tests,
  inProgressAttempts,
  bestBandByTestId,
  latestBandByTestId = {},
  remainingAttemptsByTestId = {},
  ieltsClassrooms,
  isStaff,
}: {
  tests: IeltsLibraryTestItem[];
  inProgressAttempts: InProgressAttemptItem[];
  bestBandByTestId: Record<string, number>;
  latestBandByTestId?: Record<string, number>;
  remainingAttemptsByTestId?: Record<string, number>;
  ieltsClassrooms: Array<{ id: string; title: string }>;
  isStaff: boolean;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [query, setQuery] = useState("");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("ALL");
  const [moduleFilter, setModuleFilter] = useState<"ALL" | "ACADEMIC" | "GENERAL_TRAINING">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PUBLISHED" | "DRAFT">("ALL");

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);
  const menuOverlayLayerId = useId();

  useEffect(() => {
    if (!openMenuId) return;
    pushOverlayLayer(menuOverlayLayerId, { lockScroll: false });
    const firstItem = menuPanelRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    firstItem?.focus();
    const onDocClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTopOverlayLayer(menuOverlayLayerId)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        const trigger = menuTriggerRef.current;
        setOpenMenuId(null);
        trigger?.focus();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      popOverlayLayer(menuOverlayLayerId);
    };
  }, [openMenuId, menuOverlayLayerId]);

  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      menuPanelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(idx + 1 + items.length) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      const trigger = menuTriggerRef.current;
      setOpenMenuId(null);
      trigger?.focus();
    }
  }

  const skillLabel: Record<string, string> = {
    LISTENING: t.ielts.skillListening,
    READING: t.ielts.skillReading,
    WRITING: t.ielts.skillWriting,
    SPEAKING: t.ielts.skillSpeaking,
  };

  const inProgressByTestId = useMemo(() => {
    const map = new Map<string, InProgressAttemptItem[]>();
    for (const a of inProgressAttempts) {
      const list = map.get(a.testId) ?? [];
      list.push(a);
      map.set(a.testId, list);
    }
    return map;
  }, [inProgressAttempts]);

  const formatCounts = useMemo(() => {
    const counts: Record<FormatFilter, number> = {
      ALL: tests.length,
      FULL: 0,
      LISTENING: 0,
      READING: 0,
      WRITING: 0,
      SPEAKING: 0,
    };
    for (const test of tests) {
      if (test.sections.length >= 4) {
        counts.FULL += 1;
      }
      const presentSkills = new Set(test.sections.map((s) => s.skill));
      for (const sk of ["LISTENING", "READING", "WRITING", "SPEAKING"] as const) {
        if (presentSkills.has(sk)) counts[sk] += 1;
      }
    }
    return counts;
  }, [tests]);

  const filteredTests = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tests.filter((test) => {
      if (moduleFilter !== "ALL" && test.module !== moduleFilter) return false;
      if (isStaff && statusFilter !== "ALL" && test.status !== statusFilter) return false;
      if (formatFilter === "FULL" && test.sections.length < 4) return false;
      if (
        formatFilter !== "ALL" &&
        formatFilter !== "FULL" &&
        !test.sections.some((s) => s.skill === formatFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${test.title} ${test.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tests, query, formatFilter, moduleFilter, statusFilter, isStaff]);

  async function handleDuplicate(testId: string) {
    setOpenMenuId(null);
    setDuplicatingId(testId);
    setActionError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}/duplicate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error ?? t.ielts.duplicateTestError);
        return;
      }
      router.push(`/ielts/${data.test.id}/edit`);
      router.refresh();
    } catch {
      setActionError(t.ielts.duplicateTestError);
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(data.error ?? t.ielts.deleteTestError);
        return;
      }
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setActionError(t.ielts.deleteTestError);
    } finally {
      setDeleteBusy(false);
    }
  }

  const filterPills: Array<{ key: FormatFilter; label: string }> = [
    { key: "ALL", label: t.ielts.filterAll },
    { key: "FULL", label: t.ielts.filterFullTests },
    { key: "LISTENING", label: t.ielts.skillListening },
    { key: "READING", label: t.ielts.skillReading },
    { key: "WRITING", label: t.ielts.skillWriting },
    { key: "SPEAKING", label: t.ielts.skillSpeaking },
  ];

  return (
    <div className="space-y-6">
      {/* In-Progress Resume Banner */}
      {inProgressAttempts.length > 0 && (
        <div className="space-y-3 rounded-xl border border-vibe-primary/30 bg-[var(--vibe-primary-soft,rgba(29,78,137,0.06))] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-vibe-brand">
              {t.ielts.inProgressBannerTitle}
              {inProgressAttempts.length > 1
                ? ` (${inProgressAttempts.length} ${t.ielts.multipleInProgressShort})`
                : ""}
            </div>
          </div>
          <div className="divide-y divide-vibe-primary/15">
            {inProgressAttempts.slice(0, 4).map((attempt) => {
              const isRevReq = attempt.status === "REVISION_REQUESTED";
              return (
                <div
                  key={attempt.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="vibe-brand-bg flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                      <Play className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-extrabold text-vibe-ink">
                          {attempt.testTitle}
                        </span>
                        {isRevReq && <StatusBadge status={attempt.status!} />}
                      </div>
                      <div className="text-xs text-vibe-sub">
                        {attempt.mode === "EXAM"
                          ? t.ielts.examModeShort
                          : t.ielts.practiceModeShort}{" "}
                        · {skillLabel[attempt.currentSkill] ?? attempt.currentSkill} ·{" "}
                        {formatDateShort(attempt.startedAt, locale)}
                      </div>
                    </div>
                  </div>
                  <Link
                    href={`/ielts/run/${attempt.id}`}
                    className="vibe-btn-primary vibe-btn-sm shrink-0"
                  >
                    {isRevReq ? t.reports.reviseResubmit : t.ielts.continueAttemptBtn}{" "}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {actionError && (
        <Alert variation="error" isDismissible onDismiss={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      {tests.length === 0 ? (
        <EmptyState
          icon={<Award className="h-6 w-6" />}
          title={t.ielts.emptyTestsTitle}
          description={t.ielts.emptyTestsDesc}
          action={
            isStaff ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <IeltsHubImportButton />
                <Link href="/ielts/new" className="vibe-btn-primary">
                  <Plus className="h-4 w-4" /> {t.ielts.createMockTest}
                </Link>
              </div>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Filter & Search Bar */}
          <Card variation="outlined" padding="0.875rem">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-0 flex-1 sm:min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
                  <input
                    type="search"
                    enterKeyHint="search"
                    aria-label={t.ielts.searchTestsPh}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t.ielts.searchTestsPh}
                    className="vibe-input vibe-input-sm pl-9"
                  />
                </div>
                <select
                  value={moduleFilter}
                  onChange={(e) =>
                    setModuleFilter(e.target.value as "ALL" | "ACADEMIC" | "GENERAL_TRAINING")
                  }
                  aria-label={t.ielts.moduleLabel}
                  className="vibe-select vibe-select-sm w-auto font-semibold"
                >
                  <option value="ALL">{t.ielts.allModulesOption}</option>
                  <option value="ACADEMIC">{t.ielts.academicModule}</option>
                  <option value="GENERAL_TRAINING">{t.ielts.generalModule}</option>
                </select>
                {isStaff && (
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as "ALL" | "PUBLISHED" | "DRAFT")
                    }
                    aria-label={t.ielts.statusFilterLabel}
                    className="vibe-select vibe-select-sm w-auto font-semibold"
                  >
                    <option value="ALL">{t.ielts.allStatusesOption}</option>
                    <option value="PUBLISHED">{t.ielts.publishedBadge}</option>
                    <option value="DRAFT">{t.ielts.draftBadge}</option>
                  </select>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {filterPills.map((pill) => {
                  const active = formatFilter === pill.key;
                  const count = formatCounts[pill.key];
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFormatFilter(pill.key)}
                      className={`vibe-pill ${active ? "vibe-pill-active" : ""}`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`font-mono font-tabular text-[10px] ${
                          active ? "opacity-85" : "text-vibe-dim"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Card>

          {filteredTests.length === 0 ? (
            <EmptyState
              icon={<Search className="h-6 w-6" />}
              title={t.ielts.noMatchingTests}
              description={t.ielts.noMatchingTestsDesc}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setFormatFilter("ALL");
                    setModuleFilter("ALL");
                    setStatusFilter("ALL");
                  }}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  {t.ielts.clearFiltersBtn}
                </button>
              }
            />
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {filteredTests.map((test) => {
                const totalMins = Math.round(
                  test.sections.reduce((sum, s) => sum + s.durationSec, 0) / 60,
                );
                const bestBand = bestBandByTestId[test.id];
                const latestBand = latestBandByTestId[test.id];
                const remainingAttempts = remainingAttemptsByTestId[test.id];
                const inProgList = inProgressByTestId.get(test.id) ?? [];
                const inProg = inProgList.length === 1 ? inProgList[0] : null;
                const hasMultipleInProg = inProgList.length > 1;
                const isMenuOpen = openMenuId === test.id;

                const hasDistinctDescription =
                  Boolean(test.description?.trim()) &&
                  test.description.trim().toLowerCase() !== test.title.trim().toLowerCase();
                const latestBandToneClass =
                  typeof latestBand === "number"
                    ? latestBand >= 6
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : latestBand > 0
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                        : "bg-vibe-muted text-vibe-sub"
                    : "";

                return (
                  <Card
                    key={test.id}
                    variation="outlined"
                    padding="1.5rem"
                    className="flex flex-col justify-between transition hover:shadow-md"
                  >
                    <div>
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                            {test.module === "ACADEMIC"
                              ? t.ielts.academicModule
                              : t.ielts.generalModule}
                          </Badge>
                          {isStaff && test.status === "DRAFT" && (
                            <Badge size="small" variation="warning" className="shrink-0 whitespace-nowrap">
                              {t.ielts.draftBadge}
                            </Badge>
                          )}
                          {isStaff && test.audienceScope && test.audienceScope !== "ALL" && (
                            <Badge
                              size="small"
                              variation={test.audienceScope === "PRIVATE" ? "warning" : undefined}
                              className="shrink-0 whitespace-nowrap"
                            >
                              {formatAudienceBadgeLabel(
                                test.audienceScope,
                                test.audienceClassroomTitle,
                                test.audienceStudentName,
                                t,
                              )}
                            </Badge>
                          )}
                          {!isStaff && typeof remainingAttempts === "number" && (
                            <span
                              className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold font-tabular ${
                                remainingAttempts > 0
                                  ? "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                                  : "bg-vibe-muted text-vibe-sub"
                              }`}
                            >
                              {remainingAttempts > 0
                                ? t.ielts.attemptsLeftLabel.replace("{n}", String(remainingAttempts))
                                : t.ielts.noAttemptsLeftLabel}
                            </span>
                          )}
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium text-vibe-sub font-tabular">
                          <Clock className="h-3.5 w-3.5 text-vibe-dim" />
                          ~{totalMins}{" "}
                          {pickCountUnit(totalMins, t.ielts.minUnitSingular, t.ielts.minsUnit, locale)}
                          {test.sections.length > 1 && (
                            <>
                              {" "}· {test.sections.length} {t.ielts.skillsUnit}
                            </>
                          )}
                        </span>
                      </div>
                      <Heading level={4} className="font-extrabold">
                        {test.title}
                      </Heading>
                      {hasDistinctDescription && (
                        <Text
                          variation="secondary"
                          fontSize="0.85rem"
                          marginTop="0.4rem"
                          className="block"
                        >
                          {test.description}
                        </Text>
                      )}

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-2">
                          {test.sections.map((s) => {
                            const Icon = SKILL_ICON[s.skill as keyof typeof SKILL_ICON] ?? Award;
                            return (
                              <span
                                key={s.skill}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink font-tabular"
                              >
                                <Icon className="h-3.5 w-3.5 text-vibe-secondary" />
                                {skillLabel[s.skill] ??
                                  s.skill.charAt(0) + s.skill.slice(1).toLowerCase()}{" "}
                                <span className="text-vibe-sub">({s.questionCount})</span>
                              </span>
                            );
                          })}
                        </div>
                        {typeof latestBand === "number" && (
                          <span
                            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold font-tabular ${latestBandToneClass}`}
                          >
                            <Trophy className="h-3 w-3 shrink-0" />
                            <span>{t.ielts.latestBandLabel}</span>
                            <span className="font-mono">{latestBand.toFixed(1)}</span>
                            {typeof bestBand === "number" && bestBand > latestBand && (
                              <>
                                <span className="opacity-60">·</span>
                                <span>{t.ielts.bestBandLabel}</span>
                                <span className="font-mono">{bestBand.toFixed(1)}</span>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
                      <span className="text-xs font-medium text-vibe-dim font-tabular">
                        {test.attemptCount}{" "}
                        {pickCountUnit(
                          test.attemptCount,
                          t.ielts.attemptUnitSingular,
                          t.ielts.totalAttemptsUnit,
                          locale,
                        )}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {isStaff && test.status === "PUBLISHED" && ieltsClassrooms.length > 0 && (
                          <IeltsAssignButton
                            testId={test.id}
                            testTitle={test.title}
                            classrooms={ieltsClassrooms}
                            defaultClassroomId={test.audienceClassroomId}
                            assignedClassroomNames={test.assignedClassroomNames ?? []}
                            audienceScope={test.audienceScope}
                          />
                        )}
                        {test.canEdit && (
                          <Link
                            href={`/ielts/${test.id}/edit`}
                            className="vibe-btn-secondary vibe-btn-sm"
                          >
                            <Pencil className="h-3.5 w-3.5" /> {t.common.edit}
                          </Link>
                        )}
                        {(test.canEdit || test.canDuplicate) && (
                          <div
                            className="relative"
                            ref={isMenuOpen ? menuContainerRef : undefined}
                          >
                            <button
                              ref={isMenuOpen ? menuTriggerRef : undefined}
                              type="button"
                              aria-label={t.ielts.moreActionsLabel}
                              title={t.ielts.moreActionsLabel}
                              aria-haspopup="menu"
                              aria-expanded={isMenuOpen}
                              disabled={duplicatingId === test.id}
                              onClick={() => setOpenMenuId(isMenuOpen ? null : test.id)}
                              onKeyDown={(e) => {
                                if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !isMenuOpen) {
                                  e.preventDefault();
                                  setOpenMenuId(test.id);
                                }
                              }}
                              className="vibe-icon-btn vibe-icon-btn-sm"
                            >
                              {duplicatingId === test.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <MoreHorizontal className="h-3.5 w-3.5" />
                              )}
                            </button>
                            {isMenuOpen && (
                              <div
                                ref={menuPanelRef}
                                role="menu"
                                aria-label={t.ielts.moreActionsLabel}
                                onKeyDown={handleMenuKeyDown}
                                className="absolute right-0 z-30 mt-1.5 w-44 rounded-xl border border-vibe-border bg-vibe-surface p-1 shadow-lg"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => void handleDuplicate(test.id)}
                                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted sm:min-h-0"
                                >
                                  <Copy className="h-3.5 w-3.5 text-vibe-sub" />
                                  {t.ielts.duplicateTestBtn}
                                </button>
                                <a
                                  role="menuitem"
                                  href={`/api/ielts/tests/${test.id}/export`}
                                  onClick={() => setOpenMenuId(null)}
                                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-vibe-ink hover:bg-vibe-muted sm:min-h-0"
                                >
                                  <Download className="h-3.5 w-3.5 text-vibe-sub" />
                                  {t.ielts.exportTestBtn}
                                </a>
                                {test.canEdit && (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDeleteTarget({ id: test.id, title: test.title });
                                    }}
                                    className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 sm:min-h-0"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    {t.common.delete}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        {inProg ? (
                          <Link
                            href={`/ielts/run/${inProg.id}`}
                            className="vibe-btn-primary vibe-btn-sm"
                          >
                            {inProg.status === "REVISION_REQUESTED"
                              ? t.reports.reviseResubmit
                              : t.ielts.continueAttemptBtn}{" "}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        ) : (
                          <Link
                            href={`/ielts/${test.id}`}
                            className="vibe-btn-primary vibe-btn-sm"
                          >
                            {hasMultipleInProg ? t.ielts.openLobbyToResume : t.ielts.openTestLobby}{" "}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.ielts.deleteTestTitle}
        subtitle={deleteTarget?.title}
        body={t.ielts.deleteTestBody}
        confirmLabel={t.common.delete}
        destructive
        busy={deleteBusy}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
