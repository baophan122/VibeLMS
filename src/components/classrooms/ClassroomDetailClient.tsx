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
        setErr(data.error ?? "Failed to assign exercise");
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
        setErr(data.error ?? "Failed to assign IELTS test");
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
        <div className="flex flex-col gap-4 p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge size="small" variation="info">
                {classroom.levelLabel}
              </Badge>
              <span className="text-xs font-semibold text-vibe-sub">
                Instructor: {classroom.teacherName} · {classroom.memberCount} students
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

          <div className="flex shrink-0 flex-nowrap items-center gap-2 overflow-x-auto">
            {isTeacher && (
              <>
                <button
                  type="button"
                  onClick={copyCode}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-bold text-vibe-ink transition hover:border-[var(--vibe-primary,#1D4E89)]"
                  title="Click to copy join code"
                >
                  <span className="text-vibe-sub">Code:</span>
                  <span className="font-mono text-sm tracking-wider text-[var(--vibe-primary,#1D4E89)] dark:text-[#93C5FD]">
                    {classroom.joinCode}
                  </span>
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <a
                  href={`/api/classrooms/${classroom.id}/export`}
                  className="vibe-btn-secondary min-h-[2.125rem] px-3 py-1.5 text-xs"
                >
                  CSV Export
                </a>
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="vibe-btn-primary min-h-[2.125rem] px-3 py-1.5 text-xs"
                  title="Show printable QR code to join class"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR Code
                </button>
              </>
            )}
          </div>
        </div>

        {/* Sub-nav */}
        <div className="flex flex-wrap items-center gap-1 border-t border-vibe-border bg-vibe-canvas px-4 py-2 text-sm font-semibold">
          <Link
            href={`/classrooms/${classroom.id}`}
            className="rounded-lg bg-vibe-surface px-3 py-1.5 text-[#1D4E89] shadow-xs dark:text-[#60A5FA]"
          >
            {t.classrooms.streamAndWork}
          </Link>
          <Link
            href={`/classrooms/${classroom.id}/calendar`}
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink"
          >
            <Calendar className="h-3.5 w-3.5" /> {t.classrooms.calendar}
          </Link>
          {isTeacher && (
            <>
              <Link
                href={`/classrooms/${classroom.id}/students`}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink"
              >
                <Users className="h-3.5 w-3.5" /> Students
              </Link>
              <Link
                href={`/classrooms/${classroom.id}/analytics`}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink"
              >
                <BarChart3 className="h-3.5 w-3.5" /> Analytics
              </Link>
              <Link
                href={`/classrooms/${classroom.id}/settings`}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-vibe-sub hover:bg-vibe-surface hover:text-vibe-ink"
              >
                <Settings className="h-3.5 w-3.5" /> Settings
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
                    Post Announcement
                  </div>
                  <TextField
                    label="Announcement title"
                    labelHidden
                    placeholder="Announcement title..."
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                  />
                  <TextAreaField
                    label="Announcement body"
                    labelHidden
                    rows={2}
                    placeholder="Share instructions, IELTS tips, or schedule updates with the class..."
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <Button type="submit" variation="primary" size="small" isLoading={posting}>
                      Post to Stream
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
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-vibe-sub">
                  {a.body}
                </p>
                <div className="mt-3 text-[11px] font-semibold text-vibe-dim">
                  Posted by {a.authorName}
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
                            <p className="mt-0.5 text-vibe-sub">{c.body}</p>
                          </div>
                          {(isTeacher || currentUserId === c.authorId) && (
                            <button
                              type="button"
                              onClick={() => deleteReply(a.id, c.id)}
                              className="shrink-0 text-vibe-dim hover:text-red-600"
                              aria-label="Delete reply"
                            >
                              <Trash2 className="h-3 w-3" />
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
                      className="flex-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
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
                Exercises
              </div>
              {isTeacher && (
                <Button size="small" variation="link" onClick={() => setAssignExOpen(true)}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Assign
                </Button>
              )}
            </div>
            {assignments.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                No exercises assigned yet.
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
                        <span className="text-sm font-bold text-vibe-ink">{a.title}</span>
                        <SkillBadge skill={a.skill} />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-vibe-sub">
                        <span>Due {formatDateShort(a.dueAt, locale)}</span>
                        {isTeacher ? (
                          <span className="font-mono font-semibold">{a.submittedCount} submitted</span>
                        ) : a.mySubmission ? (
                          <StatusBadge status={a.mySubmission.status} />
                        ) : (
                          <span className="font-semibold text-[#1D4E89] dark:text-[#60A5FA]">Start →</span>
                        )}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>

          <Card variation="outlined" padding="1.25rem">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Award className="h-4 w-4 text-[#0E7490]" />
                IELTS Mock Tests
              </div>
              {isTeacher && (
                <Button size="small" variation="link" onClick={() => setAssignTestOpen(true)}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Assign
                </Button>
              )}
            </div>
            {ieltsAssignments.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                No mock tests assigned yet.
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
                      <span className="text-sm font-bold text-vibe-ink">{ia.title}</span>
                      <Badge size="small" variation="info">
                        {ia.module === "ACADEMIC" ? "Academic" : "General"}
                      </Badge>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-vibe-sub">
                      <span>Due {formatDateShort(ia.dueAt)}</span>
                      <span className="font-semibold text-[#0E7490]">
                        {isTeacher ? `${ia.attemptCount} attempts` : "Open Lobby →"}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <ModalDialog
        open={assignExOpen}
        onClose={() => setAssignExOpen(false)}
        title="Assign Exercise"
        subtitle="Publish an exercise from your library to this classroom."
      >
        <form onSubmit={handleAssignExercise}>
          <Flex direction="column" gap="1rem">
            {err && <Alert variation="error">{err}</Alert>}
            <SelectField
              label="Exercise"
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
              label="Custom assignment title (optional)"
              placeholder="e.g., Week 5 Homework"
              value={assignTitle}
              onChange={(e) => setAssignTitle(e.target.value)}
            />
            <TextField
              label="Due date (optional)"
              type="date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button onClick={() => setAssignExOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy}>
                Assign to Class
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
        title="Assign IELTS Mock Test"
      >
        <form onSubmit={handleAssignTest}>
          <Flex direction="column" gap="1rem">
            {err && <Alert variation="error">{err}</Alert>}
            <div className="min-w-0">
              <SelectField
                label="IELTS Test"
                value={selectedTestId}
                onChange={(e) => setSelectedTestId(e.target.value)}
              >
                {availableTests.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title.length > 42 ? `${t.title.slice(0, 42)}…` : t.title} ({t.module === "ACADEMIC" ? "AC" : "GT"})
                  </option>
                ))}
              </SelectField>
            </div>
            <TextField
              label="Due date (optional)"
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
                <span className="block font-bold text-vibe-ink">Strict section lock (Exam Mode)</span>
                <span className="text-vibe-sub">
                  Prevent returning to earlier skills (e.g., Listening) once students move forward.
                </span>
              </span>
            </label>
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button onClick={() => setAssignTestOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy}>
                Assign Mock Test
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
