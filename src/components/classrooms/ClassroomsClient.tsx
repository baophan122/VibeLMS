"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, SwitchField, Text, TextAreaField, TextField } from "@aws-amplify/ui-react";
import {
  Plus,
  Users,
  KeyRound,
  BookOpen,
  Award,
  QrCode,
  Copy,
  Check,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  UserCheck,
} from "lucide-react";
import { EmptyState, ModalDialog, PageHeader } from "@/components/ui";
import { QrScannerPanel } from "./QrScannerModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  PRESENCE_POLL_INTERVAL_MS,
  formatLastSeen,
  isUserOnline,
} from "@/lib/auth/presence";
import { formatDateShort, getInitials } from "@/lib/utils";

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
  lastSeenAt?: string | null;
  createdAt: string;
}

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
  initialNowMs = null,
  initialClassrooms,
  initialTeacherCode = null,
  assignedTeacherName = null,
  generalStudents = [],
  initialRequests = [],
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  initialNowMs?: number | null;
  initialClassrooms: ClassroomCardItem[];
  initialTeacherCode?: string | null;
  assignedTeacherName?: string | null;
  generalStudents?: GeneralStudentRow[];
  initialRequests?: PendingRequestRow[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [classrooms, setClassrooms] = useState(initialClassrooms);
  const [teacherCode, setTeacherCode] = useState<string | null>(initialTeacherCode);
  const [copiedCode, setCopiedCode] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [requests, setRequests] = useState<PendingRequestRow[]>(initialRequests);
  const [requestBusyId, setRequestBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "info" | "error"; text: string } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  // Create form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [levelLabel, setLevelLabel] = useState("B2 / General English");
  const [isIeltsClass, setIsIeltsClass] = useState(false);
  const [accentColor, setAccentColor] = useState("#1D4E89");
  const [joinCode, setJoinCode] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canCreate = role === "TEACHER" || role === "ADMIN";
  const [nowMs, setNowMs] = useState<number | null>(initialNowMs);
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
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/presence/students", { cache: "no-store" });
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
      if (document.visibilityState === "visible") poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [canCreate, generalStudents.length]);

  const generalOnlineCount = generalStudents.filter((s) => presenceMap[s.id]?.isOnline).length;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/classrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, levelLabel, accentColor, isIeltsClass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.classrooms.createError);
        return;
      }
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setIsIeltsClass(false);
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyTeacherCode() {
    if (!teacherCode) return;
    try {
      await navigator.clipboard.writeText(teacherCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard unavailable in insecure context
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
        setNotice({ tone: "error", text: data.error ?? t.classrooms.requestActionFailed });
        return;
      }
      setRequests((prev) => prev.filter((r) => r.id !== requestId));
      setNotice({
        tone: "success",
        text: decision === "APPROVE" ? t.classrooms.requestApprovedMsg : t.classrooms.requestRejectedMsg,
      });
      router.refresh();
    } finally {
      setRequestBusyId(null);
    }
  }

  async function submitJoinCode(code: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/classrooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.classrooms.joinError);
        return;
      }
      setJoinOpen(false);
      setShowScanner(false);
      setJoinCode("");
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
        const listData = await listRes.json();
        setClassrooms(listData.classrooms);
      }
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    await submitJoinCode(joinCode);
  }

  return (
    <div>
      <PageHeader
        eyebrow={t.classrooms.eyebrow}
        title={t.classrooms.title}
        subtitle={t.classrooms.subtitle}
        actions={
          <>
            {!canCreate && (
              <Button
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
                variation="primary"
                onClick={() => {
                  setError(null);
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
        <div className="mb-5">
          <Alert variation={notice.tone} isDismissible onDismiss={() => setNotice(null)}>
            {notice.text}
          </Alert>
        </div>
      )}

      {/* Teacher: Teacher Code Banner (Teachers only, never Admins) */}
      {role === "TEACHER" && teacherCode && (
        <Card variation="outlined" padding="1.15rem" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                <UserCheck className="h-4 w-4 text-[var(--vibe-primary,#1D4E89)]" />
                {t.classrooms.teacherCodeTitle}
              </div>
              <p className="mt-1 text-xs text-vibe-sub">{t.classrooms.teacherCodeHint}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded-lg border border-vibe-border bg-vibe-canvas px-3.5 py-2 font-mono text-sm font-extrabold tracking-widest text-vibe-ink">
                {teacherCode}
              </code>
              <Button size="small" onClick={handleCopyTeacherCode}>
                {copiedCode ? (
                  <>
                    <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
                    {t.classrooms.copiedCode}
                  </>
                ) : (
                  <>
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    {t.classrooms.copyCode}
                  </>
                )}
              </Button>
              <Button size="small" isLoading={regenBusy} onClick={handleRegenerateTeacherCode}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                {t.classrooms.regenerateCode}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* Teacher / Admin: Pending Join / Switch Requests */}
      {canCreate && requests.length > 0 && (
        <Card variation="outlined" padding="1.25rem" className="mb-6">
          <div className="mb-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-vibe-ink">
              <Clock className="h-4 w-4 text-amber-600" />
              {t.classrooms.pendingRequestsTitle}
              <Badge size="small" variation="warning">
                {requests.length}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-vibe-sub">{t.classrooms.pendingRequestsSub}</p>
          </div>
          <div className="divide-y divide-vibe-border">
            {requests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/profile/${req.student.id}`}
                      className="text-sm font-bold text-vibe-ink hover:underline"
                    >
                      {req.student.name}
                    </Link>
                    <Badge size="small" variation={req.kind === "CLASS_SWITCH" ? "warning" : "info"}>
                      {req.kind === "CLASS_SWITCH"
                        ? t.classrooms.classSwitchRequestLabel
                        : t.classrooms.ieltsJoinRequestLabel}
                    </Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-vibe-sub">
                    {req.student.email} ·{" "}
                    {req.fromClassroom
                      ? `${t.classrooms.fromClassLabel} ${req.fromClassroom.title} → ${req.targetClassroom.title}`
                      : `${t.classrooms.toClassLabel} ${req.targetClassroom.title}`}{" "}
                    · {formatDateShort(req.createdAt, locale)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="small"
                    variation="primary"
                    isLoading={requestBusyId === req.id}
                    onClick={() => decideRequest(req.id, "APPROVE")}
                  >
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                    {t.classrooms.approveBtn}
                  </Button>
                  <Button
                    size="small"
                    isDisabled={requestBusyId === req.id}
                    onClick={() => decideRequest(req.id, "REJECT")}
                  >
                    <XCircle className="mr-1 h-3.5 w-3.5" />
                    {t.classrooms.rejectBtn}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Student: 1-on-1 Assigned Teacher & Pending Requests */}
      {role === "STUDENT" && assignedTeacherName && classrooms.length === 0 && (
        <Card variation="outlined" padding="1.25rem" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                {t.classrooms.assignedTeacherLabel}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-base font-extrabold text-vibe-ink">{assignedTeacherName}</span>
                <Badge size="small" variation="info">
                  {t.classrooms.oneOnOneTutoring}
                </Badge>
              </div>
            </div>
            <Link href="/exercises" className="vibe-btn-secondary px-3.5 py-2 text-xs">
              {t.ielts.goToExercises}
            </Link>
          </div>
        </Card>
      )}

      {role === "STUDENT" && requests.length > 0 && (
        <Card variation="outlined" padding="1.15rem" className="mb-6 border-amber-300/70 bg-amber-50/50 dark:border-amber-800/60 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            <Clock className="h-4 w-4" />
            {t.classrooms.myPendingRequestsTitle}
          </div>
          <div className="mt-2 space-y-1.5">
            {requests.map((req) => (
              <div key={req.id} className="text-xs text-vibe-ink">
                <span className="font-bold">{req.targetClassroom.title}</span> ·{" "}
                <span className="text-vibe-sub">
                  {req.kind === "CLASS_SWITCH"
                    ? t.dashboard.pendingAdminApproval
                    : t.dashboard.pendingTeacherApproval}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {classrooms.length === 0 ? (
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
              variation="primary"
              onClick={() => (canCreate ? setCreateOpen(true) : setJoinOpen(true))}
            >
              {canCreate ? t.classrooms.createClassroom : t.classrooms.joinWithCode}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {classrooms.map((c) => (
            <Link key={c.id} href={`/classrooms/${c.id}`} className="group">
              <Card variation="outlined" padding="0" className="overflow-hidden transition hover:shadow-md">
                <div className="h-2.5 w-full" style={{ backgroundColor: c.accentColor }} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge size="small" variation="info">
                        {c.levelLabel}
                      </Badge>
                      {c.isIeltsClass && (
                        <Badge size="small" variation="success">
                          {t.classrooms.ieltsClassBadge}
                        </Badge>
                      )}
                    </div>
                    {canCreate && (
                      <span className="rounded bg-vibe-muted px-2 py-0.5 font-mono text-[11px] font-bold text-vibe-sub">
                        {c.joinCode}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-vibe-ink group-hover:text-[#1D4E89] dark:group-hover:text-[#60A5FA]">
                    {c.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-vibe-sub">
                    {c.description || t.classrooms.defaultDesc}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-vibe-border pt-3 text-xs text-vibe-sub">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {c._count.members}
                    </span>
                    <span className="flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5" />
                      {c._count.assignments}
                    </span>
                    {c.isIeltsClass && (
                      <span className="flex items-center gap-1">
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
          ))}
        </div>
      )}

      {/* Teacher / Admin: General Students (1-on-1) */}
      {canCreate && (
        <Card variation="outlined" padding="1.25rem" className="mt-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-vibe-ink">
                <Users className="h-4 w-4 text-[var(--vibe-secondary,#0E7490)]" />
                {t.classrooms.generalStudentsTitle}
                <Badge size="small">{generalStudents.length}</Badge>
                {generalStudents.length > 0 && (
                  <Badge size="small" variation={generalOnlineCount > 0 ? "success" : undefined}>
                    {generalOnlineCount} {t.common.onlineNow}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-xs text-vibe-sub">{t.classrooms.generalStudentsSub}</p>
            </div>
          </div>
          {generalStudents.length === 0 ? (
            <p className="text-xs text-vibe-sub">{t.classrooms.noGeneralStudents}</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {generalStudents.map((s) => {
                const p = presenceMap[s.id] ?? {
                  lastSeenAt: s.lastSeenAt ?? null,
                  isOnline: nowMs != null ? isUserOnline(s.lastSeenAt, nowMs) : false,
                };
                return (
                <Link
                  key={s.id}
                  href={`/profile/${s.id}`}
                  className="flex items-center gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[var(--vibe-primary,#1D4E89)]"
                >
                  <span className="relative shrink-0">
                    {s.avatarFileId ? (
                      <img
                        src={`/api/files/${s.avatarFileId}`}
                        alt={s.name}
                        className="h-9 w-9 rounded-full border border-vibe-border object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: s.avatarColor }}
                      >
                        {getInitials(s.name)}
                      </div>
                    )}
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
                    <div className="truncate text-[11px] text-vibe-dim">{s.email}</div>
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
              <div className="flex gap-2">
                {ACCENTS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccentColor(hex)}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      accentColor === hex ? "scale-110 border-vibe-ink" : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`${t.classrooms.selectColor} ${hex}`}
                  />
                ))}
              </div>
            </div>
            <Flex justifyContent="flex-end" gap="0.625rem" marginTop="0.5rem">
              <Button onClick={() => setCreateOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.classrooms.createClassroom}
              </Button>
            </Flex>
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
            {error && <Alert variation="error">{error}</Alert>}
            {role === "STUDENT" && classrooms.length > 0 && (
              <Alert variation="info">{t.classrooms.singleClassNote}</Alert>
            )}
            <TextField
              label={t.classrooms.joinCodeLabel}
              required
              placeholder="ENG-4K9M"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            />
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
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button
                onClick={() => {
                  setJoinOpen(false);
                  setShowScanner(false);
                }}
              >
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.classrooms.joinClassroomBtn}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
