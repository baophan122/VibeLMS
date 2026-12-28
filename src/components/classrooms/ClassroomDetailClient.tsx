"use client";

import { useState, type FormEvent } from "react";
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
  availableExercises,
  availableTests,
}: ClassroomDetailProps) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function postReply(announcementId: string) {
    const body = (replyDrafts[announcementId] ?? "").trim();
    if (!body) return;
    setReplyBusyId(announcementId);
    try {
      const res = await fetch(
        `/api/classrooms/${classroom.id}/announcements/${announcementId}/comments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body }),
        },
      );
      if (res.ok) {
        const data = await res.json();
        setAnnouncements((prev) =>
          prev.map((a) =>
            a.id === announcementId
              ? { ...a, comments: [...(a.comments ?? []), data.comment] }
              : a,
          ),
        );
        setReplyDrafts((prev) => ({ ...prev, [announcementId]: "" }));
      }
    } finally {
      setReplyBusyId(null);
    }
  }

  async function deleteReply(announcementId: string, commentId: string) {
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
  const [testDueAt, setTestDueAt] = useState("");
  const [lockSections, setLockSections] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function copyCode() {
    navigator.clipboard?.writeText(classroom.joinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function postAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}/announcements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: annTitle, body: annBody }),
      });
      if (res.ok) {
        const data = await res.json();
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
      }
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
      const res = await fetch(`/api/exercises/${selectedExId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId: classroom.id,
          title: assignTitle.trim() || undefined,
          dueAt: dueAt || null,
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
          dueAt: testDueAt || null,
          allowExam: true,
          allowPractice: true,
          lockSections,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        setErr(data.error ?? t.classrooms.unableEnrollError);
        return;
      }
      setAssignTestOpen(false);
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
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <BookOpen className="h-4 w-4 text-[#1D4E89]" />
                {t.classrooms.exercisesLabel}
              </div>
              {isTeacher && (
                <Button size="small" variation="link" onClick={() => setAssignExOpen(true)}>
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
                  return (
                    <Link
                      key={a.id}
                      href={href}
                      className="block rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[#1D4E89]"
                    >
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
                          <span className="font-semibold text-[#1D4E89] dark:text-[#60A5FA]">{t.classrooms.startArrow}</span>
                        )}
                      </div>
                    </Link>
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
                <Button size="small" variation="link" onClick={() => setAssignTestOpen(true)}>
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
            <TextField
              label={t.classrooms.dueDateOptional}
              type="date"
              value={testDueAt}
              onChange={(e) => setTestDueAt(e.target.value)}
            />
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
