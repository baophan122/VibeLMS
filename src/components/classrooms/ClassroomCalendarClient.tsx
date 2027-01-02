"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Heading,
} from "@aws-amplify/ui-react";
import {
  Award,
  BookOpen,
  Calendar as CalIcon,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  List,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Video,
} from "lucide-react";
import { ConfirmDialog, EmptyState, PageHeader } from "@/components/ui";
import { SessionAttendanceModal } from "@/components/classrooms/SessionAttendanceModal";
import { SessionFormModal, type EditingSessionInput } from "@/components/schedule/SessionFormModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatCountUnit } from "@/lib/i18n/helpers";
import { getMonthCalendarCells, toLocalDateKey } from "@/lib/classrooms/scheduler";
import {
  formatMonthTitle,
  formatSessionTimeRange as formatTimeRange,
  toInputDate,
  toInputTime,
} from "@/lib/classrooms/session-format";
import { formatDateShort } from "@/lib/utils";
import type { SessionResourceItem } from "@/lib/classrooms/lesson-bundle";
import { SessionBundleChips } from "@/components/schedule/SessionBundleChips";

export interface ScheduledSessionItem {
  id: string;
  title: string;
  description: string;
  lessonSummary?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  creatorName: string;
  resources?: SessionResourceItem[];
}

export interface DeadlineItem {
  id: string;
  kind: "EXERCISE" | "IELTS";
  title: string;
  dueAt: string;
  href: string;
  meta: string;
}

export function ClassroomCalendarClient({
  classroomId,
  classroomTitle,
  isTeacher,
  initialNowIso,
  initialSessions,
  deadlines,
}: {
  classroomId: string;
  classroomTitle: string;
  isTeacher: boolean;
  initialNowIso?: string;
  initialSessions: ScheduledSessionItem[];
  deadlines: DeadlineItem[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [sessions, setSessions] = useState<ScheduledSessionItem[]>(initialSessions);
  const [viewMode, setViewMode] = useState<"month" | "agenda">("month");
  const [mounted, setMounted] = useState(false);

  const initialAnchor = useMemo(
    () => (initialNowIso ? new Date(initialNowIso) : new Date(0)),
    [initialNowIso],
  );
  const [nowMs, setNowMs] = useState<number>(() => initialAnchor.getTime());
  const [todayKey, setTodayKey] = useState<string>(() => toInputDate(initialAnchor, true));
  const [cursorYear, setCursorYear] = useState<number>(() => initialAnchor.getUTCFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(() => initialAnchor.getUTCMonth());
  const [selectedDay, setSelectedDay] = useState<string>(() => toInputDate(initialAnchor, true));

  useEffect(() => {
    setSessions(initialSessions);
  }, [initialSessions]);

  useEffect(() => {
    const localNow = new Date();
    const localKey = toLocalDateKey(localNow);
    setMounted(true);
    setNowMs(localNow.getTime());
    setTodayKey(localKey);
    setCursorYear(localNow.getFullYear());
    setCursorMonth(localNow.getMonth());
    setSelectedDay(localKey);
  }, [initialAnchor]);

  // Modal state (shared SessionFormModal + ConfirmDialog)
  const [modalOpen, setModalOpen] = useState(false);
  const [prefillDateStr, setPrefillDateStr] = useState<string | undefined>(undefined);
  const [editingSession, setEditingSession] = useState<EditingSessionInput | null>(null);
  const [attModal, setAttModal] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledSessionItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(msg);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 3500);
  }, []);

  const weekdays = useMemo(() => t.classrooms.weekdaysCsv.split(","), [t.classrooms.weekdaysCsv]);
  const cells = useMemo(
    () => getMonthCalendarCells(cursorYear, cursorMonth),
    [cursorYear, cursorMonth],
  );

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, ScheduledSessionItem[]>();
    for (const s of sessions) {
      const k = mounted ? toLocalDateKey(new Date(s.startsAt)) : toInputDate(new Date(s.startsAt), true);
      const arr = map.get(k) ?? [];
      arr.push(s);
      map.set(k, arr);
    }
    return map;
  }, [sessions, mounted]);

  const deadlinesByDay = useMemo(() => {
    const map = new Map<string, DeadlineItem[]>();
    for (const d of deadlines) {
      const k = mounted ? toLocalDateKey(new Date(d.dueAt)) : toInputDate(new Date(d.dueAt), true);
      const arr = map.get(k) ?? [];
      arr.push(d);
      map.set(k, arr);
    }
    return map;
  }, [deadlines, mounted]);

  function openCreateModal(prefillDate?: string) {
    setEditingSession(null);
    setPrefillDateStr(prefillDate ?? selectedDay ?? todayKey);
    setError(null);
    setModalOpen(true);
  }

  function openEditModal(s: ScheduledSessionItem) {
    setEditingSession({
      id: s.id,
      title: s.title,
      description: s.description,
      lessonSummary: s.lessonSummary,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      meetingUrl: s.meetingUrl,
      location: s.location,
      resources: s.resources,
    });
    setError(null);
    setModalOpen(true);
  }

  async function confirmDeleteSession() {
    if (deleting || !deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setToast(null);
        setError(data?.error ?? t.classrooms.deleteSessionError);
        setDeleteTarget(null);
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setToast(null);
      setError(t.classrooms.deleteSessionError);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function copyMeetingLink(id: string, url: string) {
    try {
      await navigator.clipboard?.writeText(url);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      setCopiedId(id);
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

  function shiftMonth(delta: number) {
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  }

  function goToday() {
    const now = new Date();
    const key = toLocalDateKey(now);
    setNowMs(now.getTime());
    setTodayKey(key);
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
    setSelectedDay(key);
  }

  const weekAheadMs = nowMs + 7 * 86_400_000;

  const agendaGroups = useMemo(() => {
    const upcomingSessions = sessions.filter((s) => Date.parse(s.endsAt) >= nowMs);
    const pastSessions = sessions.filter((s) => Date.parse(s.endsAt) < nowMs).reverse();
    return {
      thisWeekSessions: upcomingSessions.filter((s) => Date.parse(s.startsAt) <= weekAheadMs),
      laterSessions: upcomingSessions.filter((s) => Date.parse(s.startsAt) > weekAheadMs),
      pastSessions,
      upcomingDeadlines: deadlines.filter((d) => Date.parse(d.dueAt) >= nowMs),
      pastDeadlines: deadlines.filter((d) => Date.parse(d.dueAt) < nowMs).reverse(),
    };
  }, [sessions, deadlines, nowMs, weekAheadMs]);

  const selectedDaySessions = sessionsByDay.get(selectedDay) ?? [];
  const selectedDayDeadlines = deadlinesByDay.get(selectedDay) ?? [];

  function renderSessionCard(s: ScheduledSessionItem) {
    const startMs = Date.parse(s.startsAt);
    const endMs = Date.parse(s.endsAt);
    const isLive = startMs <= nowMs && nowMs <= endMs;

    return (
      <div
        key={s.id}
        className="flex flex-col justify-between gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:flex-row sm:items-center"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge size="small" variation={isLive ? "success" : "info"}>
              {isLive ? t.classrooms.liveNow : t.classrooms.scheduledClassBadge}
            </Badge>
            <span className="inline-flex items-center gap-1 font-tabular text-xs font-semibold text-vibe-sub">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              {formatDateShort(s.startsAt, locale, mounted ? null : "UTC")} · {formatTimeRange(s.startsAt, s.endsAt, locale, !mounted)}
            </span>
          </div>
          <div className="break-words text-sm font-bold text-vibe-ink">{s.title}</div>
          {s.location && (
            <div className="inline-flex items-center gap-1 text-xs text-vibe-sub">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-vibe-dim" />
              <span className="break-words">{s.location}</span>
            </div>
          )}
          {s.description && (
            <p className="break-words text-xs leading-relaxed text-vibe-sub">{s.description}</p>
          )}
          <SessionBundleChips lessonSummary={s.lessonSummary} resources={s.resources} />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {s.meetingUrl && (
            <>
              <a
                href={s.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="vibe-btn-primary vibe-btn-sm"
              >
                <Video className="h-3.5 w-3.5" />
                {t.classrooms.joinMeeting}
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>
              <button
                type="button"
                onClick={() => copyMeetingLink(s.id, s.meetingUrl!)}
                className="vibe-btn-secondary vibe-btn-sm"
                title={t.classrooms.copyLink}
              >
                {copiedId === s.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.classrooms.linkCopied}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span className="sr-only sm:not-sr-only">{t.classrooms.copyLink}</span>
                  </>
                )}
              </button>
            </>
          )}

          {isTeacher && (
            <>
              <button
                type="button"
                onClick={() => setAttModal({ id: s.id, title: s.title })}
                className="vibe-btn-secondary vibe-btn-sm"
                title={t.attendance.markBtn}
              >
                <CheckSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{t.attendance.markBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => openEditModal(s)}
                aria-label={`${t.common.edit} ${s.title}`}
                title={`${t.common.edit} ${s.title}`}
                className="vibe-icon-btn vibe-icon-btn-sm"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(s)}
                aria-label={`${t.common.delete} ${s.title}`}
                title={`${t.common.delete} ${s.title}`}
                className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  function renderDeadlineRow(it: DeadlineItem) {
    return (
      <Link
        key={it.id}
        href={it.href}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3 transition hover:border-vibe-brand"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
            style={{
              backgroundColor:
                it.kind === "IELTS"
                  ? "var(--vibe-secondary, #0E7490)"
                  : "var(--vibe-primary, #1D4E89)",
            }}
          >
            {it.kind === "IELTS" ? <Award className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-vibe-ink">{it.title}</div>
            <div className="text-xs text-vibe-sub">
              {t.classrooms.deadlineBadge} · {it.meta}
            </div>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 font-tabular text-xs font-semibold text-vibe-sub">
          <Clock className="h-3.5 w-3.5" />
          {formatDateShort(it.dueAt, locale, mounted ? null : "UTC")}
        </span>
      </Link>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.classrooms.calendar}
        title={t.classrooms.calendarTitle}
        subtitle={t.classrooms.calendarSub}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="vibe-segmented vibe-segmented-md" role="group" aria-label={t.classrooms.calendar}>
              <button
                type="button"
                aria-pressed={viewMode === "month"}
                onClick={() => setViewMode("month")}
                className={`vibe-segmented-btn ${viewMode === "month" ? "vibe-segmented-btn-active" : ""}`}
              >
                <CalIcon className="h-4 w-4" />
                {t.classrooms.monthView}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "agenda"}
                onClick={() => setViewMode("agenda")}
                className={`vibe-segmented-btn ${viewMode === "agenda" ? "vibe-segmented-btn-active" : ""}`}
              >
                <List className="h-4 w-4" />
                {t.classrooms.agendaView}
              </button>
            </div>
            {isTeacher && (
              <Button variation="primary" onClick={() => openCreateModal()}>
                <Plus className="mr-1.5 h-4 w-4" />
                {t.classrooms.scheduleSession}
              </Button>
            )}
          </div>
        }
      />

      {toast && <Alert variation="success">{toast}</Alert>}
      {error && !modalOpen && <Alert variation="error">{error}</Alert>}

      {viewMode === "month" ? (
        <div className="space-y-5">
          <Card variation="outlined" padding="1.25rem">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label={t.classrooms.previousMonth}
                  title={t.classrooms.previousMonth}
                  className="vibe-icon-btn vibe-icon-btn-sm"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <Heading level={5} className="min-w-[140px] text-center font-bold capitalize">
                  {formatMonthTitle(cursorYear, cursorMonth, locale)}
                </Heading>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label={t.classrooms.nextMonth}
                  title={t.classrooms.nextMonth}
                  className="vibe-icon-btn vibe-icon-btn-sm"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-vibe-sub">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {t.classrooms.scheduledClassBadge}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  {t.classrooms.deadlineBadge}
                </span>
                <Button size="small" onClick={goToday}>
                  {t.classrooms.today}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
              {weekdays.map((wd) => (
                <div key={wd} className="py-1.5">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell) => {
                const daySessions = sessionsByDay.get(cell.dateKey) ?? [];
                const dayDeadlines = deadlinesByDay.get(cell.dateKey) ?? [];
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedDay;
                const formattedDay = formatDateShort(`${cell.dateKey}T12:00:00Z`, locale, "UTC");
                const daySummaryParts: string[] = [];
                if (daySessions.length > 0) {
                  daySummaryParts.push(
                    formatCountUnit(
                      daySessions.length,
                      t.classrooms.scheduledClassBadge.toLowerCase(),
                      t.classrooms.scheduledClassesPlural,
                      locale,
                    ),
                  );
                }
                if (dayDeadlines.length > 0) {
                  daySummaryParts.push(
                    formatCountUnit(
                      dayDeadlines.length,
                      t.classrooms.deadlineBadge.toLowerCase(),
                      t.classrooms.deadlinesPlural,
                      locale,
                    ),
                  );
                }
                const dayAriaLabel =
                  daySummaryParts.length > 0
                    ? `${formattedDay} — ${daySummaryParts.join(", ")}`
                    : formattedDay;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    aria-pressed={isSelected}
                    aria-current={isToday ? "date" : undefined}
                    aria-label={dayAriaLabel}
                    onClick={() => setSelectedDay(cell.dateKey)}
                    className={`flex min-h-[54px] flex-col items-start justify-between rounded-lg border p-1.5 text-left transition sm:min-h-[82px] sm:p-2 ${
                      isSelected
                        ? "border-vibe-brand bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] ring-1 ring-vibe-brand dark:bg-blue-500/15"
                        : "border-vibe-border bg-vibe-canvas hover:border-vibe-border-strong"
                    } ${!cell.inCurrentMonth ? "opacity-45" : ""}`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                        isToday ? "vibe-brand-bg" : "text-vibe-ink"
                      }`}
                    >
                      {cell.dayNumber}
                    </span>

                    <div className="mt-1 hidden w-full space-y-0.5 sm:block">
                      {daySessions.slice(0, 2).map((s) => (
                        <div
                          key={s.id}
                          className="truncate rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                        >
                          {toInputTime(new Date(s.startsAt), !mounted)} {s.title}
                        </div>
                      ))}
                      {dayDeadlines.slice(0, 1).map((d) => (
                        <div
                          key={d.id}
                          className="truncate rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                        >
                          {d.title}
                        </div>
                      ))}
                      {daySessions.length + dayDeadlines.length > 3 && (
                        <div className="text-[10px] font-bold text-vibe-dim">
                          +{daySessions.length + dayDeadlines.length - 3}
                        </div>
                      )}
                    </div>

                    {(daySessions.length > 0 || dayDeadlines.length > 0) && (
                      <div className="mt-1 flex items-center gap-1 sm:hidden">
                        {daySessions.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                        {dayDeadlines.length > 0 && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Heading level={5} className="font-bold">
                  {formatDateShort(`${selectedDay}T12:00:00Z`, locale, "UTC")}
                </Heading>
                <Badge size="small">
                  {selectedDaySessions.length + selectedDayDeadlines.length}
                </Badge>
              </div>
              {isTeacher && (
                <Button size="small" onClick={() => openCreateModal(selectedDay)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  {t.classrooms.scheduleSession}
                </Button>
              )}
            </div>

            {selectedDaySessions.length === 0 && selectedDayDeadlines.length === 0 ? (
              <p className="py-4 text-center text-sm text-vibe-sub">
                {t.classrooms.noEventsOnDay}
              </p>
            ) : (
              <div className="space-y-2.5">
                {selectedDaySessions.map(renderSessionCard)}
                {selectedDayDeadlines.map(renderDeadlineRow)}
              </div>
            )}
          </Card>
        </div>
      ) : (
        <div className="space-y-5">
          {sessions.length === 0 && deadlines.length === 0 ? (
            <EmptyState
              icon={<CalIcon className="h-6 w-6" />}
              title={t.classrooms.calendarTitle}
              description={t.classrooms.noDeadlines}
              action={
                isTeacher ? (
                  <Button variation="primary" onClick={() => openCreateModal()}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    {t.classrooms.scheduleSession}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              {agendaGroups.thisWeekSessions.length > 0 && (
                <Card variation="outlined" padding="1.25rem">
                  <div className="mb-3 flex items-center gap-2">
                    <Heading level={5} className="font-bold">
                      {t.classrooms.upcomingClasses} · {t.classrooms.thisWeek}
                    </Heading>
                    <Badge size="small" variation="success">
                      {agendaGroups.thisWeekSessions.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {agendaGroups.thisWeekSessions.map(renderSessionCard)}
                  </div>
                </Card>
              )}

              {agendaGroups.laterSessions.length > 0 && (
                <Card variation="outlined" padding="1.25rem">
                  <div className="mb-3 flex items-center gap-2">
                    <Heading level={5} className="font-bold">
                      {t.classrooms.upcomingClasses} · {t.classrooms.later}
                    </Heading>
                    <Badge size="small" variation="info">
                      {agendaGroups.laterSessions.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {agendaGroups.laterSessions.map(renderSessionCard)}
                  </div>
                </Card>
              )}

              {agendaGroups.upcomingDeadlines.length > 0 && (
                <Card variation="outlined" padding="1.25rem">
                  <div className="mb-3 flex items-center gap-2">
                    <Heading level={5} className="font-bold">
                      {t.classrooms.deadlineBadge} · {t.classrooms.upcoming}
                    </Heading>
                    <Badge size="small" variation="warning">
                      {agendaGroups.upcomingDeadlines.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {agendaGroups.upcomingDeadlines.map(renderDeadlineRow)}
                  </div>
                </Card>
              )}

              {(agendaGroups.pastSessions.length > 0 || agendaGroups.pastDeadlines.length > 0) && (
                <Card variation="outlined" padding="1.25rem">
                  <div className="mb-3 flex items-center gap-2">
                    <Heading level={5} className="font-bold">
                      {t.classrooms.past}
                    </Heading>
                    <Badge size="small">
                      {agendaGroups.pastSessions.length + agendaGroups.pastDeadlines.length}
                    </Badge>
                  </div>
                  <div className="space-y-2.5">
                    {agendaGroups.pastSessions.map(renderSessionCard)}
                    {agendaGroups.pastDeadlines.map(renderDeadlineRow)}
                  </div>
                </Card>
              )}
            </>
          )}
        </div>
      )}

      <SessionFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingSession(null);
        }}
        title={editingSession ? t.classrooms.editSession : t.classrooms.scheduleSession}
        subtitle={editingSession ? editingSession.title : t.classrooms.sessionModalSub}
        fixedClassroom={{ id: classroomId, title: classroomTitle }}
        initialDateStr={prefillDateStr}
        editingSession={editingSession}
        onCreated={(added) => {
          const mapped: ScheduledSessionItem[] = added.map((s) => ({
            id: s.id,
            title: s.title,
            description: s.description,
            lessonSummary: s.lessonSummary,
            startsAt: s.startsAt,
            endsAt: s.endsAt,
            meetingUrl: s.meetingUrl,
            location: s.location,
            creatorName: s.creatorName,
            resources: s.resources,
          }));
          setSessions((prev) =>
            [...prev, ...mapped].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
          );
          if (mapped[0]) {
            const d = new Date(mapped[0].startsAt);
            setCursorYear(d.getFullYear());
            setCursorMonth(d.getMonth());
            setSelectedDay(toLocalDateKey(d));
          }
          showToast(t.classrooms.sessionSaved);
          router.refresh();
        }}
        onUpdated={(updated) => {
          setSessions((prev) =>
            prev
              .map((row) =>
                row.id === updated.id
                  ? {
                      ...row,
                      title: updated.title,
                      description: updated.description ?? row.description,
                      lessonSummary: updated.lessonSummary ?? row.lessonSummary,
                      startsAt: updated.startsAt,
                      endsAt: updated.endsAt,
                      meetingUrl: updated.meetingUrl,
                      location: updated.location,
                      resources: updated.resources ?? row.resources,
                    }
                  : row,
              )
              .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
          );
          setEditingSession(null);
          showToast(t.classrooms.sessionSaved);
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteSession}
        title={t.classrooms.deleteSessionConfirm}
        subtitle={deleteTarget?.title ?? ""}
        body={t.classrooms.deleteSessionConfirmBody}
        busy={deleting}
      />

      <SessionAttendanceModal
        open={Boolean(attModal)}
        sessionId={attModal?.id ?? null}
        sessionTitle={attModal?.title ?? ""}
        onClose={() => setAttModal(null)}
      />
    </div>
  );
}
