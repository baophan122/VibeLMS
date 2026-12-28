"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Heading, TextAreaField } from "@aws-amplify/ui-react";
import {
  Award,
  BookOpen,
  Camera,
  ClipboardCheck,
  Flame,
  FolderOpen,
  Layers,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { BandBadge, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { BandTrajectoryChart, SkillRadarChart } from "@/components/charts/AnalyticsCharts";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  AVATAR_ACCEPT_ATTR,
  AVATAR_MAX_BYTES,
  BIO_MAX_LENGTH,
  isAllowedAvatarFile,
} from "@/lib/auth/profile-access";
import { formatDateShort, getInitials } from "@/lib/utils";
import type { StreakStats } from "@/lib/vocab/streak";

export function ProfileClient({
  isOwner,
  viewerRole,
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
    overallScore: number | null;
    maxScore: number | null;
    gradedAt: string | null;
  }>;
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const fileRef = useRef<HTMLInputElement>(null);

  const [avatarFileId, setAvatarFileId] = useState<string | null>(profile.avatarFileId);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [bio, setBio] = useState(profile.bio);
  const [targetBand, setTargetBand] = useState<string>(
    profile.targetBand != null ? String(profile.targetBand) : "",
  );
  const [bioBusy, setBioBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function handleAvatarChange(file: File | null) {
    if (!file) return;
    setMessage(null);
    if (file.size > AVATAR_MAX_BYTES) {
      setMessage({ tone: "error", text: t.profile.avatarTooLarge });
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (!isAllowedAvatarFile(file.name, file.type)) {
      setMessage({ tone: "error", text: t.profile.avatarInvalidType });
      if (fileRef.current) fileRef.current.value = "";
      return;
    }

    setAvatarBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/profile/avatar", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ tone: "error", text: data.error ?? t.profile.avatarInvalidType });
        return;
      }
      setAvatarFileId(data.avatarFileId);
      setMessage({ tone: "success", text: t.profile.avatarUpdated });
      router.refresh();
    } finally {
      setAvatarBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleRemoveAvatar() {
    setAvatarBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (res.ok) {
        setAvatarFileId(null);
        setMessage({ tone: "success", text: t.profile.avatarRemoved });
        router.refresh();
      }
    } finally {
      setAvatarBusy(false);
    }
  }

  async function handleSaveBio(e: FormEvent) {
    e.preventDefault();
    setBioBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bio,
          ...(isStaff ? {} : { targetBand: targetBand ? Number(targetBand) : null }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ tone: "error", text: data.error ?? t.profile.bioLabel });
        return;
      }
      setBio(data.profile.bio);
      if (data.profile.targetBand !== undefined) {
        setTargetBand(data.profile.targetBand != null ? String(data.profile.targetBand) : "");
      }
      setMessage({ tone: "success", text: t.profile.bioSaved });
      router.refresh();
    } finally {
      setBioBusy(false);
    }
  }

  const isStaff = profile.role === "TEACHER" || profile.role === "ADMIN";
  const isAdminProfile = profile.role === "ADMIN";
  const roleLabel =
    profile.role === "ADMIN" || profile.role === "TEACHER" || profile.role === "STUDENT"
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
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.profile.eyebrow}
        title={pageTitle}
        subtitle={isOwner ? profile.email : `${profile.name} · ${profile.email}`}
      />

      {message && <Alert variation={message.tone}>{message.text}</Alert>}

      {/* Identity & Bio Card */}
      <Card variation="outlined" padding="1.5rem">
        <div className="flex flex-col gap-6 md:flex-row md:items-start">
          <div className="flex flex-col items-center gap-3 md:w-44 md:shrink-0">
            <div className="relative h-24 w-24 overflow-hidden rounded-full border-2 border-vibe-border shadow-sm">
              {avatarFileId ? (
                <img
                  src={`/api/files/${avatarFileId}`}
                  alt={profile.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className="flex h-full w-full items-center justify-center text-2xl font-extrabold text-white"
                  style={{ backgroundColor: profile.avatarColor }}
                >
                  {getInitials(profile.name)}
                </div>
              )}
            </div>

            {isOwner && (
              <div className="flex flex-col items-center gap-1.5">
                <input
                  ref={fileRef}
                  type="file"
                  accept={AVATAR_ACCEPT_ATTR}
                  className="hidden"
                  onChange={(e) => handleAvatarChange(e.target.files?.[0] ?? null)}
                />
                <Button
                  size="small"
                  isLoading={avatarBusy}
                  onClick={() => fileRef.current?.click()}
                >
                  <Camera className="mr-1.5 h-3.5 w-3.5" />
                  {avatarFileId ? t.profile.changePhoto : t.profile.uploadPhoto}
                </Button>
                {avatarFileId && (
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={handleRemoveAvatar}
                    className="inline-flex min-h-[38px] items-center gap-1 px-2 text-[11px] font-semibold text-vibe-dim hover:text-red-600 sm:min-h-0 sm:px-0"
                  >
                    <Trash2 className="h-3 w-3" /> {t.profile.removePhoto}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Heading level={3} className="font-extrabold">
                  {profile.name}
                </Heading>
                <Badge size="small" variation="info">
                  {roleLabel}
                </Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-vibe-sub">
                <span className="break-all">{profile.email}</span>
                <span>·</span>
                <span>
                  {t.profile.joinedOn} {formatDateShort(profile.joinedAt, locale)}
                </span>
              </div>
              {profile.classrooms.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                    {t.profile.enrolledIn}:
                  </span>
                  {profile.classrooms.map((cls) => (
                    <Link key={cls.id} href={`/classrooms/${cls.id}`}>
                      <Badge size="small" className="cursor-pointer hover:opacity-80">
                        {cls.title}
                      </Badge>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {isOwner ? (
              <form onSubmit={handleSaveBio} className="space-y-2">
                <TextAreaField
                  label={t.profile.bioLabel}
                  rows={3}
                  maxLength={BIO_MAX_LENGTH}
                  placeholder={isStaff ? t.profile.bioPlaceholderStaff : t.profile.bioPlaceholder}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
                {!isStaff && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="text-xs font-bold text-vibe-sub">
                      {t.profile.targetBandLabel}:
                    </label>
                    <select
                      value={targetBand}
                      onChange={(e) => setTargetBand(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-xs font-semibold text-vibe-ink sm:min-h-0"
                    >
                      <option value="">{t.profile.targetBandPlaceholder}</option>
                      {[5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((b) => (
                        <option key={b} value={String(b)}>
                          Band {b.toFixed(1)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex justify-end">
                  <Button type="submit" size="small" variation="primary" isLoading={bioBusy}>
                    {t.profile.saveBio}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                  {t.profile.bioLabel}
                </div>
                <p className="mt-1 whitespace-pre-line text-sm text-vibe-ink">
                  {profile.bio.trim() || t.profile.noBioYet}
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* TEACHER / ADMIN OVERVIEW */}
      {isStaff && staffStats ? (
        <div className="space-y-6">
          <div>
            <Heading level={4} className="mb-3 font-extrabold">
              {isAdminProfile ? t.profile.platformOverview : t.profile.teachingOverview}
            </Heading>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                accentColor="#0E7490"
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
                accentColor="#0E7490"
              />
            </div>
          </div>

          <Card variation="outlined" padding="1.25rem">
            <Heading level={5} className="mb-3 font-bold">
              {t.profile.classroomsTaught}
            </Heading>
            {profile.classrooms.length === 0 ? (
              <p className="text-sm text-vibe-sub">{t.profile.noClassroomsYet}</p>
            ) : (
              <div className="divide-y divide-vibe-border">
                {profile.classrooms.map((cls) => (
                  <Link
                    key={cls.id}
                    href={`/classrooms/${cls.id}`}
                    className="flex items-center justify-between gap-3 py-3 hover:bg-vibe-muted/40"
                  >
                    <span className="truncate text-sm font-bold text-vibe-ink">{cls.title}</span>
                    {cls.studentCount != null && (
                      <span className="shrink-0 font-mono text-xs text-vibe-sub">
                        {cls.studentCount} {t.common.students}
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : (
        /* STUDENT OVERALL PROGRESS */
        <>
          <div>
            <Heading level={4} className="mb-3 font-extrabold">
              {t.profile.overallProgress}
            </Heading>
            {targetBand && (
              <Card variation="outlined" padding="1rem" className="mb-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <span>
                    {t.profile.targetBandLabel}: Band {Number(targetBand).toFixed(1)}
                  </span>
                  <span className="font-mono text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
                    {stats.bestBand
                      ? Number(stats.bestBand) >= Number(targetBand)
                        ? t.profile.goalReached
                        : `${(Number(targetBand) - Number(stats.bestBand)).toFixed(1)} ${t.profile.goalGap}`
                      : `—`}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-vibe-muted">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{
                      width: `${stats.bestBand ? Math.min(100, Math.round((Number(stats.bestBand) / Number(targetBand)) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </Card>
            )}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label={t.profile.bestOverallBand}
                value={stats.bestBand ?? "—"}
                icon={<Award className="h-5 w-5" />}
              />
              <StatCard
                label={t.profile.mockExams}
                value={stats.completedMockExams}
                icon={<TrendingUp className="h-5 w-5" />}
                accentColor="#0E7490"
              />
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

          <div className="grid gap-6 lg:grid-cols-3">
            <Card variation="outlined" padding="1.25rem" className="lg:col-span-2">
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
            </Card>
            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-3 font-bold">
                {t.profile.skillBalance}
              </Heading>
              <SkillRadarChart data={radar} />
            </Card>
          </div>

          {streakStats && (
            <Card variation="outlined" padding="1.25rem">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Heading level={5} className="flex items-center gap-2 font-bold">
                    <Flame className="h-4 w-4 text-amber-500" />
                    {t.profile.vocabActivity}
                  </Heading>
                  <div className="mt-0.5 text-xs text-vibe-dim">
                    {streakStats.totalReviews} {t.vocab.totalReviewsLabel} ·{" "}
                    <strong className="text-vibe-ink">{streakStats.currentStreak}</strong>{" "}
                    {t.vocab.currentStreak} · {t.vocab.bestStreak}{" "}
                    <strong className="text-vibe-ink">
                      {streakStats.longestStreak}
                      {t.vocab.daysShort}
                    </strong>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-[10px] font-semibold text-vibe-dim">
                  <span>{t.vocab.less}</span>
                  <span className="h-3 w-3 rounded-xs bg-vibe-muted" />
                  <span className="h-3 w-3 rounded-xs bg-emerald-200 dark:bg-emerald-900" />
                  <span className="h-3 w-3 rounded-xs bg-emerald-400 dark:bg-emerald-700" />
                  <span className="h-3 w-3 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
                  <span className="h-3 w-3 rounded-xs bg-emerald-800 dark:bg-emerald-300" />
                  <span>{t.vocab.more}</span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
                  {streakStats.heatmap.map((day) => {
                    const bg =
                      day.level === 0
                        ? "bg-vibe-muted"
                        : day.level === 1
                          ? "bg-emerald-200 dark:bg-emerald-900"
                          : day.level === 2
                            ? "bg-emerald-400 dark:bg-emerald-700"
                            : day.level === 3
                              ? "bg-emerald-600 dark:bg-emerald-500"
                              : "bg-emerald-800 dark:bg-emerald-300";
                    return (
                      <span
                        key={day.dateKey}
                        aria-label={`${day.dateKey}: ${day.count} ${t.vocab.reviewUnit}`}
                        title={`${day.dateKey}: ${day.count} ${t.vocab.reviewUnit}`}
                        className={`h-3 w-3 rounded-[2px] ${bg}`}
                      />
                    );
                  })}
                </div>
              </div>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-3 font-bold">
                {t.profile.recentExams}
              </Heading>
              {attempts.length === 0 ? (
                <p className="text-sm text-vibe-sub">{t.profile.noExamsYet}</p>
              ) : (
                <div className="divide-y divide-vibe-border">
                  {attempts.map((a) => (
                    <Link
                      key={a.id}
                      href={
                        viewerRole !== "STUDENT" && a.status !== "IN_PROGRESS"
                          ? `/grading/ielts/${a.id}`
                          : `/ielts/attempts/${a.id}/report`
                      }
                      className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-vibe-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold">{a.testTitle}</div>
                        <div className="text-xs text-vibe-sub">{formatDateShort(a.startedAt, locale)}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <BandBadge band={a.overallBand} label={t.landing.overall} />
                        <StatusBadge status={a.status} />
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </Card>

            <Card variation="outlined" padding="1.25rem">
              <Heading level={5} className="mb-3 font-bold">
                {t.profile.recentExercises}
              </Heading>
              {exercises.length === 0 ? (
                <p className="text-sm text-vibe-sub">{t.profile.noExercisesYet}</p>
              ) : (
                <div className="divide-y divide-vibe-border">
                  {exercises.map((ex) => (
                    <Link
                      key={ex.id}
                      href={
                        viewerRole !== "STUDENT"
                          ? `/grading/exercise/${ex.id}`
                          : `/submissions/${ex.id}`
                      }
                      className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-vibe-muted/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold">{ex.title}</div>
                        <div className="text-xs text-vibe-sub">
                          {ex.classroomTitle}
                          {ex.gradedAt ? ` · ${formatDateShort(ex.gradedAt, locale)}` : ""}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                        {ex.overallScore != null ? `${ex.overallScore}/${ex.maxScore ?? "—"}` : "—"}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
