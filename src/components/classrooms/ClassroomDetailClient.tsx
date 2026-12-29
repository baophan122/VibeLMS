"use client";

import { useEffect, useState, type FormEvent } from "react";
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
  Text,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  Award,
  BookOpen,
  Calendar,
  Copy,
  Check,
  Megaphone,
  MessageSquare,
  Pin,
  Plus,
  Trash2,
  Users,
  BarChart3,
  Settings,
  QrCode,
  Video,
  ExternalLink,
  Clock,
} from "lucide-react";
import { ModalDialog, SkillBadge, StatusBadge } from "@/components/ui";
import { ClassroomQrModal } from "./ClassroomQrModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateShort } from "@/lib/utils";

interface AnnouncementCommentItem {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  authorRole: string;
}

interface ClassroomDetailProps {
  classroom: {
    id: string;
    title: string;
    description: string;
    levelLabel: string;
    accentColor: string;
    joinCode: string;
    joinEnabled: boolean;
    isIeltsClass?: boolean;
    teacherName: string;
    memberCount: number;
  };
  isTeacher: boolean;
  currentUserId?: string;
  announcements: Array<{
    id: string;
    title: string;
    body: string;
    pinned: boolean;
    createdAt: string;
    authorName: string;
    comments?: AnnouncementCommentItem[];
  }>;
  assignments: Array<{
    id: string;
    title: string;
    dueAt: string | null;
    exerciseId: string;
    skill: string;
    maxAttempts?: number;
    attemptsUsed?: number;
    submittedCount: number;
    mySubmission: { id: string; status: string; overallScore: number | null; maxScore: number | null } | null;
  }>;
  ieltsAssignments: Array<{
    id: string;
    title: string;
    testId: string;
    module: string;
    dueAt: string | null;
    allowExam: boolean;
    allowPractice: boolean;
    attemptCount: number;
  }>;
  upcomingSessions?: Array<{
    id: string;
    title: string;
    startsAt: string;
    endsAt: string;
    meetingUrl: string | null;
    location: string;
  }>;
  availableExercises: Array<{ id: string; title: string; skill: string }>;
  availableTests: Array<{ id: string; title: string; module: string }>;
}

export function ClassroomDetailClient({
  classroom,
  isTeacher,
  currentUserId,
  announcements: initialAnnouncements,
  assignments,
  ieltsAssignments,
  upcomingSessions = [],
  availableExercises,
  availableTests,
}: ClassroomDetailProps) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    setAnnouncements(initialAnnouncements);
  }, [initialAnnouncements]);

  useEffect(() => {
    setMounted(true);
  }, []);

  async function postReply(announcementId: string) {
    const body = (replyDrafts[announcementId] ?? "").trim();
    if (!body) return;
    setReplyBusyId(announcementId);
    setStreamError(null);
    try {
      const res = await fetch(
        `/api/classrooms/${classroom.id}/announcements/${announcementId}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === announcementId
              ? { ...a, comments: [...(a.comments ?? []), data.comment] }
              : a,
          ),
        );
        setReplyDrafts((prev) => ({ ...prev, [announcementId]: "" }));
      } else {
        setStreamError(data.error ?? t.classrooms.postReplyError);
      }
    } catch {
      setStreamError(t.classrooms.postReplyError);
    } finally {
      setReplyBusyId(null);
    }
  }

  async function deleteReply(announcementId: string, commentId: string) {
    setStreamError(null);
    try {
      const res = await fetch(
        `/api/classrooms/${classroom.id}/announcements/${announcementId}/comments?commentId=${commentId}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === announcementId
              ? { ...a, comments: (a.comments ?? []).filter((c) => c.id !== commentId) }
              : a,
          ),
        );
      } else {
        const data = await res.json().catch(() => ({}));
        setStreamError(data.error ?? t.classrooms.deleteReplyError);
      }
    } catch {
      setStreamError(t.classrooms.deleteReplyError);
    }
  }
  const [qrOpen, setQrOpen] = useState(false);

  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [posting, setPosting] = useState(false);

  const [assignExOpen, setAssignExOpen] = useState(false);
  const [selectedExId, setSelectedExId] = useState(availableExercises[0]?.id ?? "");
  const [assignTitle, setAssignTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [assignBusy, setAssignBusy] = useState(false);

  const [assignTestOpen, setAssignTestOpen] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState(availableTests[0]?.id ?? "");
  const [testOpenAt, setTestOpenAt] = useState("");
  const [testDueAt, setTestDueAt] = useState("");
  const [lockSections, setLockSections] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function copyCode() {
    try {
      await navigator.clipboard?.writeText(classroom.joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

  async function postAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setPosting(true);
    setStreamError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}/announcements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: annTitle, body: annBody }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.announcement) {
        setAnnouncements((prev) => [
          {
            id: data.announcement.id,
            title: data.announcement.title,
            body: data.announcement.body,
            pinned: data.announcement.pinned,
            createdAt: data.announcement.createdAt,
            authorName: data.announcement.author.name,
            comments: [],
          },
          ...prev,
        ]);
        setAnnTitle("");
        setAnnBody("");
      } else {
        setStreamError(data.error ?? t.classrooms.postAnnouncementError);
      }
    } catch {
      setStreamError(t.classrooms.postAnnouncementError);
    } finally {
      setPosting(false);
    }
  }

  async function handleAssignExercise(e: FormEvent) {
    e.preventDefault();
    if (!selectedExId) return;
    setAssignBusy(true);
    setErr(null);
    try {
      const dueAtIso = dueAt
        ? dueAt.includes("T")
          ? new Date(dueAt).toISOString()
          : new Date(`${dueAt}T23:59:59`).toISOString()
        : null;
      const res = await fetch(`/api/exercises/${selectedExId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId: classroom.id,
          title: assignTitle.trim() || undefined,
          dueAt: dueAtIso,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setErr(data.error ?? t.classrooms.unableEnrollError);
        return;
      }
      setAssignExOpen(false);
      setAssignTitle("");
      setDueAt("");
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleAssignTest(e: FormEvent) {
    e.preventDefault();
    if (!selectedTestId) return;
    setAssignBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/ielts/tests/${selectedTestId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId: classroom.id,
          openAt: testOpenAt || null,
          dueAt: testDueAt || null,
          allowExam: true,
          allowPractice: true,
          lockSections,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error ?? t.classrooms.unableEnrollError);
        return;
      }
      setAssignTestOpen(false);
      setTestOpenAt("");
      setTestDueAt("");
      setLockSections(false);
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <div>
      {/* Hero Banner */}
      <Card variation="outlined" padding="0" className="mb-6 overflow-hidden">
        <div className="h-3 w-full" style={{ backgroundColor: classroom.accentColor }} />
        <div className="flex flex-col gap-4 p-4 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge size="small" variation="info">
                {classroom.levelLabel}
              </Badge>
              <span className="text-xs font-semibold text-vibe-sub">
                {t.classrooms.instructorLabel}: {classroom.teacherName} · {classroom.memberCount} {t.common.students}
              </span>
            </div>
            <Heading level={2} className="text-2xl font-extrabold">
              {classroom.title}
            </Heading>
            {classroom.description && (
              <Text variation="secondary" fontSize="0.88rem" marginTop="0.35rem" className="block max-w-2xl">
                {classroom.description}
              </Text>
            )}
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-2 lg:shrink-0">
            {isTeacher && (
              <>
                <button
                  type="button"
                  onClick={copyCode}
                  className="inline-flex min-h-[2.5rem] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-bold text-vibe-ink transition hover:border-[var(--vibe-primary,#1D4E89)] sm:min-h-[2.125rem]"
                  title={t.classrooms.copyJoinCodeTitle}
                >
                  <span className="text-vibe-sub">{t.classrooms.joinCode}:</span>
                  <span className="font-mono text-sm tracking-wider text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
                    {classroom.joinCode}
                  </span>
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <a
                  href={`/api/classrooms/${classroom.id}/export`}
                  className="vibe-btn-secondary min-h-[2.5rem] px-3 py-1.5 text-xs sm:min-h-[2.125rem]"
                >
                  {t.classrooms.csvExport}
                </a>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="vibe-btn-primary min-h-[2.5rem] px-3 py-1.5 text-xs sm:min-h-[2.125rem]"
                  title={t.classrooms.qrModalSub}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  {t.classrooms.qrCode}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Sub-nav */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-vibe-border bg-vibe-canvas px-3 py-2 text-sm font-semibold sm:flex-wrap sm:px-4">
          <Link
            href={`/classrooms/${classroom.id}`}
            className="inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-lg bg-vibe-surface px-3 py-1.5 text-[#1D4E89] shadow-xs dark:text-[#60A5FA] sm:min-h-0"
          >
            {t.classrooms.streamAndWork}
          </Link>
          <Link
            href={`/classrooms/${classroom.id}/calendar`}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink sm:min-h-0"
          >
            <Calendar className="h-3.5 w-3.5" /> {t.classrooms.calendar}
          </Link>
          {isTeacher && (
            <>
              <Link
                href={`/classrooms/${classroom.id}/students`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink sm:min-h-0"
              >
                <Users className="h-3.5 w-3.5" /> {t.classrooms.studentsNav}
              </Link>
              <Link
                href={`/classrooms/${classroom.id}/analytics`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink sm:min-h-0"
              >
                <BarChart3 className="h-3.5 w-3.5" /> {t.classrooms.analytics}
              </Link>
              <Link
                href={`/classrooms/${classroom.id}/settings`}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink sm:min-h-0"
              >
                <Settings className="h-3.5 w-3.5" /> {t.classrooms.settings}
              </Link>
            </>
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Stream Column */}
        <div className="space-y-5 lg:col-span-2">
          {streamError && (
            <Alert variation="error" isDismissible onDismiss={() => setStreamError(null)}>
              {streamError}
            </Alert>
          )}
          {isTeacher && (
            <Card variation="outlined" padding="1.25rem">
              <form onSubmit={postAnnouncement}>
                <Flex direction="column" gap="0.75rem">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-vibe-sub">
                    <Megaphone className="h-4 w-4 text-[#1D4E89]" />
                    {t.classrooms.postAnnouncement}
                  </div>
                  <TextField
                    label={t.classrooms.announcementTitlePh}
                    labelHidden
                    placeholder={t.classrooms.announcementTitlePh}
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                  />
                  <TextAreaField
                    label={t.classrooms.announcementBodyPh}
                    labelHidden
                    rows={2}
                    placeholder={t.classrooms.announcementBodyPh}
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <Button type="submit" variation="primary" size="small" isLoading={posting}>
                      {t.classrooms.postToStream}
                    </Button>
                  </div>
                </Flex>
              </form>
            </Card>
          )}

          <div className="space-y-3">
            {announcements.map((a) => (
              <Card key={a.id} variation="outlined" padding="1.25rem">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {a.pinned && <Pin className="h-3.5 w-3.5 text-[#0E7490]" />}
                    <span className="text-sm font-bold text-vibe-ink">{a.title}</span>
                  </div>
                  <span className="text-[11px] text-vibe-dim">{formatDateShort(a.createdAt, locale)}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-vibe-sub">
                  {a.body}
                </p>
                <div className="mt-3 text-[11px] font-semibold text-vibe-dim">
                  {t.classrooms.postedBy} {a.authorName}
                </div>

                {/* Comment Thread */}
                <div className="mt-3 space-y-2 border-t border-vibe-border pt-3">
                  {(a.comments ?? []).length > 0 && (
                    <div className="space-y-1.5">
                      {(a.comments ?? []).map((c) => (
                        <div
                          key={c.id}
                          className="flex items-start justify-between gap-2 rounded-lg bg-vibe-canvas px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-bold text-vibe-ink">{c.authorName}</span>
                            <span className="ml-1.5 text-[10px] text-vibe-dim">
                              {formatDateShort(c.createdAt, locale)}
                            </span>
                            <p className="mt-0.5 break-words text-vibe-sub">{c.body}</p>
                          </div>
                          {(isTeacher || currentUserId === c.authorId) && (
                            <button
                              type="button"
                              onClick={() => deleteReply(a.id, c.id)}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-vibe-dim hover:bg-vibe-muted hover:text-red-600"
                              aria-label={t.classrooms.deleteReplyLabel}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={t.classrooms.addCommentPlaceholder}
                      value={replyDrafts[a.id] ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          postReply(a.id);
                        }
                      }}
                      className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0"
                    />
                    <Button
                      size="small"
                      isDisabled={!(replyDrafts[a.id] ?? "").trim() || replyBusyId === a.id}
                      onClick={() => postReply(a.id)}
                    >
                      <MessageSquare className="mr-1 h-3 w-3" /> {t.classrooms.postComment}
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>

        {/* Assigned Work Column */}
        <div className="space-y-5">
          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Calendar className="h-4 w-4 text-emerald-600" />
                {t.classrooms.upcomingClasses}
              </div>
              <Link
                href={`/classrooms/${classroom.id}/calendar`}
                className="text-xs font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
              >
                {t.classrooms.viewFullSchedule}
              </Link>
            </div>
            {upcomingSessions.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                {t.classrooms.noSessionsYet}
              </Text>
            ) : (
              <div className="space-y-2.5">
                {upcomingSessions.map((s) => {
                  const tag = locale === "vi" ? "vi-VN" : "en-US";
                  const timeFmt = new Intl.DateTimeFormat(tag, {
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                    ...(!mounted ? { timeZone: "UTC" } : {}),
                  });
                  return (
                    <div
                      key={s.id}
                      className="rounded-lg border border-vibe-border bg-vibe-canvas p-3"
                    >
                      <div className="break-words text-sm font-bold text-vibe-ink">{s.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-xs text-vibe-sub">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {formatDateShort(s.startsAt, locale, mounted ? null : "UTC")} ·{" "}
                          {timeFmt.format(new Date(s.startsAt))} –{" "}
                          {timeFmt.format(new Date(s.endsAt))}
                        </span>
                      </div>
                      {s.location && (
                        <div className="mt-1 text-xs text-vibe-sub">{s.location}</div>
                      )}
                      {s.meetingUrl && (
                        <a
                          href={s.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="vibe-btn-primary mt-2.5 inline-flex min-h-[34px] items-center gap-1.5 px-3 py-1 text-xs"
                        >
                          <Video className="h-3.5 w-3.5" />
                          {t.classrooms.joinMeeting}
                          <ExternalLink className="h-3 w-3 opacity-80" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <BookOpen className="h-4 w-4 text-[#1D4E89]" />
                {t.classrooms.exercisesLabel}
              </div>
              {isTeacher && (
                <Button
                  size="small"
                  variation="link"
                  onClick={() => {
                    setErr(null);
                    setAssignExOpen(true);
                  }}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> {t.classrooms.assignBtn}
                </Button>
              )}
            </div>
            {assignments.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                {t.classrooms.noExercisesAssigned}
              </Text>
            ) : (
              <div className="space-y-2.5">
                {assignments.map((a) => {
                  const href = isTeacher
                    ? `/grading`
                    : a.mySubmission && ["GRADED", "SUBMITTED", "IN_REVIEW"].includes(a.mySubmission.status)
                      ? `/submissions/${a.mySubmission.id}`
                      : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`;
                  const canRetake =
                    !isTeacher &&
                    a.mySubmission?.status === "GRADED" &&
                    (a.maxAttempts ?? 1) > (a.attemptsUsed ?? 1);
                  return (
                    <div
                      key={a.id}
                      className="rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[var(--vibe-primary,#1D4E89)]"
                    >
                      <Link href={href} className="block">
                        <div className="flex items-start justify-between gap-2">
                          <span className="min-w-0 break-words text-sm font-bold text-vibe-ink">{a.title}</span>
                          <SkillBadge skill={a.skill} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-sub">
                          <span>{t.classrooms.duePrefix} {formatDateShort(a.dueAt, locale)}</span>
                          {isTeacher ? (
                            <span className="font-mono font-semibold">{a.submittedCount} {t.classrooms.submittedUnit}</span>
                          ) : a.mySubmission ? (
                            <StatusBadge status={a.mySubmission.status} />
                          ) : (
                            <span className="font-semibold text-[var(--vibe-primary,#1D4E89)] dark:text-[#60A5FA]">{t.classrooms.startArrow}</span>
                          )}
                        </div>
                      </Link>
                      {canRetake && (
                        <div className="mt-2 flex justify-end border-t border-vibe-border/70 pt-2">
                          <Link
                            href={`/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`}
                            className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#60A5FA]"
                          >
                            {t.exercises.newAttemptAction ?? "New Attempt"} ({a.attemptsUsed}/{a.maxAttempts}) →
                          </Link>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {(classroom.isIeltsClass || ieltsAssignments.length > 0) && (
          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Award className="h-4 w-4 text-[#0E7490]" />
                {t.classrooms.ieltsMockTests}
              </div>
              {isTeacher && classroom.isIeltsClass && (
                <Button
                  size="small"
                  variation="link"
                  onClick={() => {
                    setErr(null);
                    setAssignTestOpen(true);
                  }}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> {t.classrooms.assignBtn}
                </Button>
              )}
            </div>
            {ieltsAssignments.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                {t.classrooms.noMockTestsAssigned}
              </Text>
            ) : (
              <div className="space-y-2.5">
                {ieltsAssignments.map((ia) => (
                  <Link
                    key={ia.id}
                    href={`/ielts/${ia.testId}?assignmentId=${ia.id}`}
                    className="block rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[#0E7490]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-words text-sm font-bold text-vibe-ink">{ia.title}</span>
                      <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                        {ia.module === "ACADEMIC" ? t.classrooms.academicShort : t.classrooms.generalShort}
                      </Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-sub">
                      <span>{t.classrooms.duePrefix} {formatDateShort(ia.dueAt, locale)}</span>
                      <span className="font-semibold text-[#0E7490]">
                        {isTeacher ? `${ia.attemptCount} ${t.classrooms.attemptsUnit}` : t.classrooms.openLobbyArrow}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
          )}
        </div>
      </div>

      <ModalDialog
        open={assignExOpen}
        onClose={() => setAssignExOpen(false)}
        title={t.classrooms.assignExerciseTitle}
        subtitle={t.classrooms.assignExerciseSub}
      >
        <form onSubmit={handleAssignExercise}>
          <Flex direction="column" gap="1rem">
            {err && <Alert variation="error">{err}</Alert>}
            <SelectField
              label={t.classrooms.exerciseLabel}
              value={selectedExId}
              onChange={(e) => setSelectedExId(e.target.value)}
            >
              {availableExercises.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.title} ({ex.skill})
                </option>
              ))}
            </SelectField>
            <TextField
              label={t.classrooms.customTitleOptional}
              placeholder={t.classrooms.customTitlePh}
              value={assignTitle}
              onChange={(e) => setAssignTitle(e.target.value)}
            />
            <TextField
              label={t.classrooms.dueDateOptional}
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button onClick={() => setAssignExOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy}>
                {t.classrooms.assignToClass}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      <ClassroomQrModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        classroomTitle={classroom.title}
        joinCode={classroom.joinCode}
        joinEnabled={classroom.joinEnabled}
      />

      <ModalDialog
        open={assignTestOpen}
        onClose={() => setAssignTestOpen(false)}
        title={t.classrooms.assignMockTestTitle}
      >
        <form onSubmit={handleAssignTest}>
          <Flex direction="column" gap="1rem">
            {err && <Alert variation="error">{err}</Alert>}
            <div className="min-w-0">
              <SelectField
                label={t.classrooms.ieltsTestLabel}
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
              >
                {availableTests.map((testItem) => (
                  <option key={testItem.id} value={testItem.id}>
                    {testItem.title.length > 42 ? `${testItem.title.slice(0, 42)}…` : testItem.title} ({testItem.module === "ACADEMIC" ? "AC" : "GT"})
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label={t.classrooms.openDateOptional}
                type="date"
                value={testOpenAt}
                onChange={(e) => setTestOpenAt(e.target.value)}
              />
              <TextField
                label={t.classrooms.dueDateOptional}
                type="date"
                value={testDueAt}
                onChange={(e) => setTestDueAt(e.target.value)}
              />
            </div>
            <label className="flex items-start gap-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
              <input
                type="checkbox"
                checked={lockSections}
                onChange={(e) => setLockSections(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-bold text-vibe-ink">{t.classrooms.strictSectionLock}</span>
                <span className="text-vibe-sub">
                  {t.classrooms.strictSectionLockDesc}
                </span>
              </span>
            </label>
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button onClick={() => setAssignTestOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy}>
                {t.classrooms.assignMockTestBtn}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
