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
  Heading,
  SelectField,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar as CalIcon,
  Check,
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
import { ModalDialog, PageHeader } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { getMonthCalendarCells, toLocalDateKey } from "@/lib/classrooms/scheduler";
import { formatDateShort } from "@/lib/utils";

export interface ScheduledSessionItem {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  creatorName: string;
}

export interface DeadlineItem {
  id: string;
  kind: "EXERCISE" | "IELTS";
  title: string;
  dueAt: string;
  href: string;
  meta: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toInputDate(d: Date, useUtc = false): string {
  const y = useUtc ? d.getUTCFullYear() : d.getFullYear();
  const m = (useUtc ? d.getUTCMonth() : d.getMonth()) + 1;
  const day = useUtc ? d.getUTCDate() : d.getDate();
  return `${y}-${pad2(m)}-${pad2(day)}`;
}

function toInputTime(d: Date, useUtc = false): string {
  const h = useUtc ? d.getUTCHours() : d.getHours();
  const min = useUtc ? d.getUTCMinutes() : d.getMinutes();
  return `${pad2(h)}:${pad2(min)}`;
}

function formatTimeRange(
  startsAtIso: string,
  endsAtIso: string,
  locale: "en" | "vi",
  useUtc = false,
): string {
  const s = new Date(startsAtIso);
  const e = new Date(endsAtIso);
  const tag = locale === "vi" ? "vi-VN" : "en-US";
  const fmt = new Intl.DateTimeFormat(tag, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(useUtc ? { timeZone: "UTC" } : {}),
  });
  return `${fmt.format(s)} – ${fmt.format(e)}`;
}

function formatMonthTitle(year: number, monthIndex: number, locale: "en" | "vi"): string {
  const tag = locale === "vi" ? "vi-VN" : "en-US";
  return new Intl.DateTimeFormat(tag, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, monthIndex, 1)),
  );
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
    setDateStr((prev) => (prev === toInputDate(initialAnchor, true) ? localKey : prev));
  }, [initialAnchor]);

  // Modal state (Create / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [dateStr, setDateStr] = useState(todayKey);
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("20:30");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [repeatWeeks, setRepeatWeeks] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);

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
    setEditingId(null);
    setTitle("");
    setDateStr(prefillDate ?? selectedDay ?? todayKey);
    setStartTime("19:00");
    setEndTime("20:30");
    setMeetingUrl("");
    setLocation("");
    setDescription("");
    setRepeatWeeks("1");
    setError(null);
    setModalOpen(true);
  }

  function openEditModal(s: ScheduledSessionItem) {
    const startD = new Date(s.startsAt);
    const endD = new Date(s.endsAt);
    setEditingId(s.id);
    setTitle(s.title);
    setDateStr(toInputDate(startD));
    setStartTime(toInputTime(startD));
    setEndTime(toInputTime(endD));
    setMeetingUrl(s.meetingUrl ?? "");
    setLocation(s.location);
    setDescription(s.description);
    setRepeatWeeks("1");
    setError(null);
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const startsAtDate = new Date(`${dateStr}T${startTime}`);
    const endsAtDate = new Date(`${dateStr}T${endTime}`);
    if (Number.isNaN(startsAtDate.getTime()) || Number.isNaN(endsAtDate.getTime())) {
      setError(t.classrooms.saveSessionError);
      return;
    }
    // Allow sessions that cross midnight (e.g. 23:00 -> 00:30)
    if (endsAtDate <= startsAtDate) {
      endsAtDate.setDate(endsAtDate.getDate() + 1);
    }

    setBusy(true);
    try {
      const endpoint = editingId
        ? `/api/classrooms/${classroomId}/sessions/${editingId}`
        : `/api/classrooms/${classroomId}/sessions`;
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          location: location.trim(),
          meetingUrl: meetingUrl.trim() || null,
          startsAt: startsAtDate.toISOString(),
          endsAt: endsAtDate.toISOString(),
          ...(editingId ? {} : { repeatWeeks: Number.parseInt(repeatWeeks, 10) || 1 }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.classrooms.saveSessionError);
        return;
      }

      if (editingId && data.session) {
        setSessions((prev) =>
          prev
            .map((row) => (row.id === editingId ? (data.session as ScheduledSessionItem) : row))
            .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
        );
      } else if (Array.isArray(data.sessions)) {
        const added = data.sessions as ScheduledSessionItem[];
        setSessions((prev) =>
          [...prev, ...added].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
        );
        if (added[0]) {
          const d = new Date(added[0].startsAt);
          setCursorYear(d.getFullYear());
          setCursorMonth(d.getMonth());
          setSelectedDay(toLocalDateKey(d));
        }
      }

      setModalOpen(false);
      setToast(t.classrooms.sessionSaved);
      setTimeout(() => setToast(null), 3500);
      router.refresh();
    } catch {
      setError(t.classrooms.saveSessionError);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(sessionId: string) {
    setDeleteBusyId(sessionId);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}/sessions/${sessionId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setToast(null);
        setError(data.error ?? t.classrooms.deleteSessionError);
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setConfirmDeleteId(null);
      router.refresh();
    } finally {
      setDeleteBusyId(null);
    }
  }

  async function copyMeetingLink(id: string, url: string) {
    try {
      await navigator.clipboard?.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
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
            <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-vibe-sub">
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
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {s.meetingUrl && (
            <>
              <a
                href={s.meetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="vibe-btn-primary inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 text-xs sm:min-h-[32px]"
              >
                <Video className="h-3.5 w-3.5" />
                {t.classrooms.joinMeeting}
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>
              <button
                type="button"
                onClick={() => copyMeetingLink(s.id, s.meetingUrl!)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink sm:min-h-[32px]"
                title={t.classrooms.copyLink}
              >
                {copiedId === s.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                onClick={() => openEditModal(s)}
                aria-label={`${t.common.edit} ${s.title}`}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink sm:min-h-[32px] sm:min-w-[32px]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              {confirmDeleteId === s.id ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  <span className="font-semibold">{t.classrooms.deleteSessionConfirm}</span>
                  <Button
                    type="button"
                    size="small"
                    variation="destructive"
                    isLoading={deleteBusyId === s.id}
                    onClick={() => handleDelete(s.id)}
                  >
                    {t.common.delete}
                  </Button>
                  <Button
                    type="button"
                    size="small"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    {t.common.cancel}
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(s.id)}
                  aria-label={`${t.common.delete} ${s.title}`}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-vibe-border bg-vibe-surface text-vibe-sub hover:border-red-300 hover:text-red-600 sm:min-h-[32px] sm:min-w-[32px]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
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
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[var(--vibe-primary,#1D4E89)]"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
            style={{
              backgroundColor: it.kind === "IELTS" ? "#0E7490" : "var(--vibe-primary, #1D4E89)",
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
        <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-vibe-sub">
          <Clock className="h-3.5 w-3.5" />
          {formatDateShort(it.dueAt, locale, mounted ? null : "UTC")}
        </span>
      </Link>
    );
  }

  return (
    <div className="space-y-5">
      <Link
        href={`/classrooms/${classroomId}`}
        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {classroomTitle}
      </Link>

      <PageHeader
        eyebrow={classroomTitle}
        title={t.classrooms.calendarTitle}
        subtitle={t.classrooms.calendarSub}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-vibe-border bg-vibe-surface p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("month")}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 transition sm:min-h-0 ${
                  viewMode === "month" ? "vibe-brand-bg" : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                <CalIcon className="h-3.5 w-3.5" />
                {t.classrooms.monthView}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("agenda")}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-3 py-1 transition sm:min-h-0 ${
                  viewMode === "agenda" ? "vibe-brand-bg" : "text-vibe-sub hover:text-vibe-ink"
                }`}
              >
                <List className="h-3.5 w-3.5" />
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
          <Card variation="outlined" padding="1rem">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label={t.classrooms.previousMonth}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <Heading level={5} className="min-w-[140px] text-center font-bold capitalize">
                  {formatMonthTitle(cursorYear, cursorMonth, locale)}
                </Heading>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label={t.classrooms.nextMonth}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
                >
                  <ChevronRight className="h-4 w-4" />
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

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDay(cell.dateKey)}
                    className={`flex min-h-[54px] flex-col items-start justify-between rounded-lg border p-1.5 text-left transition sm:min-h-[82px] sm:p-2 ${
                      isSelected
                        ? "border-[var(--vibe-primary,#1D4E89)] bg-[var(--vibe-primary-soft,rgba(29,78,137,0.12))] ring-1 ring-[var(--vibe-primary,#1D4E89)]"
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
            <Card variation="outlined" padding="2.5rem" className="text-center">
              <CalIcon className="mx-auto mb-2 h-8 w-8 text-vibe-dim" />
              <p className="text-sm text-vibe-sub">{t.classrooms.noDeadlines}</p>
              {isTeacher && (
                <div className="mt-4">
                  <Button variation="primary" onClick={() => openCreateModal()}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    {t.classrooms.scheduleSession}
                  </Button>
                </div>
              )}
            </Card>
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
                      {t.classrooms.upcomingClasses} · {t.classrooms.upcoming}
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

      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? t.classrooms.editSession : t.classrooms.scheduleSession}
        subtitle={t.classrooms.sessionModalSub}
      >
        <form onSubmit={handleSave}>
          <Flex direction="column" gap="0.875rem">
            {error && <Alert variation="error">{error}</Alert>}
            <TextField
              label={t.classrooms.sessionTitle}
              required
              placeholder={t.classrooms.sessionTitlePh}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="min-w-0">
                <TextField
                  label={t.classrooms.sessionDate}
                  type="date"
                  required
                  value={dateStr}
                  onChange={(e) => setDateStr(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <TextField
                  label={t.classrooms.startTime}
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="min-w-0">
                <TextField
                  label={t.classrooms.endTime}
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>
            <TextField
              label={t.classrooms.meetingLink}
              type="url"
              placeholder={t.classrooms.meetingLinkPh}
              value={meetingUrl}
              onChange={(e) => setMeetingUrl(e.target.value)}
            />
            <TextField
              label={t.classrooms.locationLabel}
              placeholder={t.classrooms.locationPh}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
            <TextAreaField
              label={t.classrooms.descriptionLabel}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {!editingId && (
              <SelectField
                label={t.classrooms.repeatWeekly}
                value={repeatWeeks}
                onChange={(e) => setRepeatWeeks(e.target.value)}
              >
                <option value="1">{t.classrooms.repeatOnce}</option>
                {[2, 4, 6, 8, 12, 16].map((w) => (
                  <option key={w} value={String(w)}>
                    {w} {t.classrooms.repeatWeeksUnit}
                  </option>
                ))}
              </SelectField>
            )}
            <Flex justifyContent="flex-end" gap="0.625rem" marginTop="0.25rem">
              <Button type="button" onClick={() => setModalOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.common.save}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
