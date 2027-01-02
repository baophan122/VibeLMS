"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, Heading, SwitchField, Text, TextAreaField, TextField } from "@aws-amplify/ui-react";
import {
  Plus,
  Users,
  KeyRound,
  BookOpen,
  Award,
  QrCode,
  RefreshCw,
  Clock,
  UserCheck,
  ChevronDown,
  ChevronRight,
  Archive,
  Search,
  X,
} from "lucide-react";
import { CopyCodePill, EmptyState, ModalDialog, PageHeader, UserAvatar } from "@/components/ui";
import { CancelClassRequestButton } from "./CancelClassRequestButton";
import { ClassRequestsCard } from "./ClassRequestsCard";

const QrScannerPanel = dynamic(
  () => import("./QrScannerModal").then((m) => m.QrScannerPanel),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-20 w-full rounded-xl" aria-hidden="true" />,
  },
);
const ClassroomQrModal = dynamic(
  () => import("./ClassroomQrModal").then((m) => m.ClassroomQrModal),
  { ssr: false },
);
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  PRESENCE_POLL_INTERVAL_MS,
  formatLastSeen,
  isUserOnline,
} from "@/lib/auth/presence";

interface ClassroomCardItem {
  id: string;
  title: string;
  description: string;
  levelLabel: string;
  accentColor: string;
  joinCode: string;
  isIeltsClass?: boolean;
  isArchived: boolean;
  teacher: { name: string };
  _count: { members: number; assignments: number; ieltsAssignments: number };
}

interface GeneralStudentRow {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarFileId: string | null;
  ieltsAccessEnabled?: boolean;
  lastSeenAt?: string | null;
  createdAt: string;
}

type TrackFilter = "all" | "communication" | "ielts";

interface PendingRequestRow {
  id: string;
  kind: "IELTS_JOIN" | "CLASS_SWITCH";
  createdAt: string;
  student: { id: string; name: string; email: string };
  fromClassroom: { id: string; title: string } | null;
  targetClassroom: { id: string; title: string; isIeltsClass: boolean };
}

const ACCENTS = ["#1D4E89", "#0E7490", "#6D28D9", "#047857", "#B45309", "#BE123C"];

export function ClassroomsClient({
  role,
  teacherName = null,
  initialNowMs = null,
  initialClassrooms,
  initialTeacherCode = null,
  assignedTeacherName = null,
  studentIeltsAccess = false,
  generalStudents = [],
  initialRequests = [],
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  teacherName?: string | null;
  initialNowMs?: number | null;
  initialClassrooms: ClassroomCardItem[];
  initialTeacherCode?: string | null;
  assignedTeacherName?: string | null;
  studentIeltsAccess?: boolean;
  generalStudents?: GeneralStudentRow[];
  initialRequests?: PendingRequestRow[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [classrooms, setClassrooms] = useState(initialClassrooms);
  const [teacherCode, setTeacherCode] = useState<string | null>(initialTeacherCode);
  const [teacherQrOpen, setTeacherQrOpen] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [requests, setRequests] = useState<PendingRequestRow[]>(initialRequests);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "info" | "error"; text: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinMode, setJoinMode] = useState<"classroom" | "teacher">("classroom");
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [trackFilter, setTrackFilter] = useState<TrackFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Create form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [levelLabel, setLevelLabel] = useState(() => t.classrooms.defaultLevelLabel);
  const [isIeltsClass, setIsIeltsClass] = useState(false);
  const [accentColor, setAccentColor] = useState("#1D4E89");
  const [joinCode, setJoinCode] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canCreate = role === "TEACHER" || role === "ADMIN";
  const [nowMs, setNowMs] = useState<number | null>(initialNowMs);
  const lastPollAtRef = useRef(0);
  const [presenceMap, setPresenceMap] = useState<
    Record<string, { lastSeenAt: string | null; isOnline: boolean }>
  >(() =>
    Object.fromEntries(
      generalStudents.map((s) => [
        s.id,
        {
          lastSeenAt: s.lastSeenAt ?? null,
          isOnline: initialNowMs != null ? isUserOnline(s.lastSeenAt, initialNowMs) : false,
        },
      ]),
    ),
  );

  useEffect(() => {
    setClassrooms(initialClassrooms);
  }, [initialClassrooms]);

  useEffect(() => {
    setRequests(initialRequests);
  }, [initialRequests]);

  useEffect(() => {
    setTeacherCode(initialTeacherCode);
  }, [initialTeacherCode]);

  useEffect(() => {
    const clientNow = Date.now();
    setNowMs(clientNow);
    setPresenceMap(
      Object.fromEntries(
        generalStudents.map((s) => [
          s.id,
          { lastSeenAt: s.lastSeenAt ?? null, isOnline: isUserOnline(s.lastSeenAt, clientNow) },
        ]),
      ),
    );
  }, [generalStudents]);

  useEffect(() => {
    if (!canCreate || generalStudents.length === 0) return;
    let active = true;
    lastPollAtRef.current = Date.now();
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      lastPollAtRef.current = Date.now();
      try {
        const res = await fetch("/api/presence/students?scope=oneOnOne", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.students)) return;
        setNowMs(Date.now());
        setPresenceMap(
          Object.fromEntries(
            data.students.map((s: { id: string; lastSeenAt: string | null; isOnline: boolean }) => [
              s.id,
              { lastSeenAt: s.lastSeenAt, isOnline: s.isOnline },
            ]),
          ),
        );
      } catch {
        // ignore transient poll errors
      }
    };
    const timer = window.setInterval(poll, PRESENCE_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPollAtRef.current < 15_000) return;
      void poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [canCreate, generalStudents.length]);

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const normalizedQuery = deferredSearchQuery.trim().toLowerCase();
  const hasActiveFilter = trackFilter !== "all" || searchQuery.trim().length > 0;

  const {
    totalAllCount,
    commCount,
    ieltsCount,
    filteredClassrooms,
    filteredActiveClassrooms,
    filteredArchivedClassrooms,
    filteredGeneralStudents,
  } = useMemo(() => {
    const matchesTrack = (isIelts: boolean) =>
      trackFilter === "all" || (trackFilter === "ielts" ? isIelts : !isIelts);

    const fClasses = classrooms.filter((c) => {
      if (!matchesTrack(Boolean(c.isIeltsClass))) return false;
      if (!normalizedQuery) return true;
      return (
        c.title.toLowerCase().includes(normalizedQuery) ||
        c.levelLabel.toLowerCase().includes(normalizedQuery) ||
        c.description.toLowerCase().includes(normalizedQuery) ||
        c.joinCode.toLowerCase().includes(normalizedQuery) ||
        c.teacher.name.toLowerCase().includes(normalizedQuery)
      );
    });

    const fStudents = generalStudents.filter((s) => {
      if (!matchesTrack(Boolean(s.ieltsAccessEnabled))) return false;
      if (!normalizedQuery) return true;
      return (
        s.name.toLowerCase().includes(normalizedQuery) ||
        s.email.toLowerCase().includes(normalizedQuery)
      );
    });

    const cComm =
      classrooms.filter((c) => !c.isIeltsClass).length +
      generalStudents.filter((s) => !s.ieltsAccessEnabled).length;
    const cIelts =
      classrooms.filter((c) => Boolean(c.isIeltsClass)).length +
      generalStudents.filter((s) => Boolean(s.ieltsAccessEnabled)).length;

    return {
      totalAllCount: classrooms.length + generalStudents.length,
      commCount: cComm,
      ieltsCount: cIelts,
      filteredClassrooms: fClasses,
      filteredActiveClassrooms: fClasses.filter((c) => !c.isArchived),
      filteredArchivedClassrooms: fClasses.filter((c) => c.isArchived),
      filteredGeneralStudents: fStudents,
    };
  }, [classrooms, generalStudents, trackFilter, normalizedQuery]);

  const generalOnlineCount = filteredGeneralStudents.filter((s) => presenceMap[s.id]?.isOnline).length;

  function renderClassroomCard(c: ClassroomCardItem) {
    return (
      <Link key={c.id} href={`/classrooms/${c.id}`} className="vibe-cv-item group">
        <Card variation="outlined" padding="0" className="overflow-hidden transition hover:shadow-md">
          <div className="h-2.5 w-full" style={{ backgroundColor: c.accentColor }} />
          <div className="p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge size="small" variation="info">
                  {c.levelLabel}
                </Badge>
                {c.isIeltsClass ? (
                  <Badge size="small" variation="success">
                    {t.classrooms.ieltsClassBadge}
                  </Badge>
                ) : (
                  <Badge size="small">
                    {t.classrooms.communicationClassBadge}
                  </Badge>
                )}
                {c.isArchived && (
                  <Badge size="small" variation="warning">
                    {t.admin.archived}
                  </Badge>
                )}
              </div>
              {canCreate && (
                <span className="rounded bg-vibe-muted px-2 py-0.5 font-mono text-[11px] font-bold text-vibe-sub">
                  {c.joinCode}
                </span>
              )}
            </div>
            <h3 className="mt-3 text-base font-extrabold text-vibe-ink group-hover:text-vibe-brand">
              {c.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-vibe-sub">
              {c.description || t.classrooms.defaultDesc}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-vibe-border pt-3 text-xs text-vibe-sub">
              <span
                className="flex items-center gap-1 font-mono font-tabular"
                title={`${c._count.members} ${c._count.members === 1 ? t.common.studentSingular : t.common.students}`}
              >
                <Users className="h-3.5 w-3.5" />
                {c._count.members}
              </span>
              <span className="flex items-center gap-1 font-mono font-tabular">
                <BookOpen className="h-3.5 w-3.5" />
                {c._count.assignments}
              </span>
              {c.isIeltsClass && (
                <span className="flex items-center gap-1 font-mono font-tabular">
                  <Award className="h-3.5 w-3.5" />
                  {c._count.ieltsAssignments}
                </span>
              )}
              <span className="ml-auto truncate text-[11px] text-vibe-dim">
                {c.teacher.name}
              </span>
            </div>
          </div>
        </Card>
      </Link>
    );
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/classrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, levelLabel, accentColor, isIeltsClass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.classroom?.id) {
        setError(data?.error ?? t.classrooms.createError);
        return;
      }
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setLevelLabel(t.classrooms.defaultLevelLabel);
      setIsIeltsClass(false);
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } catch {
      setError(t.classrooms.createError);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateTeacherCode() {
    setRegenBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/profile/teacher-code", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.teacherCode) {
        setTeacherCode(data.teacherCode);
        router.refresh();
      } else {
        setNotice({ tone: "error", text: data.error ?? t.classrooms.regenerateCodeError });
      }
    } catch {
      setNotice({ tone: "error", text: t.classrooms.regenerateCodeError });
    } finally {
      setRegenBusy(false);
    }
  }

  async function decideRequest(requestId: string, decision: "APPROVE" | "REJECT") {
    if (requestBusyId) return;
    setRequestBusyId(requestId);
    setNotice(null);
    try {
      const res = await fetch(`/api/classrooms/requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ tone: "error", text: data?.error ?? t.classrooms.requestActionFailed });
        return;
      }
      setRequests((prev) => prev.filter((r) => r.id !== requestId));
      setNotice({
        tone: "success",
        text: decision === "APPROVE" ? t.classrooms.requestApprovedMsg : t.classrooms.requestRejectedMsg,
      });
      router.refresh();
    } catch {
      setNotice({ tone: "error", text: t.classrooms.requestActionFailed });
    } finally {
      setRequestBusyId(null);
    }
  }

  function resolveJoinError(code?: string, status?: number): string {
    switch (code) {
      case "INVALID_CODE":
        return t.classrooms.joinErrorInvalidCode;
      case "CODE_NOT_FOUND":
        return t.classrooms.joinErrorCodeNotFound;
      case "ALREADY_IN_CLASSROOM":
        return t.classrooms.joinErrorAlreadyInClassroom;
      case "ALREADY_ASSIGNED_OTHER_TEACHER":
        return t.classrooms.joinErrorAlreadyAssignedOtherTeacher;
      case "CLASSROOM_ARCHIVED":
        return t.classrooms.joinErrorClassroomArchived;
      case "CLASSROOM_LOCKED":
        return t.classrooms.joinErrorClassroomLocked;
      case "REQUEST_ALREADY_PENDING":
        return t.classrooms.joinErrorRequestAlreadyPending;
      case "RATE_LIMITED":
        return t.classrooms.joinErrorRateLimited;
      case "STUDENT_ONLY":
        return t.classrooms.joinStudentOnlyNotice;
      case "JOIN_FAILED":
      default:
        if (status === 429) return t.classrooms.joinErrorRateLimited;
        return t.classrooms.joinErrorFailed;
    }
  }

  async function submitJoinCode(code: string) {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/classrooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode: code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolveJoinError(data.code, res.status));
        return;
      }
      setJoinOpen(false);
      setShowScanner(false);
      setJoinCode("");
      if (data.kind === "TEACHER_1ON1") {
        const teacherName = data.teacher?.name ?? "";
        setNotice({
          tone: data.alreadyAssigned ? "info" : "success",
          text: (data.alreadyAssigned
            ? t.classrooms.teacherCodeAlreadyConnectedNotice
            : t.classrooms.teacherCodeConnectedNotice
          ).replace("{name}", teacherName),
        });
        router.refresh();
        return;
      }
      if (res.status === 202 || data.pendingApproval) {
        setNotice({
          tone: "info",
          text:
            data.kind === "CLASS_SWITCH"
              ? t.classrooms.switchPendingNotice
              : t.classrooms.ieltsJoinPendingNotice,
        });
        router.refresh();
        return;
      }
      const listRes = await fetch("/api/classrooms");
      if (listRes.ok) {
        const listData = await listRes.json().catch(() => ({}));
        if (Array.isArray(listData?.classrooms)) {
          setClassrooms(listData.classrooms);
        }
      }
      if (data?.classroom?.id) {
        router.push(`/classrooms/${data.classroom.id}`);
      }
      router.refresh();
    } catch {
      setError(t.classrooms.joinErrorFailed);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    await submitJoinCode(joinCode);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.classrooms.eyebrow}
        title={t.classrooms.title}
        subtitle={t.classrooms.subtitle}
        actions={
          <>
            {!canCreate && (
              <Button
                type="button"
                variation="primary"
                onClick={() => {
                  setError(null);
                  setJoinOpen(true);
                }}
              >
                <KeyRound className="mr-1.5 h-4 w-4" />
                {t.classrooms.joinWithCode}
              </Button>
            )}
            {canCreate && (
              <Button
                type="button"
                variation="primary"
                onClick={() => {
                  setError(null);
                  setLevelLabel(t.classrooms.defaultLevelLabel);
                  setCreateOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                {t.classrooms.newClassroom}
              </Button>
            )}
          </>
        }
      />

      {notice && (
        <Alert variation={notice.tone} isDismissible onDismiss={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      {/* Teacher: Teacher Code Banner (Teachers only, never Admins) */}
      {role === "TEACHER" && teacherCode && (
        <Card variation="outlined" padding="1.25rem">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                <UserCheck className="h-4 w-4 shrink-0 text-vibe-brand" />
                {t.classrooms.teacherCodeTitle}
              </div>
              <p className="mt-1 text-xs text-vibe-sub">{t.classrooms.teacherCodeHint}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <CopyCodePill code={teacherCode} title={t.classrooms.copyCode} />
              <button
                type="button"
                onClick={() => setTeacherQrOpen(true)}
                className="vibe-btn-primary vibe-btn-sm"
              >
                <QrCode className="h-3.5 w-3.5" />
                {t.classrooms.teacherQrBtn}
              </button>
              <button
                type="button"
                disabled={regenBusy}
                onClick={handleRegenerateTeacherCode}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${regenBusy ? "animate-spin" : ""}`} />
                {t.classrooms.regenerateCode}
              </button>
            </div>
          </div>
        </Card>
      )}

      {/* Teacher / Admin: Pending Join / Switch Requests */}
      {canCreate && requests.length > 0 && (
        <ClassRequestsCard
          title={t.classrooms.pendingRequestsTitle}
          subtitle={t.classrooms.pendingRequestsSub}
          requests={requests}
          busyId={requestBusyId}
          onDecide={decideRequest}
          showDate
        />
      )}

      {/* Student: 1-on-1 Assigned Teacher & Pending Requests */}
      {role === "STUDENT" && assignedTeacherName && classrooms.length === 0 && (
        <Card variation="outlined" padding="1.25rem">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.classrooms.assignedTeacherLabel}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-base font-extrabold text-vibe-ink">{assignedTeacherName}</span>
                <Badge size="small" variation={studentIeltsAccess ? "success" : "info"}>
                  {studentIeltsAccess ? t.classrooms.oneOnOneIeltsTutoring : t.classrooms.oneOnOneTutoring}
                </Badge>
              </div>
            </div>
            <Link href="/exercises" className="vibe-btn-secondary vibe-btn-sm">
              {t.ielts.goToExercises}
            </Link>
          </div>
        </Card>
      )}

      {role === "STUDENT" && requests.length > 0 && (
        <Card variation="outlined" padding="1.25rem" className="border-amber-300/70 bg-amber-50/50 dark:border-amber-800/60 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            <Clock className="h-4 w-4" />
            {t.classrooms.myPendingRequestsTitle}
          </div>
          <div className="mt-2 space-y-2">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-ink"
              >
                <div>
                  <span className="font-bold">{req.targetClassroom.title}</span> ·{" "}
                  <span className="text-vibe-sub">
                    {req.kind === "CLASS_SWITCH"
                      ? t.dashboard.pendingAdminApproval
                      : t.dashboard.pendingTeacherApproval}
                  </span>
                </div>
                <CancelClassRequestButton
                  requestId={req.id}
                  onCancelled={(id) => {
                    setRequests((prev) => prev.filter((r) => r.id !== id));
                    setNotice({ tone: "info", text: t.classrooms.requestCancelledMsg });
                  }}
                />
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Teacher / Admin: Communication & IELTS Track Filter Toolbar */}
      {canCreate && (classrooms.length > 0 || generalStudents.length > 0) && (
        <Card variation="outlined" padding="0.875rem">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t.classrooms.classroomsSectionTitle}>
              {(
                [
                  { key: "all", label: t.classrooms.filterAll, count: totalAllCount },
                  { key: "communication", label: t.classrooms.filterCommunication, count: commCount },
                  { key: "ielts", label: t.classrooms.filterIelts, count: ieltsCount },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.key}
                  type="button"
                  aria-pressed={trackFilter === pill.key}
                  onClick={() => setTrackFilter(pill.key)}
                  className={`vibe-pill ${trackFilter === pill.key ? "vibe-pill-active" : ""}`}
                >
                  <span>{pill.label}</span>
                  <span className="font-mono font-tabular opacity-80">{pill.count}</span>
                </button>
              ))}
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setTrackFilter("all");
                    setSearchQuery("");
                  }}
                  className="vibe-btn-ghost vibe-btn-sm"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.classrooms.clearFilters}
                </button>
              )}
            </div>

            <div className="relative min-w-0 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-vibe-dim" />
              <input
                type="search"
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.classrooms.searchPlaceholder}
                aria-label={t.classrooms.searchPlaceholder}
                className="vibe-input vibe-input-sm pl-9"
              />
            </div>
          </div>
        </Card>
      )}

      {classrooms.length === 0 ? (
        role === "STUDENT" && assignedTeacherName ? (
          <Card variation="outlined" padding="1.25rem">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-vibe-ink">{t.classrooms.joinGroupPromptTitle}</div>
                <p className="mt-0.5 text-xs text-vibe-sub">{t.classrooms.joinGroupPromptDesc}</p>
              </div>
              <Button
                type="button"
                size="small"
                onClick={() => {
                  setError(null);
                  setJoinOpen(true);
                }}
              >
                <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                {t.classrooms.joinWithCode}
              </Button>
            </div>
          </Card>
        ) : (
          <EmptyState
            icon={<Users className="h-6 w-6" />}
            title={t.classrooms.noClassroomsTitle}
            description={
              canCreate
                ? t.classrooms.noClassroomsTeacherDesc
                : t.classrooms.noClassroomsStudentDesc
            }
            action={
              <Button
                type="button"
                variation="primary"
                onClick={() => {
                  setError(null);
                  if (canCreate) {
                    setLevelLabel(t.classrooms.defaultLevelLabel);
                    setCreateOpen(true);
                  } else {
                    setJoinOpen(true);
                  }
                }}
              >
                {canCreate ? t.classrooms.createClassroom : t.classrooms.joinWithCode}
              </Button>
            }
          />
        )
      ) : (
        <div className="space-y-4">
          {canCreate && (
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="h-4 w-4 text-vibe-brand" />
              <Heading level={5} className="font-bold">
                {t.classrooms.classroomsSectionTitle}
              </Heading>
              <Badge size="small" className="font-mono font-tabular">
                {hasActiveFilter
                  ? `${filteredClassrooms.length}/${classrooms.length}`
                  : classrooms.length}
              </Badge>
            </div>
          )}

          {filteredClassrooms.length === 0 ? (
            <Card variation="outlined" padding="1.25rem">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-vibe-sub">{t.classrooms.noMatchingClassrooms}</p>
                <button
                  type="button"
                  onClick={() => {
                    setTrackFilter("all");
                    setSearchQuery("");
                  }}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  {t.classrooms.clearFilters}
                </button>
              </div>
            </Card>
          ) : (
            <div className="space-y-6">
              {filteredActiveClassrooms.length > 0 && (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredActiveClassrooms.map(renderClassroomCard)}
                </div>
              )}

              {filteredArchivedClassrooms.length > 0 && (
                <div className="rounded-xl border border-vibe-border bg-vibe-surface/60">
                  <button
                    type="button"
                    onClick={() => setArchivedOpen((v) => !v)}
                    aria-expanded={archivedOpen || filteredActiveClassrooms.length === 0}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-vibe-sub transition hover:text-vibe-ink"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Archive className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      {t.classrooms.archivedSectionLabel}{" "}
                      <span className="font-mono font-tabular">({filteredArchivedClassrooms.length})</span>
                    </span>
                    {archivedOpen || filteredActiveClassrooms.length === 0 ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>
                  {(archivedOpen || filteredActiveClassrooms.length === 0) && (
                    <div className="grid gap-5 border-t border-vibe-border p-4 sm:grid-cols-2 lg:grid-cols-3">
                      {filteredArchivedClassrooms.map(renderClassroomCard)}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Teacher / Admin: 1-on-1 Students */}
      {canCreate && (
        <Card variation="outlined" padding="1.25rem">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Users className="h-4 w-4 text-vibe-secondary" />
                <Heading level={5} className="font-bold">
                  {t.classrooms.generalStudentsTitle}
                </Heading>
                <Badge size="small" className="font-mono font-tabular">
                  {hasActiveFilter
                    ? `${filteredGeneralStudents.length}/${generalStudents.length}`
                    : generalStudents.length}
                </Badge>
                {filteredGeneralStudents.length > 0 && (
                  <Badge
                    size="small"
                    variation={generalOnlineCount > 0 ? "success" : undefined}
                    className="font-tabular"
                  >
                    {generalOnlineCount} {t.common.onlineNow}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-vibe-sub">{t.classrooms.generalStudentsSub}</p>
            </div>
          </div>
          {generalStudents.length === 0 ? (
            <p className="text-xs text-vibe-sub">{t.classrooms.noGeneralStudents}</p>
          ) : filteredGeneralStudents.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-vibe-sub">{t.classrooms.noMatchingOneOnOne}</p>
              <button
                type="button"
                onClick={() => {
                  setTrackFilter("all");
                  setSearchQuery("");
                }}
                className="vibe-btn-secondary vibe-btn-sm"
              >
                {t.classrooms.clearFilters}
              </button>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredGeneralStudents.map((s) => {
                const p = presenceMap[s.id] ?? {
                  lastSeenAt: s.lastSeenAt ?? null,
                  isOnline: nowMs != null ? isUserOnline(s.lastSeenAt, nowMs) : false,
                };
                return (
                <Link
                  key={s.id}
                  href={`/profile/${s.id}`}
                  className="vibe-cv-item flex items-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[var(--vibe-primary,#1D4E89)]"
                >
                  <span className="relative shrink-0">
                    <UserAvatar
                      name={s.name}
                      avatarFileId={s.avatarFileId}
                      avatarColor={s.avatarColor}
                      size="lg"
                    />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-vibe-canvas ${
                        p.isOnline ? "bg-emerald-500" : "bg-slate-400"
                      }`}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-vibe-ink">{s.name}</span>
                      <span
                        className={`shrink-0 text-[11px] font-semibold ${
                          p.isOnline ? "text-emerald-600 dark:text-emerald-400" : "text-vibe-dim"
                        }`}
                      >
                        {p.isOnline
                          ? t.common.online
                          : nowMs != null
                            ? formatLastSeen(p.lastSeenAt, locale, nowMs)
                            : ""}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] text-vibe-dim">{s.email}</span>
                      <Badge
                        size="small"
                        variation={s.ieltsAccessEnabled ? "success" : undefined}
                        className="shrink-0 whitespace-nowrap"
                      >
                        {s.ieltsAccessEnabled
                          ? t.classrooms.ieltsClassBadge
                          : t.classrooms.communicationClassBadge}
                      </Badge>
                    </div>
                  </div>
                </Link>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t.classrooms.createModalTitle}
        subtitle={t.classrooms.createModalSub}
      >
        <form onSubmit={handleCreate}>
          <Flex direction="column" gap="1rem">
            {error && <Alert variation="error">{error}</Alert>}
            <TextField
              label={t.classrooms.classroomTitle}
              required
              placeholder={t.classrooms.titlePlaceholder}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <TextField
              label={t.classrooms.levelLabel}
              value={levelLabel}
              onChange={(e) => setLevelLabel(e.target.value)}
            />
            <TextAreaField
              label={t.classrooms.descriptionLabel}
              rows={3}
              placeholder={t.classrooms.descriptionPlaceholder}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <SwitchField
              label={t.classrooms.ieltsClassToggle}
              isChecked={isIeltsClass}
              onChange={(e) => setIsIeltsClass(e.target.checked)}
            />
            <div>
              <Text fontSize="0.85rem" fontWeight="600" marginBottom="0.4rem" className="block">
                {t.classrooms.themeAccent}
              </Text>
              <div className="flex flex-wrap gap-2">
                {ACCENTS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccentColor(hex)}
                    className={`h-10 w-10 rounded-full border-2 transition sm:h-7 sm:w-7 ${
                      accentColor === hex ? "scale-110 border-vibe-ink" : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`${t.classrooms.selectColor} ${hex}`}
                    title={`${t.classrooms.selectColor} ${hex}`}
                  />
                ))}
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setCreateOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.classrooms.createClassroom}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      <ModalDialog
        open={joinOpen}
        onClose={() => {
          setJoinOpen(false);
          setShowScanner(false);
        }}
        title={t.classrooms.joinModalTitle}
        subtitle={t.classrooms.joinModalSub}
      >
        <form onSubmit={handleJoin}>
          <Flex direction="column" gap="1rem">
            <div className="vibe-segmented w-full" role="group" aria-label={t.classrooms.joinModalTitle}>
              <button
                type="button"
                aria-pressed={joinMode === "classroom"}
                onClick={() => {
                  if (joinMode !== "classroom") {
                    setJoinMode("classroom");
                    setJoinCode("");
                  }
                  setError(null);
                }}
                className={`vibe-segmented-btn flex-1 ${
                  joinMode === "classroom" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {t.classrooms.joinModeClassroom}
              </button>
              <button
                type="button"
                aria-pressed={joinMode === "teacher"}
                onClick={() => {
                  if (joinMode !== "teacher") {
                    setJoinMode("teacher");
                    setJoinCode("");
                  }
                  setShowScanner(false);
                  setError(null);
                }}
                className={`vibe-segmented-btn flex-1 ${
                  joinMode === "teacher" ? "vibe-segmented-btn-active" : ""
                }`}
              >
                {t.classrooms.joinModeTeacher}
              </button>
            </div>
            {error && <Alert variation="error">{error}</Alert>}
            {joinMode === "classroom" && role === "STUDENT" && classrooms.length > 0 && (
              <Alert variation="info">{t.classrooms.singleClassNote}</Alert>
            )}
            {joinMode === "teacher" && role === "STUDENT" && classrooms.length > 0 && (
              <Alert variation="info">{t.classrooms.teacherCodeBlockedByClassNote}</Alert>
            )}
            <TextField
              label={
                joinMode === "teacher"
                  ? t.classrooms.teacherCodeInputLabel
                  : t.classrooms.joinCodeLabel
              }
              descriptiveText={
                joinMode === "teacher" ? t.classrooms.teacherCodeInputHint : undefined
              }
              enterKeyHint="go"
              required
              placeholder={joinMode === "teacher" ? "TCH-4K9M2A" : "ENG-4K9M"}
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            />
            {joinMode === "classroom" && (
              <>
                <div className="flex items-center justify-between">
                  <Button
                    type="button"
                    size="small"
                    onClick={() => setShowScanner((v) => !v)}
                  >
                    <QrCode className="mr-1.5 h-3.5 w-3.5" />
                    {showScanner ? t.classrooms.hideQrScanner : t.classrooms.scanQrCode}
                  </Button>
                </div>
                {showScanner && (
                  <QrScannerPanel
                    onDetected={async (code) => {
                      setJoinCode(code);
                      setShowScanner(false);
                      await submitJoinCode(code);
                    }}
                  />
                )}
              </>
            )}
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button
                type="button"
                onClick={() => {
                  setJoinOpen(false);
                  setShowScanner(false);
                }}
              >
                {t.common.cancel}
              </Button>
              <Button
                type="submit"
                variation="primary"
                isLoading={busy}
                isDisabled={joinMode === "teacher" && role === "STUDENT" && classrooms.length > 0}
              >
                {joinMode === "teacher"
                  ? t.classrooms.connectTeacherBtn
                  : t.classrooms.joinClassroomBtn}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      {role === "TEACHER" && teacherCode && (
        <ClassroomQrModal
          open={teacherQrOpen}
          onClose={() => setTeacherQrOpen(false)}
          mode="teacher"
          classroomTitle={teacherName || classrooms[0]?.teacher?.name || t.classrooms.teacherCodeTitle}
          entityName={teacherName || classrooms[0]?.teacher?.name || t.classrooms.teacherCodeTitle}
          joinCode={teacherCode}
          joinEnabled
        />
      )}
    </div>
  );
}
