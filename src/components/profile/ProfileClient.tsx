"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Heading, TextAreaField, TextField } from "@aws-amplify/ui-react";
import {
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Flame,
  FolderOpen,
  Headphones,
  Layers,
  Loader2,
  RefreshCw,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { BandBadge, ConfirmDialog, CopyCodePill, PageHeader, StatCard, StatusBadge, UserAvatar } from "@/components/ui";
import { BandTrajectoryChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { QuestionTypeBreakdownCard } from "@/components/charts/QuestionTypeBreakdownCard";
import type { QuestionTypeStat } from "@/lib/ielts/question-type-analytics";
import { VocabActivityCard } from "@/components/vocab/VocabActivityCard";
import { WeeklyGoalCard } from "@/components/vocab/WeeklyGoalCard";
import { StudentNotesCard, type StudentNoteItem } from "@/components/profile/StudentNotesCard";
import {
  StudentSessionsCard,
  type StudentDirectSessionItem,
} from "@/components/profile/StudentSessionsCard";
import { ChangePasswordCard } from "@/components/profile/ChangePasswordCard";
import { useLocale } from "@/components/providers/LocaleProvider";
import { compressImageFile } from "@/lib/media/compress";
import {
  AVATAR_ACCEPT_ATTR,
  AVATAR_MAX_BYTES,
  BIO_MAX_LENGTH,
  isAllowedAvatarFile,
} from "@/lib/auth/profile-access";
import { formatLastSeen, isUserOnline } from "@/lib/auth/presence";
import { formatDateShort } from "@/lib/utils";
import type { StreakStats } from "@/lib/vocab/streak";

export function ProfileClient({
  isOwner,
  viewerRole,
  hasIeltsAccess = true,
  assignedTeacherName = null,
  teacherCode: initialTeacherCode = null,
  lastSeenAt = null,
  initialNowMs = null,
  averageScorePct = null,
  canManageNotes = false,
  initialNotes = [],
  initialSessions = [],
  missedWords = [],
  questionTypeStats = [],
  dictationHistory = [],
  weeklyGoal,
  profile,
  stats,
  staffStats,
  trajectory,
  radar,
  streakStats,
  attempts,
  exercises,
}: {
  isOwner: boolean;
  viewerRole: "ADMIN" | "TEACHER" | "STUDENT";
  hasIeltsAccess?: boolean;
  assignedTeacherName?: string | null;
  teacherCode?: string | null;
  lastSeenAt?: string | null;
  initialNowMs?: number | null;
  averageScorePct?: number | null;
  canManageNotes?: boolean;
  initialNotes?: StudentNoteItem[];
  initialSessions?: StudentDirectSessionItem[];
  missedWords?: Array<{
    cardId: string;
    deckId: string;
    term: string;
    partOfSpeech: string | null;
    definition: string;
    missedCount: number;
    totalReviews: number;
    missRatePct: number;
  }>;
  questionTypeStats?: QuestionTypeStat[];
  dictationHistory?: Array<{
    id: string;
    title: string;
    completedSegments: number;
    totalSegments: number;
    bestAccuracy: number;
    attemptsCount: number;
    completed: boolean;
    updatedAt: string;
    href: string | null;
  }>;
  weeklyGoal?: {
    reviewGoal: number;
    daysGoal: number;
    reviews7d: number;
    activeDays7d: number;
  };
  profile: {
    id: string;
    name: string;
    email: string;
    role: string;
    avatarColor: string;
    avatarFileId: string | null;
    bio: string;
    targetBand?: number | null;
    joinedAt: string;
    classrooms: Array<{ id: string; title: string; studentCount?: number }>;
  };
  stats: {
    bestBand: string | null;
    completedMockExams: number;
    vocabMasteredCount: number;
    gradedExercisesCount: number;
  };
  staffStats?: {
    classroomsCount: number;
    studentsCount: number;
    pendingGradingCount: number;
    exercisesCount: number;
    testsCount: number;
    materialsCount: number;
    vocabDecksCount: number;
    totalUsersCount: number;
  };
  trajectory: Array<{
    label: string;
    overall?: number | null;
    listening?: number | null;
    reading?: number | null;
    writing?: number | null;
    speaking?: number | null;
  }>;
  radar: Array<{ skill: string; band: number }>;
  streakStats?: StreakStats;
  attempts: Array<{
    id: string;
    testTitle: string;
    startedAt: string;
    overallBand: number | null;
    status: string;
  }>;
  exercises: Array<{
    id: string;
    title: string;
    classroomTitle: string;
    status?: string;
    overallScore: number | null;
    maxScore: number | null;
    gradedAt: string | null;
  }>;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const targetBandId = useId();
  const fileRef = useRef<HTMLInputElement>(null);

  const [avatarFileId, setAvatarFileId] = useState<string | null>(profile.avatarFileId);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [displayName, setDisplayName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const [targetBand, setTargetBand] = useState<string>(
    profile.targetBand != null ? String(profile.targetBand) : "",
  );
  const [bioBusy, setBioBusy] = useState(false);
  const [teacherCode, setTeacherCode] = useState<string | null>(initialTeacherCode);
  const [regenBusy, setRegenBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(initialNowMs);
  const [attemptList, setAttemptList] = useState(attempts);
  const [exerciseList, setExerciseList] = useState(exercises);
  const [resetTarget, setResetTarget] = useState<{
    kind: "IELTS" | "EXERCISE";
    id: string;
    title: string;
  } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    setAttemptList(attempts);
  }, [attempts]);

  useEffect(() => {
    setExerciseList(exercises);
  }, [exercises]);

  async function confirmResetRecord() {
    if (!resetTarget) return;
    setResetBusy(true);
    setMessage(null);
    try {
      const endpoint =
        resetTarget.kind === "IELTS"
          ? `/api/ielts/attempts/${resetTarget.id}`
          : `/api/submissions/${resetTarget.id}`;
      const res = await fetch(endpoint, { method: "DELETE" });
      if (res.ok) {
        if (resetTarget.kind === "IELTS") {
          setAttemptList((prev) => prev.filter((a) => a.id !== resetTarget.id));
        } else {
          setExerciseList((prev) => prev.filter((ex) => ex.id !== resetTarget.id));
        }
        setResetTarget(null);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setMessage({ tone: "error", text: data.error ?? t.grading.resetAttemptError });
        setResetTarget(null);
      }
    } catch {
      setMessage({ tone: "error", text: t.grading.resetAttemptError });
      setResetTarget(null);
    } finally {
      setResetBusy(false);
    }
  }

  useEffect(() => {
    setAvatarFileId(profile.avatarFileId);
    setDisplayName(profile.name);
    setBio(profile.bio);
    setTargetBand(profile.targetBand != null ? String(profile.targetBand) : "");
  }, [profile.avatarFileId, profile.name, profile.bio, profile.targetBand]);

  useEffect(() => {
    setTeacherCode(initialTeacherCode);
  }, [initialTeacherCode]);

  useEffect(() => {
    setNowMs(Date.now());
  }, []);

  async function handleRegenerateTeacherCode() {
    if (regenBusy) return;
    setRegenBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/profile/teacher-code", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.teacherCode) {
        setTeacherCode(data.teacherCode);
        router.refresh();
      } else {
        setMessage({ tone: "error", text: data.error ?? t.profile.regenerateCodeError });
      }
    } catch {
      setMessage({ tone: "error", text: t.profile.regenerateCodeError });
    } finally {
      setRegenBusy(false);
    }
  }

  function resolveAvatarError(code?: string, status?: number): string {
    switch (code) {
      case "AVATAR_TOO_LARGE":
        return t.profile.avatarTooLarge;
      case "AVATAR_INVALID_TYPE":
      case "AVATAR_EMPTY":
        return t.profile.avatarInvalidType;
      case "RATE_LIMITED":
        return t.auth.errors.RATE_LIMITED;
      default:
        if (status === 413) return t.profile.avatarTooLarge;
        if (status === 429) return t.auth.errors.RATE_LIMITED;
        return t.profile.avatarUploadError;
    }
  }

  async function handleAvatarChange(file: File | null) {
    if (avatarBusy || !file) return;
    setMessage(null);
    if (!isAllowedAvatarFile(file.name, file.type)) {
      setMessage({ tone: "error", text: t.profile.avatarInvalidType });
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    setAvatarBusy(true);
    try {
      const optimized = await compressImageFile(file, { maxDim: 512, quality: 0.84 });
      if (optimized.file.size > AVATAR_MAX_BYTES) {
        setMessage({ tone: "error", text: t.profile.avatarTooLarge });
        return;
      }
      const fd = new FormData();
      fd.append("file", optimized.file);
      const res = await fetch("/api/profile/avatar", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ tone: "error", text: resolveAvatarError(data?.code, res.status) });
        return;
      }
      setAvatarFileId(data.avatarFileId);
      setMessage({ tone: "success", text: t.profile.avatarUpdated });
      router.refresh();
    } catch {
      setMessage({ tone: "error", text: t.profile.avatarUploadError });
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleRemoveAvatar() {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (res.ok) {
        setAvatarFileId(null);
        setMessage({ tone: "success", text: t.profile.avatarRemoved });
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setMessage({ tone: "error", text: data.error ?? t.profile.removeAvatarError });
      }
    } catch {
      setMessage({ tone: "error", text: t.profile.removeAvatarError });
    } finally {
      setAvatarBusy(false);
    }
  }

  function resolveProfileError(code?: string): string {
    switch (code) {
      case "INVALID_NAME":
        return t.profile.errorInvalidName;
      case "INVALID_INPUT":
        return t.profile.errorInvalidInput;
      case "UPDATE_FAILED":
      default:
        return t.profile.errorUpdateFailed;
    }
  }

  async function handleSaveBio(e: FormEvent) {
    e.preventDefault();
    if (bioBusy) return;
    const cleanedName = displayName.trim().replace(/\s+/g, " ");
    if (cleanedName.length < 2 || cleanedName.length > 80) {
      setMessage({ tone: "error", text: t.profile.nameRequiredError });
      return;
    }
    setBioBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanedName,
          bio,
          ...(!isStaff && hasIeltsAccess ? { targetBand: targetBand ? Number(targetBand) : null } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ tone: "error", text: resolveProfileError(data.code) });
        return;
      }
      if (typeof data.profile?.name === "string") {
        setDisplayName(data.profile.name);
      }
      setBio(data.profile.bio);
      if (data.profile.targetBand !== undefined) {
        setTargetBand(data.profile.targetBand != null ? String(data.profile.targetBand) : "");
      }
      setMessage({ tone: "success", text: t.profile.bioSaved });
      router.refresh();
    } catch {
      setMessage({ tone: "error", text: t.profile.errorUpdateFailed });
    } finally {
      setBioBusy(false);
    }
  }

  const isStaff = profile.role === "TEACHER" || profile.role === "ADMIN";
  const isAdminProfile = profile.role === "ADMIN";
  const roleLabel =
    profile.role === "STUDENT"
      ? hasIeltsAccess
        ? t.roles.ieltsStudent
        : t.roles.generalStudent
      : profile.role === "ADMIN" || profile.role === "TEACHER"
        ? t.roles[profile.role]
        : profile.role;

  const pageTitle = isOwner
    ? t.profile.myProfile
    : isAdminProfile
      ? t.profile.adminProfile
      : profile.role === "TEACHER"
        ? t.profile.teacherProfile
        : t.profile.studentProfile;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow={t.profile.eyebrow}
        title={pageTitle}
        subtitle={isOwner ? profile.email : `${profile.name} · ${profile.email}`}
        actions={
          isOwner ? (
            <ChangePasswordCard
              onSuccess={(text) => setMessage({ tone: "success", text })}
            />
          ) : undefined
        }
      />

      {message && <Alert variation={message.tone}>{message.text}</Alert>}

      {/* Identity & Bio Card */}
      <Card variation="outlined" padding="0">
        <div className="flex flex-col gap-5 p-4 sm:p-6 md:flex-row md:items-start md:gap-6">
          <div className="flex flex-col items-center gap-3 md:w-44 md:shrink-0">
            <UserAvatar
              name={displayName}
              avatarFileId={avatarFileId}
              avatarColor={profile.avatarColor}
              size="2xl"
              className="border-2 shadow-sm"
            />

            {isOwner && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 md:flex-col">
                <input
                  ref={fileRef}
                  type="file"
                  accept={AVATAR_ACCEPT_ATTR}
                  className="hidden"
                  onChange={(e) => handleAvatarChange(e.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileRef.current?.click()}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  {avatarBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  {avatarFileId ? t.profile.changePhoto : t.profile.uploadPhoto}
                </button>
                {avatarFileId && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={handleRemoveAvatar}
                    className="vibe-btn-ghost vibe-btn-sm hover:text-red-600 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {t.profile.removePhoto}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div className="text-center md:text-left">
              <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
                <Heading level={3} className="break-words text-lg font-extrabold sm:text-xl">
                  {displayName}
                </Heading>
                <Badge size="small" variation="info">
                  {roleLabel}
                </Badge>
                {viewerRole !== "STUDENT" && profile.role === "STUDENT" && nowMs != null && (
                  <Badge size="small" variation={isUserOnline(lastSeenAt, nowMs) ? "success" : undefined}>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isUserOnline(lastSeenAt, nowMs) ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                      />
                      {isUserOnline(lastSeenAt, nowMs)
                        ? t.common.online
                        : formatLastSeen(lastSeenAt, locale, nowMs)}
                    </span>
                  </Badge>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-vibe-sub md:justify-start">
                <span className="break-all">{profile.email}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.profile.joinedOn} {formatDateShort(profile.joinedAt, locale)}
                </span>
              </div>
              {profile.classrooms.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 md:justify-start">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.profile.enrolledIn}:
                  </span>
                  {profile.classrooms.map((cls) => (
                    <Link
                      key={cls.id}
                      href={`/classrooms/${cls.id}`}
                      className="inline-flex min-h-[40px] items-center sm:min-h-0"
                    >
                      <Badge size="small" className="cursor-pointer hover:opacity-80">
                        {cls.title}
                      </Badge>
                    </Link>
                  ))}
                </div>
              )}
              {!isStaff && assignedTeacherName && profile.classrooms.length === 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 md:justify-start">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.profile.assignedTeacher}:
                  </span>
                  <Badge size="small">{assignedTeacherName}</Badge>
                  <Badge size="small" variation="info">
                    {t.roles.oneOnOne}
                  </Badge>
                </div>
              )}
              {profile.role === "TEACHER" && (teacherCode || isOwner) && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 md:justify-start">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.profile.teacherCodeLabel}:
                  </span>
                  {teacherCode ? (
                    <CopyCodePill code={teacherCode} title={t.classrooms.copyCode} />
                  ) : (
                    <span className="text-xs text-vibe-dim">—</span>
                  )}
                  {isOwner && (
                    <button
                      type="button"
                      disabled={regenBusy}
                      onClick={handleRegenerateTeacherCode}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${regenBusy ? "animate-spin" : ""}`} />
                      {t.classrooms.regenerateCode}
                    </button>
                  )}
                </div>
              )}
            </div>

            {isOwner ? (
              <form onSubmit={handleSaveBio} className="space-y-3">
                <TextField
                  label={t.profile.displayNameLabel}
                  required
                  maxLength={80}
                  placeholder={t.profile.displayNamePlaceholder}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
                <TextAreaField
                  label={t.profile.bioLabel}
                  rows={3}
                  maxLength={BIO_MAX_LENGTH}
                  placeholder={isStaff ? t.profile.bioPlaceholderStaff : t.profile.bioPlaceholder}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
                {!isStaff && hasIeltsAccess && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    <label htmlFor={targetBandId} className="text-xs font-bold text-vibe-sub">
                      {t.profile.targetBandLabel}:
                    </label>
                    <select
                      id={targetBandId}
                      value={targetBand}
                      onChange={(e) => setTargetBand(e.target.value)}
                      className="vibe-select vibe-select-sm w-auto font-semibold"
                    >
                      <option value="">{t.profile.targetBandPlaceholder}</option>
                      {[4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((b) => (
                        <option key={b} value={String(b)}>
                          {t.reports.bandPrefix} {b.toFixed(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="small"
                    variation="primary"
                    isLoading={bioBusy}
                    className="w-full sm:w-auto"
                  >
                    {t.profile.saveBio}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 sm:p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.profile.aboutHeading}
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-sm text-vibe-ink">
                  {profile.bio.trim() || t.profile.noBioYet}
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* PRIVATE TEACHER NOTES (Teachers & Admins viewing a student only) */}
      {canManageNotes && !isStaff && (
        <StudentNotesCard studentId={profile.id} initialNotes={initialNotes} />
      )}

      {/* 1-ON-1 & CLASS SESSIONS + ATTENDANCE */}
      {!isStaff && (canManageNotes || initialSessions.length > 0) && (
        <StudentSessionsCard
          studentId={profile.id}
          studentName={profile.name}
          canManage={canManageNotes}
          initialSessions={initialSessions}
        />
      )}

      {/* TEACHER / ADMIN OVERVIEW */}
      {isStaff && staffStats ? (
        <div className="space-y-5 sm:space-y-6">
          <div>
            <Heading level={4} className="mb-3 font-extrabold">
              {isAdminProfile ? t.profile.platformOverview : t.profile.teachingOverview}
            </Heading>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {isAdminProfile && (
                <StatCard
                  label={t.profile.totalUsers}
                  value={staffStats.totalUsersCount}
                  icon={<Users className="h-5 w-5" />}
                />
              )}
              <StatCard
                label={isAdminProfile ? t.profile.activeClassrooms : t.profile.classroomsTaught}
                value={staffStats.classroomsCount}
                icon={<Users className="h-5 w-5" />}
                accentColor="var(--vibe-secondary, #0E7490)"
              />
              {!isAdminProfile && (
                <StatCard
                  label={t.profile.totalStudents}
                  value={staffStats.studentsCount}
                  icon={<Users className="h-5 w-5" />}
                />
              )}
              <StatCard
                label={t.profile.pendingGrading}
                value={staffStats.pendingGradingCount}
                icon={<ClipboardCheck className="h-5 w-5" />}
                accentColor="#D97706"
              />
              <StatCard
                label={t.profile.exercisesCreated}
                value={staffStats.exercisesCount}
                icon={<BookOpen className="h-5 w-5" />}
                accentColor="#059669"
              />
              <StatCard
                label={t.profile.testsCreated}
                value={staffStats.testsCount}
                icon={<Award className="h-5 w-5" />}
              />
              <StatCard
                label={t.profile.vocabDecks}
                value={staffStats.vocabDecksCount}
                icon={<Layers className="h-5 w-5" />}
                accentColor="#7C3AED"
              />
              <StatCard
                label={t.profile.materialsShared}
                value={staffStats.materialsCount}
                icon={<FolderOpen className="h-5 w-5" />}
                accentColor="var(--vibe-secondary, #0E7490)"
              />
            </div>
          </div>

          {(!isAdminProfile || profile.classrooms.length > 0 || viewerRole === "ADMIN") && (
            <Card variation="outlined" padding="0">
              <div className="p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <Heading level={5} className="font-bold">
                    {isAdminProfile && profile.classrooms.length === 0
                      ? t.profile.activeClassrooms
                      : t.profile.classroomsTaught}
                  </Heading>
                  {isAdminProfile && viewerRole === "ADMIN" && (
                    <Link
                      href="/admin?tab=classrooms"
                      className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
                    >
                      {t.profile.manageClassroomsInAdmin} →
                    </Link>
                  )}
                </div>
                {profile.classrooms.length === 0 ? (
                  isAdminProfile ? (
                    <Link
                      href="/admin?tab=classrooms"
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      {t.profile.manageClassroomsInAdmin} →
                    </Link>
                  ) : (
                    <p className="text-sm text-vibe-sub">{t.profile.noClassroomsYet}</p>
                  )
                ) : (
                  <div className="divide-y divide-vibe-border">
                    {profile.classrooms.map((cls) => (
                      <Link
                        key={cls.id}
                        href={`/classrooms/${cls.id}`}
                        className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/40"
                      >
                        <span className="min-w-0 flex-1 truncate text-sm font-bold text-vibe-ink">
                          {cls.title}
                        </span>
                        {cls.studentCount != null && (
                          <span className="shrink-0 font-tabular text-xs text-vibe-sub">
                            {cls.studentCount}{" "}
                            {cls.studentCount === 1 ? t.common.studentSingular : t.common.students}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      ) : (
        /* STUDENT OVERALL PROGRESS */
        <>
          <div>
            <Heading level={4} className="mb-3 font-extrabold">
              {t.profile.overallProgress}
            </Heading>
            {hasIeltsAccess && targetBand && (
              <Card variation="outlined" padding="0" className="mb-3 sm:mb-4">
                <div className="p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span>
                      {t.profile.targetBandLabel}: {t.reports.bandPrefix} {Number(targetBand).toFixed(1)}
                    </span>
                    <span className="font-tabular text-vibe-brand">
                      {stats.bestBand
                        ? Number(stats.bestBand) >= Number(targetBand)
                          ? t.profile.goalReached
                          : t.profile.goalGap.replace(
                              "{gap}",
                              (Number(targetBand) - Number(stats.bestBand)).toFixed(1),
                            )
                        : `—`}
                    </span>
                  </div>
                  {(() => {
                    const goalPct = stats.bestBand
                      ? Math.min(100, Math.round((Number(stats.bestBand) / Number(targetBand)) * 100))
                      : 0;
                    return (
                      <div
                        className="mt-2 h-2 overflow-hidden rounded-full bg-vibe-muted"
                        role="progressbar"
                        aria-valuenow={goalPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={t.profile.targetBandLabel}
                      >
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all"
                          style={{ width: `${goalPct}%` }}
                        />
                      </div>
                    );
                  })()}
                </div>
              </Card>
            )}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {hasIeltsAccess ? (
                <>
                  <StatCard
                    label={t.profile.bestOverallBand}
                    value={stats.bestBand ?? "—"}
                    icon={<Award className="h-5 w-5" />}
                  />
                  <StatCard
                    label={t.profile.mockExams}
                    value={stats.completedMockExams}
                    icon={<TrendingUp className="h-5 w-5" />}
                    accentColor="var(--vibe-secondary, #0E7490)"
                  />
                </>
              ) : (
                <>
                  <StatCard
                    label={t.profile.averageScore}
                    value={averageScorePct != null ? `${averageScorePct}%` : "—"}
                    icon={<CheckCircle2 className="h-5 w-5" />}
                  />
                  <StatCard
                    label={t.profile.currentStreak}
                    value={`${streakStats?.currentStreak ?? 0}${t.vocab.daysShort}`}
                    icon={<Flame className="h-5 w-5" />}
                    accentColor="#D97706"
                  />
                </>
              )}
              <StatCard
                label={t.profile.vocabMastered}
                value={stats.vocabMasteredCount}
                icon={<Layers className="h-5 w-5" />}
                accentColor="#7C3AED"
              />
              <StatCard
                label={t.profile.gradedExercises}
                value={stats.gradedExercisesCount}
                icon={<BookOpen className="h-5 w-5" />}
                accentColor="#059669"
              />
            </div>
          </div>

          {hasIeltsAccess && (
            <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
              <Card variation="outlined" padding="0" className="min-w-0 lg:col-span-2">
                <div className="p-4 sm:p-5">
                  <Heading level={5} className="mb-3 font-bold">
                    {t.profile.bandTrajectory}
                  </Heading>
                  <BandTrajectoryChart
                    data={trajectory}
                    emptyText={t.profile.noChartData}
                    labels={{
                      overall: t.landing.overall,
                      listening: t.ielts.skillListening,
                      reading: t.ielts.skillReading,
                      writing: t.ielts.skillWriting,
                      speaking: t.ielts.skillSpeaking,
                    }}
                  />
                </div>
              </Card>
              <Card variation="outlined" padding="0" className="min-w-0">
                <div className="p-4 sm:p-5">
                  <Heading level={5} className="mb-3 font-bold">
                    {t.profile.skillBalance}
                  </Heading>
                  <SkillRadarChart data={radar} />
                </div>
              </Card>
            </div>
          )}

          {weeklyGoal && (
            <WeeklyGoalCard
              reviewGoal={weeklyGoal.reviewGoal}
              daysGoal={weeklyGoal.daysGoal}
              reviews7d={weeklyGoal.reviews7d}
              activeDays7d={weeklyGoal.activeDays7d}
              editable={isOwner}
            />
          )}

          {streakStats && (
            <VocabActivityCard
              streakStats={streakStats}
              title={t.profile.vocabActivity}
              showIcon
            />
          )}

          {questionTypeStats.length > 0 && (
            <QuestionTypeBreakdownCard stats={questionTypeStats} />
          )}

          {dictationHistory.length > 0 && (
            <Card variation="outlined" padding="0">
              <div className="p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Heading level={5} className="font-bold">
                      {t.analytics.dictationHistoryTitle}
                    </Heading>
                    <p className="mt-0.5 text-xs text-vibe-sub">
                      {t.analytics.dictationHistorySub}
                    </p>
                  </div>
                  <Headphones className="h-5 w-5 shrink-0 text-vibe-secondary" />
                </div>
                <div className="divide-y divide-vibe-border">
                  {dictationHistory.map((d) => {
                    const inner = (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold text-vibe-ink">
                            {d.title}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-vibe-dim">
                            <span className="font-mono font-tabular">
                              {d.completedSegments}/{d.totalSegments}
                            </span>
                            <span>·</span>
                            <span className="font-tabular">
                              {d.attemptsCount} {t.analytics.dictationAttemptsUnit}
                            </span>
                            <span>·</span>
                            <span>{formatDateShort(d.updatedAt, locale)}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge
                            size="small"
                            variation={d.completed ? "success" : "info"}
                            className="shrink-0 whitespace-nowrap"
                          >
                            {d.completed
                              ? t.analytics.dictationCompletedTag
                              : t.analytics.dictationInProgressTag}
                          </Badge>
                          <span className="font-mono font-tabular text-sm font-extrabold text-vibe-brand">
                            {Math.round(d.bestAccuracy)}%
                          </span>
                        </div>
                      </div>
                    );
                    return d.href ? (
                      <Link
                        key={d.id}
                        href={d.href}
                        className="-mx-2 block rounded-lg px-2 py-2.5 transition hover:bg-vibe-muted/40"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div key={d.id} className="py-2.5">
                        {inner}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>
          )}

          {missedWords.length > 0 && (
            <Card variation="outlined" padding="0">
              <div className="p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Heading level={5} className="font-bold">
                      {t.vocab.mostMissedWords}
                    </Heading>
                    <p className="mt-0.5 text-xs text-vibe-sub">
                      {t.profile.studentMissedWordsSub}
                    </p>
                  </div>
                </div>
                <div className="divide-y divide-vibe-border">
                  {missedWords.map((w) => (
                    <Link
                      key={w.cardId}
                      href={
                        viewerRole === "STUDENT"
                          ? `/vocab/${w.deckId}/study?filter=hard`
                          : `/vocab/${w.deckId}`
                      }
                      className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition hover:bg-vibe-muted/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="truncate text-sm font-bold text-vibe-ink">{w.term}</span>
                          {w.partOfSpeech && (
                            <span className="text-[11px] text-vibe-dim">({w.partOfSpeech})</span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-vibe-sub">{w.definition}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono font-tabular text-xs font-extrabold text-rose-600 dark:text-rose-400">
                          {w.missRatePct}%
                        </div>
                        <div className="font-mono font-tabular text-[10px] text-vibe-dim">
                          {w.missedCount}/{w.totalReviews}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </Card>
          )}

          <div className={hasIeltsAccess ? "grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-2" : "grid grid-cols-1 gap-5 sm:gap-6"}>
            {hasIeltsAccess && (
              <Card variation="outlined" padding="0" className="min-w-0">
                <div className="p-4 sm:p-5">
                  <Heading level={5} className="mb-3 font-bold">
                    {t.profile.recentExams}
                  </Heading>
                  {attemptList.length === 0 ? (
                    <p className="text-sm text-vibe-sub">{t.profile.noExamsYet}</p>
                  ) : (
                    <div className="divide-y divide-vibe-border">
                      {attemptList.map((a) => (
                        <div
                          key={a.id}
                          className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/40"
                        >
                          <Link
                            href={
                              viewerRole !== "STUDENT" && a.status !== "IN_PROGRESS"
                                ? `/grading/ielts/${a.id}`
                                : viewerRole === "STUDENT" &&
                                    (a.status === "IN_PROGRESS" || a.status === "REVISION_REQUESTED")
                                  ? `/ielts/run/${a.id}`
                                  : `/ielts/attempts/${a.id}/report`
                            }
                            className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-bold text-vibe-ink">
                                {a.testTitle}
                              </div>
                              <div className="mt-0.5 text-xs text-vibe-sub">
                                {formatDateShort(a.startedAt, locale)}
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                              <BandBadge
                                band={
                                  viewerRole === "STUDENT" && a.status !== "GRADED"
                                    ? null
                                    : a.overallBand
                                }
                                label={t.landing.overall}
                              />
                              <StatusBadge status={a.status} />
                            </div>
                          </Link>
                          {viewerRole !== "STUDENT" && (
                            <button
                              type="button"
                              onClick={() =>
                                setResetTarget({ kind: "IELTS", id: a.id, title: a.testTitle })
                              }
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                              title={t.grading.resetAttemptBtn}
                              aria-label={t.grading.resetAttemptBtn}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </Card>
            )}

            <Card variation="outlined" padding="0" className="min-w-0">
              <div className="p-4 sm:p-5">
                <Heading level={5} className="mb-3 font-bold">
                  {t.profile.recentExercises}
                </Heading>
                {exerciseList.length === 0 ? (
                  <p className="text-sm text-vibe-sub">{t.profile.noExercisesYet}</p>
                ) : (
                  <div className="divide-y divide-vibe-border">
                    {exerciseList.map((ex) => (
                      <div
                        key={ex.id}
                        className="-mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-3 transition hover:bg-vibe-muted/40"
                      >
                        <Link
                          href={
                            viewerRole !== "STUDENT"
                              ? `/grading/exercise/${ex.id}`
                              : `/submissions/${ex.id}`
                          }
                          className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 sm:flex-nowrap sm:gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-bold text-vibe-ink">{ex.title}</div>
                            <div className="mt-0.5 truncate text-xs text-vibe-sub">
                              {ex.classroomTitle}
                              {ex.gradedAt ? ` · ${formatDateShort(ex.gradedAt, locale)}` : ""}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            {ex.overallScore != null &&
                            !(viewerRole === "STUDENT" && ex.status !== "GRADED") ? (
                              <span className="font-mono font-tabular text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                                {ex.overallScore}/{ex.maxScore ?? "—"}
                              </span>
                            ) : ex.status ? (
                              <StatusBadge status={ex.status} />
                            ) : (
                              <span className="font-mono font-tabular text-sm font-extrabold text-vibe-dim">—</span>
                            )}
                          </div>
                        </Link>
                        {viewerRole !== "STUDENT" && (
                          <button
                            type="button"
                            onClick={() =>
                              setResetTarget({ kind: "EXERCISE", id: ex.id, title: ex.title })
                            }
                            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                            title={t.grading.resetAttemptBtn}
                            aria-label={t.grading.resetAttemptBtn}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        onConfirm={confirmResetRecord}
        title={t.grading.resetAttemptConfirmTitle}
        subtitle={resetTarget?.title ?? ""}
        body={t.grading.resetAttemptConfirmBody}
        confirmLabel={t.grading.resetAttemptBtn}
        busy={resetBusy}
      />
    </div>
  );
}
