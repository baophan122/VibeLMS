"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Alert, Badge, Button, Card, Heading } from "@aws-amplify/ui-react";
import {
  Award,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  User,
  Users,
  Video,
} from "lucide-react";
import { ConfirmDialog, EmptyState, PageHeader } from "@/components/ui";
import type { EditingSessionInput } from "@/components/schedule/SessionFormModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatCountUnit } from "@/lib/i18n/helpers";

const SessionAttendanceModal = dynamic(
  () =>
    import("@/components/classrooms/SessionAttendanceModal").then(
      (m) => m.SessionAttendanceModal,
    ),
  { ssr: false },
);

const SessionFormModal = dynamic(
  () =>
    import("@/components/schedule/SessionFormModal").then((m) => m.SessionFormModal),
  { ssr: false },
);
import { formatDateShort } from "@/lib/utils";
import { getMonthCalendarCells, toLocalDateKey } from "@/lib/classrooms/scheduler";
import {
  formatMonthTitle,
  formatSessionTimeRange,
  getAttendanceBadgeMeta,
  toInputDate,
  toInputTime,
} from "@/lib/classrooms/session-format";
import type { AttendanceStatus } from "@/lib/classrooms/attendance";
import type { SessionResourceItem } from "@/lib/classrooms/lesson-bundle";
import { handleTabListKeyDown } from "@/lib/ui/tablist";
import { SessionBundleChips } from "./SessionBundleChips";

const SCHEDULE_LIST_TABS = ["upcoming", "past"] as const;

export interface UnifiedSessionRow {
  id: string;
  title: string;
  description: string;
  lessonSummary?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  creatorName: string;
  classroomId: string | null;
  classroomTitle: string | null;
  studentId: string | null;
  studentName: string | null;
  attendanceCount: number;
  myAttendanceStatus?: AttendanceStatus | null;
  resources?: SessionResourceItem[];
}

export interface ScheduleDeadlineItem {
  id: string;
  kind: "EXERCISE" | "IELTS";
  title: string;
  dueAt: string;
  href: string;
  contextLabel: string;
  scope?: "CLASSROOM" | "ONE_ON_ONE";
  classroomId?: string | null;
}

export function UnifiedScheduleClient({
  role,
  initialNowIso,
  initialSessions,
  deadlines = [],
  classrooms,
  students,
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  initialNowIso?: string;
  initialSessions: UnifiedSessionRow[];
  deadlines?: ScheduleDeadlineItem[];
  classrooms: Array<{ id: string; title: string }>;
  students: Array<{ id: string; name: string; email: string }>;
}) {
  const { t, locale } = useLocale();
  const canManage = role === "ADMIN" || role === "TEACHER";

  const initialAnchor = useMemo(
    () => (initialNowIso ? new Date(initialNowIso) : new Date(0)),
    [initialNowIso],
  );

  const [sessions, setSessions] = useState<UnifiedSessionRow[]>(initialSessions);
  const [viewMode, setViewMode] = useState<"month" | "list">("month");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "CLASSROOM" | "ONE_ON_ONE">("ALL");
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [mounted, setMounted] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => initialAnchor.getTime());
  const [todayKey, setTodayKey] = useState<string>(() => toInputDate(initialAnchor, true));
  const [cursorYear, setCursorYear] = useState<number>(() => initialAnchor.getUTCFullYear());
  const [cursorMonth, setCursorMonth] = useState<number>(() => initialAnchor.getUTCMonth());
  const [selectedDay, setSelectedDay] = useState<string>(() => toInputDate(initialAnchor, true));

  const [modalOpen, setModalOpen] = useState(false);
  const [prefillDateStr, setPrefillDateStr] = useState<string | undefined>(undefined);
  const [editingSession, setEditingSession] = useState<EditingSessionInput | null>(null);
  const [attModal, setAttModal] = useState<{ id: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UnifiedSessionRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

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
    if (window.matchMedia("(max-width: 639px)").matches) {
      setViewMode("list");
    }
  }, []);

  const filteredSessions = useMemo(() => {
    if (scopeFilter === "ALL") return sessions;
    if (scopeFilter === "CLASSROOM") return sessions.filter((s) => Boolean(s.classroomId));
    return sessions.filter((s) => !s.classroomId);
  }, [sessions, scopeFilter]);

  const filteredDeadlines = useMemo(() => {
    if (scopeFilter === "ALL") return deadlines;
    const classroomTitles = new Set<string>([
      ...classrooms.map((c) => c.title),
      ...sessions.map((s) => s.classroomTitle).filter((x): x is string => Boolean(x)),
    ]);
    const skillLabels = new Set<string>([
      t.ielts.skillListening,
      t.ielts.skillReading,
      t.ielts.skillWriting,
      t.ielts.skillSpeaking,
      t.exercises.skillGrammar,
      t.exercises.skillVocabulary,
      t.exercises.skillMixed,
      t.roles.oneOnOne,
    ]);
    const resolveScope = (d: ScheduleDeadlineItem): "CLASSROOM" | "ONE_ON_ONE" => {
      if (d.scope) return d.scope;
      if (d.classroomId !== undefined) return d.classroomId ? "CLASSROOM" : "ONE_ON_ONE";
      if (d.kind === "IELTS") return "CLASSROOM";
      if (d.href.startsWith("/classrooms/")) return "CLASSROOM";
      if (role !== "STUDENT" && d.href === "/exercises") return "ONE_ON_ONE";
      if (classroomTitles.has(d.contextLabel)) return "CLASSROOM";
      if (skillLabels.has(d.contextLabel)) return "ONE_ON_ONE";
      return "CLASSROOM";
    };
    return deadlines.filter((d) => resolveScope(d) === scopeFilter);
  }, [deadlines, scopeFilter, classrooms, sessions, role, t]);

  const { upcoming, past } = useMemo(() => {
    const up: UnifiedSessionRow[] = [];
    const pa: UnifiedSessionRow[] = [];
    for (const s of filteredSessions) {
      if (new Date(s.endsAt).getTime() >= nowMs) up.push(s);
      else pa.push(s);
    }
    up.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    pa.sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime());
    return { upcoming: up, past: pa };
  }, [filteredSessions, nowMs]);

  const { upcomingDeadlines, pastDeadlines } = useMemo(() => {
    const up: ScheduleDeadlineItem[] = [];
    const pa: ScheduleDeadlineItem[] = [];
    for (const d of filteredDeadlines) {
      if (Date.parse(d.dueAt) >= nowMs) up.push(d);
      else pa.push(d);
    }
    up.sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
    pa.sort((a, b) => Date.parse(b.dueAt) - Date.parse(a.dueAt));
    return { upcomingDeadlines: up, pastDeadlines: pa };
  }, [filteredDeadlines, nowMs]);

  const weekdays = useMemo(() => t.classrooms.weekdaysCsv.split(","), [t.classrooms.weekdaysCsv]);
  const cells = useMemo(
    () => getMonthCalendarCells(cursorYear, cursorMonth),
    [cursorYear, cursorMonth],
  );

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, UnifiedSessionRow[]>();
    for (const s of filteredSessions) {
      const k = mounted
        ? toLocalDateKey(new Date(s.startsAt))
        : toInputDate(new Date(s.startsAt), true);
      const arr = map.get(k) ?? [];
      arr.push(s);
      map.set(k, arr);
    }
    return map;
  }, [filteredSessions, mounted]);

  const deadlinesByDay = useMemo(() => {
    const map = new Map<string, ScheduleDeadlineItem[]>();
    for (const d of filteredDeadlines) {
      const k = mounted
        ? toLocalDateKey(new Date(d.dueAt))
        : toInputDate(new Date(d.dueAt), true);
      const arr = map.get(k) ?? [];
      arr.push(d);
      map.set(k, arr);
    }
    return map;
  }, [filteredDeadlines, mounted]);

  const selectedDaySessions = sessionsByDay.get(selectedDay) ?? [];
  const selectedDayDeadlines = deadlinesByDay.get(selectedDay) ?? [];
  const visibleList = tab === "upcoming" ? upcoming : past;
  const visibleDeadlines = tab === "upcoming" ? upcomingDeadlines : pastDeadlines;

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

  function openNewSession(dateKey?: string) {
    setEditingSession(null);
    setPrefillDateStr(dateKey ?? selectedDay ?? todayKey);
    setModalOpen(true);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/sessions/${deleteTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
        setDeleteTarget(null);
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error ?? t.classrooms.deleteSessionError);
        setDeleteTarget(null);
      }
    } catch {
      setActionError(t.classrooms.deleteSessionError);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function renderSessionCard(s: UnifiedSessionRow) {
    const isLive =
      new Date(s.startsAt).getTime() <= nowMs && new Date(s.endsAt).getTime() >= nowMs;
    const isDirect = !s.classroomId;
    const attMeta = getAttendanceBadgeMeta(s.myAttendanceStatus, t.attendance);
    return (
      <Card key={s.id} variation="outlined" padding="0">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 max-w-full truncate text-base font-extrabold text-vibe-ink">
                {s.title}
              </span>
              {isLive && (
                <Badge size="small" variation="success">
                  {t.classrooms.liveNow}
                </Badge>
              )}
              {isDirect ? (
                <Badge size="small" variation="info">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3" />
                    {s.studentName ?? t.roles.oneOnOne}
                  </span>
                </Badge>
              ) : (
                <Link
                  href={`/classrooms/${s.classroomId}/calendar`}
                  className="inline-flex min-h-[40px] items-center sm:min-h-0"
                >
                  <Badge size="small">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {s.classroomTitle}
                    </span>
                  </Badge>
                </Link>
              )}
              {attMeta && (
                <Badge size="small" variation={attMeta.variation}>
                  {attMeta.text}
                </Badge>
              )}
              {canManage && s.attendanceCount > 0 && (
                <Badge size="small" variation="success">
                  {t.attendance.markedCount.replace("{n}", String(s.attendanceCount))}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-vibe-sub">
              <span className="inline-flex items-center gap-1 font-semibold text-vibe-ink">
                <Clock className="h-3.5 w-3.5 text-vibe-dim" />
                {formatDateShort(s.startsAt, locale, mounted ? null : "UTC")} ·{" "}
                {formatSessionTimeRange(s.startsAt, s.endsAt, locale, !mounted)}
              </span>
              {s.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-vibe-dim" />
                  {s.location}
                </span>
              )}
              {isDirect && s.studentId && canManage && (
                <Link
                  href={`/profile/${s.studentId}`}
                  className="vibe-link inline-flex min-h-[40px] items-center sm:min-h-0"
                >
                  {t.profile.studentProfile} →
                </Link>
              )}
            </div>
            {s.description && (
              <p className="text-xs leading-relaxed text-vibe-sub">{s.description}</p>
            )}
            <SessionBundleChips lessonSummary={s.lessonSummary} resources={s.resources} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {s.meetingUrl && (
              <a
                href={s.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="vibe-btn-primary vibe-btn-sm"
              >
                <Video className="h-3.5 w-3.5" />
                {t.classrooms.joinMeeting}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setAttModal({ id: s.id, title: s.title })}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t.attendance.markBtn}
                </button>
                <button
                  type="button"
                  onClick={() => {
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
                    setModalOpen(true);
                  }}
                  className="vibe-icon-btn vibe-icon-btn-sm"
                  aria-label={t.classrooms.editSession}
                  title={t.classrooms.editSession}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(s)}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                  aria-label={t.common.delete}
                  title={t.common.delete}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </Card>
    );
  }

  function renderDeadlineRow(d: ScheduleDeadlineItem) {
    return (
      <Link
        key={d.id}
        href={d.href}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3 transition hover:border-vibe-brand"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
            style={{
              backgroundColor:
                d.kind === "IELTS"
                  ? "var(--vibe-secondary, #0E7490)"
                  : "var(--vibe-primary, #1D4E89)",
            }}
          >
            {d.kind === "IELTS" ? <Award className="h-4 w-4" /> : <BookOpen className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-vibe-ink">{d.title}</div>
            <div className="text-xs text-vibe-sub">
              {t.classrooms.deadlineBadge} · {d.contextLabel}
            </div>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 font-tabular text-xs font-semibold text-vibe-sub">
          <Clock className="h-3.5 w-3.5" />
          {formatDateShort(d.dueAt, locale, mounted ? null : "UTC")}
        </span>
      </Link>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow={t.schedule.eyebrow}
        title={t.schedule.title}
        subtitle={canManage ? t.schedule.subtitleTeacher : t.schedule.subtitleStudent}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="vibe-segmented vibe-segmented-md" role="group" aria-label={t.schedule.title}>
              <button
                type="button"
                aria-pressed={viewMode === "month"}
                onClick={() => setViewMode("month")}
                className={`vibe-segmented-btn ${viewMode === "month" ? "vibe-segmented-btn-active" : ""}`}
              >
                <Calendar className="h-4 w-4" />
                {t.classrooms.monthView}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={`vibe-segmented-btn ${viewMode === "list" ? "vibe-segmented-btn-active" : ""}`}
              >
                <List className="h-4 w-4" />
                {t.classrooms.agendaView}
              </button>
            </div>
            {canManage && (students.length > 0 || classrooms.length > 0) && (
              <Button type="button" variation="primary" onClick={() => openNewSession()}>
                <Plus className="mr-1.5 h-4 w-4" />
                {t.schedule.newSessionBtn}
              </Button>
            )}
          </div>
        }
      />

      {actionError && (
        <Alert variation="error" isDismissible onDismiss={() => setActionError(null)}>
          {actionError}
        </Alert>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "ALL", label: t.common.all },
              { key: "CLASSROOM", label: t.schedule.filterClasses },
              {
                key: "ONE_ON_ONE",
                label: role === "STUDENT" ? t.roles.oneOnOne : t.schedule.typeOneOnOne,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={scopeFilter === f.key}
              onClick={() => setScopeFilter(f.key)}
              className={`vibe-pill ${scopeFilter === f.key ? "vibe-pill-active" : ""}`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {viewMode === "list" && (
          <div
            className="vibe-segmented"
            role="tablist"
            aria-label={t.schedule.title}
            onKeyDown={(e) => handleTabListKeyDown(e, SCHEDULE_LIST_TABS, tab, setTab)}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "upcoming"}
              tabIndex={tab === "upcoming" ? 0 : -1}
              onClick={() => setTab("upcoming")}
              className={`vibe-segmented-btn ${tab === "upcoming" ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.classrooms.upcoming} ({upcoming.length + upcomingDeadlines.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "past"}
              tabIndex={tab === "past" ? 0 : -1}
              onClick={() => setTab("past")}
              className={`vibe-segmented-btn ${tab === "past" ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.classrooms.past} ({past.length + pastDeadlines.length})
            </button>
          </div>
        )}
      </div>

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
                <Button type="button" size="small" onClick={goToday}>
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
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            s.classroomId
                              ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                              : "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                          }`}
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
                        <span className="inline-flex items-center gap-1 rounded-full bg-vibe-muted px-1.5 py-0.5 text-[9px] font-bold leading-none text-vibe-ink">
                          {daySessions.length > 0 && (
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          )}
                          {dayDeadlines.length > 0 && (
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          )}
                          <span>{daySessions.length + dayDeadlines.length}</span>
                        </span>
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
              {canManage && (students.length > 0 || classrooms.length > 0) && (
                <Button type="button" size="small" onClick={() => openNewSession(selectedDay)}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  {t.schedule.newSessionBtn}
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
      ) : visibleList.length === 0 && visibleDeadlines.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-6 w-6" />}
          title={t.schedule.emptyTitle}
          description={canManage ? t.schedule.emptyDescTeacher : t.schedule.emptyDescStudent}
          action={
            canManage && (students.length > 0 || classrooms.length > 0) ? (
              <Button type="button" variation="primary" onClick={() => openNewSession()}>
                <Plus className="mr-1.5 h-4 w-4" />
                {t.schedule.newSessionBtn}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {visibleList.length > 0 && (
            <div className="space-y-3">{visibleList.map(renderSessionCard)}</div>
          )}
          {visibleDeadlines.length > 0 && (
            <Card variation="outlined" padding="1.25rem">
              <div className="mb-3 flex items-center gap-2">
                <Heading level={5} className="font-bold">
                  {t.classrooms.deadlineBadge} ·{" "}
                  {tab === "upcoming" ? t.classrooms.upcoming : t.classrooms.past}
                </Heading>
                <Badge size="small" variation={tab === "upcoming" ? "warning" : undefined}>
                  {visibleDeadlines.length}
                </Badge>
              </div>
              <div className="space-y-2.5">{visibleDeadlines.map(renderDeadlineRow)}</div>
            </Card>
          )}
        </div>
      )}

      {modalOpen && (
        <SessionFormModal
          open={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setEditingSession(null);
          }}
          title={editingSession ? t.classrooms.editSession : t.schedule.newSessionBtn}
          subtitle={editingSession ? editingSession.title : t.schedule.modalSub}
          initialDateStr={prefillDateStr}
          classrooms={classrooms}
          students={students}
          editingSession={editingSession}
          onCreated={(created) => {
            setSessions((prev) => [
              ...prev,
              ...created.map((s) => ({ ...s, attendanceCount: 0 })),
            ]);
            if (created[0]) {
              const d = new Date(created[0].startsAt);
              setCursorYear(d.getFullYear());
              setCursorMonth(d.getMonth());
              setSelectedDay(toLocalDateKey(d));
            }
          }}
          onUpdated={(updated) => {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === updated.id
                  ? {
                      ...s,
                      title: updated.title,
                      description: updated.description ?? s.description,
                      lessonSummary: updated.lessonSummary ?? s.lessonSummary,
                      startsAt: updated.startsAt,
                      endsAt: updated.endsAt,
                      meetingUrl: updated.meetingUrl,
                      location: updated.location,
                      resources: updated.resources ?? s.resources,
                    }
                  : s,
              ),
            );
            setEditingSession(null);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={t.classrooms.deleteSessionConfirm}
        subtitle={deleteTarget?.title ?? ""}
        body={t.classrooms.deleteSessionConfirmBody}
        busy={deleting}
      />

      {Boolean(attModal) && (
        <SessionAttendanceModal
          open={Boolean(attModal)}
          sessionId={attModal?.id ?? null}
          sessionTitle={attModal?.title ?? ""}
          onClose={() => setAttModal(null)}
          onSaved={(sid, saved) => {
            setSessions((prev) =>
              prev.map((s) => (s.id === sid ? { ...s, attendanceCount: saved.length } : s)),
            );
          }}
        />
      )}
    </div>
  );
}
