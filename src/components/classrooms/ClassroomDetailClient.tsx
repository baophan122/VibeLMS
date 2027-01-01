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
  SelectField,
  SwitchField,
  Text,
  TextAreaField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  Award,
  BookOpen,
  Calendar,
  Megaphone,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Trash2,
  Video,
  ExternalLink,
  Clock,
} from "lucide-react";
import { ModalDialog, SkillBadge, StatusBadge } from "@/components/ui";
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
    instructions?: string;
    openAt?: string | null;
    dueAt: string | null;
    timeLimitMin?: number | null;
    allowLate?: boolean;
    showAnswerKey?: boolean;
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
    openAt?: string | null;
    dueAt: string | null;
    allowExam: boolean;
    allowPractice: boolean;
    showAnswerKey?: boolean;
    maxAttempts?: number;
    lockSections?: boolean;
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
  const skillLabel = (skill: string) => {
    switch (skill) {
      case "LISTENING":
        return t.ielts.skillListening;
      case "READING":
        return t.ielts.skillReading;
      case "WRITING":
        return t.ielts.skillWriting;
      case "SPEAKING":
        return t.ielts.skillSpeaking;
      case "GRAMMAR":
        return t.exercises.skillGrammar;
      case "VOCABULARY":
        return t.exercises.skillVocabulary;
      case "MIXED":
        return t.exercises.skillMixed;
      default:
        return skill.replace(/_/g, " ");
    }
  };
  const [announcements, setAnnouncements] = useState(initialAnnouncements);
  const [assignmentList, setAssignmentList] = useState(assignments);
  const [ieltsAssignmentList, setIeltsAssignmentList] = useState(ieltsAssignments);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  // Announcement edit/delete state
  const [editAnnTarget, setEditAnnTarget] = useState<(typeof initialAnnouncements)[number] | null>(null);
  const [editAnnTitle, setEditAnnTitle] = useState("");
  const [editAnnBody, setEditAnnBody] = useState("");
  const [editAnnBusy, setEditAnnBusy] = useState(false);
  const [deleteAnnTarget, setDeleteAnnTarget] = useState<(typeof initialAnnouncements)[number] | null>(null);
  const [deleteAnnBusy, setDeleteAnnBusy] = useState(false);

  // Exercise assignment edit/delete state
  const [editAssignTarget, setEditAssignTarget] = useState<(typeof assignments)[number] | null>(null);
  const [editAssignTitle, setEditAssignTitle] = useState("");
  const [editAssignInstructions, setEditAssignInstructions] = useState("");
  const [editAssignOpen, setEditAssignOpen] = useState("");
  const [editAssignDue, setEditAssignDue] = useState("");
  const [editAssignTimeLimit, setEditAssignTimeLimit] = useState("");
  const [editAssignMaxAttempts, setEditAssignMaxAttempts] = useState("1");
  const [editAssignAllowLate, setEditAssignAllowLate] = useState(true);
  const [editAssignShowKey, setEditAssignShowKey] = useState(true);
  const [editAssignBusy, setEditAssignBusy] = useState(false);
  const [deleteAssignTarget, setDeleteAssignTarget] = useState<(typeof assignments)[number] | null>(null);
  const [deleteAssignBusy, setDeleteAssignBusy] = useState(false);

  // IELTS assignment edit/delete state
  const [editIeltsTarget, setEditIeltsTarget] = useState<(typeof ieltsAssignments)[number] | null>(null);
  const [editIeltsTitle, setEditIeltsTitle] = useState("");
  const [editIeltsOpen, setEditIeltsOpen] = useState("");
  const [editIeltsDue, setEditIeltsDue] = useState("");
  const [editIeltsAllowExam, setEditIeltsAllowExam] = useState(true);
  const [editIeltsAllowPractice, setEditIeltsAllowPractice] = useState(true);
  const [editIeltsShowKey, setEditIeltsShowKey] = useState(true);
  const [editIeltsMaxAttempts, setEditIeltsMaxAttempts] = useState("2");
  const [editIeltsLockSections, setEditIeltsLockSections] = useState(false);
  const [editIeltsBusy, setEditIeltsBusy] = useState(false);
  const [deleteIeltsTarget, setDeleteIeltsTarget] = useState<(typeof ieltsAssignments)[number] | null>(null);
  const [deleteIeltsBusy, setDeleteIeltsBusy] = useState(false);

  useEffect(() => {
    setAnnouncements(initialAnnouncements);
  }, [initialAnnouncements]);

  useEffect(() => {
    setAssignmentList(assignments);
  }, [assignments]);

  useEffect(() => {
    setIeltsAssignmentList(ieltsAssignments);
  }, [ieltsAssignments]);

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
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [posting, setPosting] = useState(false);

  const [assignExOpen, setAssignExOpen] = useState(false);
  const [selectedExId, setSelectedExId] = useState(availableExercises[0]?.id ?? "");
  const [assignTitle, setAssignTitle] = useState("");
  const [assignInstructions, setAssignInstructions] = useState("");
  const [openAt, setOpenAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [timeLimitMin, setTimeLimitMin] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("1");
  const [allowLate, setAllowLate] = useState(true);
  const [showAnswerKey, setShowAnswerKey] = useState(true);
  const [assignBusy, setAssignBusy] = useState(false);

  const [assignTestOpen, setAssignTestOpen] = useState(false);
  const [selectedTestId, setSelectedTestId] = useState(availableTests[0]?.id ?? "");
  const [testOpenAt, setTestOpenAt] = useState("");
  const [testDueAt, setTestDueAt] = useState("");
  const [testAllowExam, setTestAllowExam] = useState(true);
  const [testAllowPractice, setTestAllowPractice] = useState(true);
  const [testShowKey, setTestShowKey] = useState(true);
  const [testMaxAttempts, setTestMaxAttempts] = useState("2");
  const [lockSections, setLockSections] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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

  async function togglePinAnnouncement(a: (typeof initialAnnouncements)[number]) {
    setStreamError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}/announcements/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: !a.pinned }),
      });
      if (res.ok) {
        setAnnouncements((prev) =>
          prev
            .map((item) => (item.id === a.id ? { ...item, pinned: !a.pinned } : item))
            .sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.createdAt.localeCompare(x.createdAt)),
        );
      } else {
        const data = await res.json().catch(() => ({}));
        setStreamError(data.error ?? t.classrooms.updateAnnouncementError);
      }
    } catch {
      setStreamError(t.classrooms.updateAnnouncementError);
    }
  }

  async function saveEditAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!editAnnTarget || !editAnnTitle.trim() || !editAnnBody.trim()) return;
    setEditAnnBusy(true);
    setStreamError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}/announcements/${editAnnTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editAnnTitle.trim(), body: editAnnBody.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.announcement) {
        setAnnouncements((prev) =>
          prev.map((item) =>
            item.id === editAnnTarget.id
              ? { ...item, title: data.announcement.title, body: data.announcement.body }
              : item,
          ),
        );
        setEditAnnTarget(null);
      } else {
        setStreamError(data.error ?? t.classrooms.updateAnnouncementError);
      }
    } catch {
      setStreamError(t.classrooms.updateAnnouncementError);
    } finally {
      setEditAnnBusy(false);
    }
  }

  async function confirmDeleteAnnouncement() {
    if (!deleteAnnTarget) return;
    setDeleteAnnBusy(true);
    setStreamError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}/announcements/${deleteAnnTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setAnnouncements((prev) => prev.filter((item) => item.id !== deleteAnnTarget.id));
        setDeleteAnnTarget(null);
      } else {
        const data = await res.json().catch(() => ({}));
        setStreamError(data.error ?? t.classrooms.deleteAnnouncementError);
        setDeleteAnnTarget(null);
      }
    } catch {
      setStreamError(t.classrooms.deleteAnnouncementError);
      setDeleteAnnTarget(null);
    } finally {
      setDeleteAnnBusy(false);
    }
  }

  async function saveEditAssignment(e: FormEvent) {
    e.preventDefault();
    if (!editAssignTarget || !editAssignTitle.trim()) return;
    setEditAssignBusy(true);
    setStreamError(null);
    try {
      const openAtPayload = editAssignOpen.trim() || null;
      const dueAtPayload = editAssignDue.trim() || null;
      const parsedLimit = editAssignTimeLimit.trim()
        ? Math.max(1, Math.min(300, Math.round(Number(editAssignTimeLimit))))
        : null;
      const res = await fetch(`/api/assignments/${editAssignTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editAssignTitle.trim(),
          instructions: editAssignInstructions,
          openAt: openAtPayload,
          dueAt: dueAtPayload,
          timeLimitMin: parsedLimit,
          maxAttempts: Math.max(1, Math.min(20, Number(editAssignMaxAttempts) || 1)),
          allowLate: editAssignAllowLate,
          showAnswerKey: editAssignShowKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.assignment) {
        setAssignmentList((prev) =>
          prev.map((item) =>
            item.id === editAssignTarget.id
              ? {
                  ...item,
                  title: data.assignment.title,
                  instructions: data.assignment.instructions,
                  openAt: data.assignment.openAt,
                  dueAt: data.assignment.dueAt,
                  timeLimitMin: data.assignment.timeLimitMin,
                  maxAttempts: data.assignment.maxAttempts,
                  allowLate: data.assignment.allowLate,
                  showAnswerKey: data.assignment.showAnswerKey,
                }
              : item,
          ),
        );
        setEditAssignTarget(null);
        router.refresh();
      } else {
        setStreamError(data.error ?? t.classrooms.updateAssignmentError);
      }
    } catch {
      setStreamError(t.classrooms.updateAssignmentError);
    } finally {
      setEditAssignBusy(false);
    }
  }

  async function confirmDeleteAssignment() {
    if (!deleteAssignTarget) return;
    setDeleteAssignBusy(true);
    setStreamError(null);
    try {
      const res = await fetch(`/api/assignments/${deleteAssignTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setAssignmentList((prev) => prev.filter((item) => item.id !== deleteAssignTarget.id));
        setDeleteAssignTarget(null);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setStreamError(data.error ?? t.classrooms.unassignError);
        setDeleteAssignTarget(null);
      }
    } catch {
      setStreamError(t.classrooms.unassignError);
      setDeleteAssignTarget(null);
    } finally {
      setDeleteAssignBusy(false);
    }
  }

  async function saveEditIeltsAssignment(e: FormEvent) {
    e.preventDefault();
    if (!editIeltsTarget || !editIeltsTitle.trim()) return;
    if (!editIeltsAllowExam && !editIeltsAllowPractice) {
      setStreamError(t.ielts.assignNeedOneModeError);
      return;
    }
    setEditIeltsBusy(true);
    setStreamError(null);
    try {
      const openAtPayload = editIeltsOpen.trim() || null;
      const dueAtPayload = editIeltsDue.trim() || null;
      const res = await fetch(`/api/ielts/assignments/${editIeltsTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editIeltsTitle.trim(),
          openAt: openAtPayload,
          dueAt: dueAtPayload,
          allowExam: editIeltsAllowExam,
          allowPractice: editIeltsAllowPractice,
          showAnswerKey: editIeltsShowKey,
          maxAttempts: Math.max(1, Math.min(20, Number(editIeltsMaxAttempts) || 2)),
          lockSections: editIeltsLockSections,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.assignment) {
        setIeltsAssignmentList((prev) =>
          prev.map((item) =>
            item.id === editIeltsTarget.id
              ? {
                  ...item,
                  title: data.assignment.title,
                  openAt: data.assignment.openAt,
                  dueAt: data.assignment.dueAt,
                  allowExam: data.assignment.allowExam,
                  allowPractice: data.assignment.allowPractice,
                  showAnswerKey: data.assignment.showAnswerKey,
                  maxAttempts: data.assignment.maxAttempts,
                  lockSections: data.assignment.lockSections,
                }
              : item,
          ),
        );
        setEditIeltsTarget(null);
        router.refresh();
      } else {
        setStreamError(data.error ?? t.classrooms.updateAssignmentError);
      }
    } catch {
      setStreamError(t.classrooms.updateAssignmentError);
    } finally {
      setEditIeltsBusy(false);
    }
  }

  async function confirmDeleteIeltsAssignment() {
    if (!deleteIeltsTarget) return;
    setDeleteIeltsBusy(true);
    setStreamError(null);
    try {
      const res = await fetch(`/api/ielts/assignments/${deleteIeltsTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setIeltsAssignmentList((prev) => prev.filter((item) => item.id !== deleteIeltsTarget.id));
        setDeleteIeltsTarget(null);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setStreamError(data.error ?? t.classrooms.unassignError);
        setDeleteIeltsTarget(null);
      }
    } catch {
      setStreamError(t.classrooms.unassignError);
      setDeleteIeltsTarget(null);
    } finally {
      setDeleteIeltsBusy(false);
    }
  }

  async function handleAssignExercise(e: FormEvent) {
    e.preventDefault();
    if (!selectedExId) return;
    setAssignBusy(true);
    setErr(null);
    try {
      const openAtPayload = openAt.trim() || null;
      const dueAtPayload = dueAt.trim() || null;
      const parsedLimit = timeLimitMin.trim()
        ? Math.max(1, Math.min(300, Math.round(Number(timeLimitMin))))
        : null;
      const res = await fetch(`/api/exercises/${selectedExId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId: classroom.id,
          title: assignTitle.trim() || undefined,
          instructions: assignInstructions.trim(),
          openAt: openAtPayload,
          dueAt: dueAtPayload,
          timeLimitMin: parsedLimit,
          maxAttempts: Math.max(1, Math.min(20, Number(maxAttempts) || 1)),
          allowLate,
          showAnswerKey,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error ?? t.classrooms.updateAssignmentError);
        return;
      }
      setAssignExOpen(false);
      setAssignTitle("");
      setAssignInstructions("");
      setOpenAt("");
      setDueAt("");
      setTimeLimitMin("");
      setMaxAttempts("1");
      setAllowLate(true);
      setShowAnswerKey(true);
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleAssignTest(e: FormEvent) {
    e.preventDefault();
    if (!selectedTestId) return;
    if (!testAllowExam && !testAllowPractice) {
      setErr(t.ielts.assignNeedOneModeError);
      return;
    }
    setAssignBusy(true);
    setErr(null);
    try {
      const openAtPayload = testOpenAt.trim() || null;
      const dueAtPayload = testDueAt.trim() || null;
      const res = await fetch(`/api/ielts/tests/${selectedTestId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId: classroom.id,
          openAt: openAtPayload,
          dueAt: dueAtPayload,
          allowExam: testAllowExam,
          allowPractice: testAllowPractice,
          showAnswerKey: testShowKey,
          maxAttempts: Math.max(1, Math.min(20, Number(testMaxAttempts) || 2)),
          lockSections,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error ?? t.classrooms.updateAssignmentError);
        return;
      }
      setAssignTestOpen(false);
      setTestOpenAt("");
      setTestDueAt("");
      setTestAllowExam(true);
      setTestAllowPractice(true);
      setTestShowKey(true);
      setTestMaxAttempts("2");
      setLockSections(false);
      router.refresh();
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <div>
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
            {announcements.length === 0 && (
              <Card variation="outlined" padding="1.5rem" className="text-center">
                <Text variation="tertiary" fontSize="0.875rem">
                  {t.classrooms.noAnnouncementsYet}
                </Text>
              </Card>
            )}
            {announcements.map((a) => (
              <Card key={a.id} variation="outlined" padding="1.25rem">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {a.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-[#0E7490]" />}
                    <span className="text-sm font-bold text-vibe-ink">{a.title}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="mr-1 text-[11px] text-vibe-dim">{formatDateShort(a.createdAt, locale)}</span>
                    {isTeacher && (
                      <>
                        <button
                          type="button"
                          onClick={() => togglePinAnnouncement(a)}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                            a.pinned
                              ? "border-[#0E7490]/40 bg-[#0E7490]/10 text-[#0E7490]"
                              : "border-vibe-border bg-vibe-canvas text-vibe-dim hover:text-vibe-ink"
                          }`}
                          title={a.pinned ? t.classrooms.unpinAnnouncement : t.classrooms.pinAnnouncement}
                          aria-label={a.pinned ? t.classrooms.unpinAnnouncement : t.classrooms.pinAnnouncement}
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditAnnTarget(a);
                            setEditAnnTitle(a.title);
                            setEditAnnBody(a.body);
                          }}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-vibe-border bg-vibe-canvas text-vibe-dim transition hover:text-[var(--vibe-primary,#1D4E89)]"
                          title={t.classrooms.editAnnouncement}
                          aria-label={t.classrooms.editAnnouncement}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteAnnTarget(a)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 bg-red-50/70 text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                          title={t.classrooms.deleteAnnouncement}
                          aria-label={t.classrooms.deleteAnnouncement}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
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
                      className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none sm:min-h-0"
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
            {assignmentList.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                {t.classrooms.noExercisesAssigned}
              </Text>
            ) : (
              <div className="space-y-2.5">
                {assignmentList.map((a) => {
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
                          <span>
                            {a.dueAt
                              ? `${t.classrooms.duePrefix} ${formatDateShort(a.dueAt, locale)}`
                              : formatDateShort(null, locale)}
                          </span>
                          {isTeacher ? (
                            <span className="font-mono font-semibold">{a.submittedCount} {t.classrooms.submittedUnit}</span>
                          ) : a.mySubmission ? (
                            <StatusBadge status={a.mySubmission.status} />
                          ) : (
                            <span className="font-semibold text-[var(--vibe-primary,#1D4E89)] dark:text-[#60A5FA]">{t.classrooms.startArrow}</span>
                          )}
                        </div>
                      </Link>
                      {isTeacher && (
                        <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-vibe-border/70 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditAssignTarget(a);
                              setEditAssignTitle(a.title);
                              setEditAssignInstructions(a.instructions ?? "");
                              setEditAssignOpen(a.openAt ? a.openAt.slice(0, 10) : "");
                              setEditAssignDue(a.dueAt ? a.dueAt.slice(0, 10) : "");
                              setEditAssignTimeLimit(a.timeLimitMin ? String(a.timeLimitMin) : "");
                              setEditAssignMaxAttempts(String(a.maxAttempts ?? 1));
                              setEditAssignAllowLate(a.allowLate ?? true);
                              setEditAssignShowKey(a.showAnswerKey ?? true);
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-vibe-border bg-vibe-surface px-2 text-[11px] font-semibold text-vibe-sub transition hover:text-[var(--vibe-primary,#1D4E89)]"
                          >
                            <Pencil className="h-3 w-3" /> {t.common.edit}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteAssignTarget(a)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50/70 px-2 text-[11px] font-semibold text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" /> {t.classrooms.unassignBtn}
                          </button>
                        </div>
                      )}
                      {canRetake && (
                        <div className="mt-2 flex justify-end border-t border-vibe-border/70 pt-2">
                          <Link
                            href={`/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`}
                            className="text-xs font-semibold text-[var(--vibe-primary,#1D4E89)] hover:underline dark:text-[#60A5FA]"
                          >
                            {t.exercises.newAttemptAction} ({a.attemptsUsed}/{a.maxAttempts}) →
                          </Link>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {(classroom.isIeltsClass || ieltsAssignmentList.length > 0) && (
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
            {ieltsAssignmentList.length === 0 ? (
              <Text variation="tertiary" fontSize="0.82rem">
                {t.classrooms.noMockTestsAssigned}
              </Text>
            ) : (
              <div className="space-y-2.5">
                {ieltsAssignmentList.map((ia) => (
                  <div
                    key={ia.id}
                    className="rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-[#0E7490]"
                  >
                    <Link
                      href={`/ielts/${ia.testId}?assignmentId=${ia.id}`}
                      className="block"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm font-bold text-vibe-ink">{ia.title}</span>
                        <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                          {ia.module === "ACADEMIC" ? t.classrooms.academicShort : t.classrooms.generalShort}
                        </Badge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-sub">
                        <span>
                          {ia.dueAt
                            ? `${t.classrooms.duePrefix} ${formatDateShort(ia.dueAt, locale)}`
                            : formatDateShort(null, locale)}
                        </span>
                        <span className="font-semibold text-[#0E7490]">
                          {isTeacher ? `${ia.attemptCount} ${t.classrooms.attemptsUnit}` : t.classrooms.openLobbyArrow}
                        </span>
                      </div>
                    </Link>
                    {isTeacher && (
                      <div className="mt-2 flex items-center justify-end gap-1.5 border-t border-vibe-border/70 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditIeltsTarget(ia);
                            setEditIeltsTitle(ia.title);
                            setEditIeltsOpen(ia.openAt ? ia.openAt.slice(0, 10) : "");
                            setEditIeltsDue(ia.dueAt ? ia.dueAt.slice(0, 10) : "");
                            setEditIeltsAllowExam(ia.allowExam);
                            setEditIeltsAllowPractice(ia.allowPractice);
                            setEditIeltsShowKey(ia.showAnswerKey ?? true);
                            setEditIeltsMaxAttempts(String(ia.maxAttempts ?? 2));
                            setEditIeltsLockSections(ia.lockSections ?? false);
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-vibe-border bg-vibe-surface px-2 text-[11px] font-semibold text-vibe-sub transition hover:text-[#0E7490]"
                        >
                          <Pencil className="h-3 w-3" /> {t.common.edit}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteIeltsTarget(ia)}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-red-50/70 px-2 text-[11px] font-semibold text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" /> {t.classrooms.unassignBtn}
                        </button>
                      </div>
                    )}
                  </div>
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
            {availableExercises.length === 0 ? (
              <div className="rounded-xl border border-dashed border-vibe-border bg-vibe-canvas p-4 text-center">
                <p className="text-sm text-vibe-sub">{t.classrooms.noAvailableExercises}</p>
                <Link
                  href="/exercises/new"
                  className="vibe-btn-primary vibe-btn-sm mt-3 inline-flex"
                >
                  {t.classrooms.createExerciseLink} →
                </Link>
              </div>
            ) : (
              <SelectField
                label={t.classrooms.exerciseLabel}
                value={selectedExId}
                onChange={(e) => setSelectedExId(e.target.value)}
              >
                {availableExercises.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({skillLabel(ex.skill)})
                  </option>
                ))}
              </SelectField>
            )}
            <TextField
              label={t.classrooms.customTitleOptional}
              placeholder={t.classrooms.customTitlePh}
              value={assignTitle}
              onChange={(e) => setAssignTitle(e.target.value)}
            />
            <TextAreaField
              label={t.exercises.instructionsOptionalLabel}
              rows={2}
              value={assignInstructions}
              onChange={(e) => setAssignInstructions(e.target.value)}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label={t.classrooms.openDateOptional}
                type="date"
                value={openAt}
                onChange={(e) => setOpenAt(e.target.value)}
              />
              <TextField
                label={t.classrooms.dueDateOptional}
                type="date"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label={t.exercises.timeLimitMinLabel}
                type="number"
                min={1}
                max={300}
                value={timeLimitMin}
                onChange={(e) => setTimeLimitMin(e.target.value)}
              />
              <TextField
                label={t.classrooms.maxAttemptsLabel}
                type="number"
                min={1}
                max={20}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <SwitchField
                label={t.exercises.allowLateLabel}
                isChecked={allowLate}
                onChange={(e) => setAllowLate(e.target.checked)}
              />
              <SwitchField
                label={t.ielts.assignShowAnswerKeyLabel}
                isChecked={showAnswerKey}
                onChange={(e) => setShowAnswerKey(e.target.checked)}
              />
            </div>
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button onClick={() => setAssignExOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy} isDisabled={!selectedExId}>
                {t.classrooms.assignToClass}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      <ModalDialog
        open={assignTestOpen}
        onClose={() => setAssignTestOpen(false)}
        title={t.classrooms.assignMockTestTitle}
      >
        <form onSubmit={handleAssignTest}>
          <Flex direction="column" gap="1rem">
            {err && <Alert variation="error">{err}</Alert>}
            {availableTests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-vibe-border bg-vibe-canvas p-4 text-center">
                <p className="text-sm text-vibe-sub">{t.classrooms.noAvailableTests}</p>
                <Link
                  href="/ielts/new"
                  className="vibe-btn-primary vibe-btn-sm mt-3 inline-flex"
                >
                  {t.classrooms.createTestLink} →
                </Link>
              </div>
            ) : (
              <div className="min-w-0">
                <SelectField
                  label={t.classrooms.ieltsTestLabel}
                  value={selectedTestId}
                  onChange={(e) => setSelectedTestId(e.target.value)}
                >
                  {availableTests.map((testItem) => (
                    <option key={testItem.id} value={testItem.id}>
                      {testItem.title.length > 42 ? `${testItem.title.slice(0, 42)}…` : testItem.title} (
                      {testItem.module === "ACADEMIC" ? t.classrooms.academicShort : t.classrooms.generalShort})
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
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
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="text-xs font-bold text-vibe-ink">{t.ielts.assignModesLabel}</div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={testAllowExam}
                    onChange={(e) => setTestAllowExam(e.target.checked)}
                  />
                  <span>{t.ielts.examMode}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={testAllowPractice}
                    onChange={(e) => setTestAllowPractice(e.target.checked)}
                  />
                  <span>{t.ielts.practiceMode}</span>
                </label>
              </div>
              <div className="flex flex-col justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <TextField
                  label={t.ielts.assignMaxAttemptsLabel}
                  type="number"
                  min={1}
                  max={20}
                  value={testMaxAttempts}
                  onChange={(e) => setTestMaxAttempts(e.target.value)}
                />
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={testShowKey}
                    onChange={(e) => setTestShowKey(e.target.checked)}
                  />
                  <span>{t.ielts.assignShowAnswerKeyLabel}</span>
                </label>
              </div>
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
              <Button type="submit" variation="primary" isLoading={assignBusy} isDisabled={!selectedTestId}>
                {t.classrooms.assignMockTestBtn}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Edit Announcement Modal */}
      <ModalDialog
        open={Boolean(editAnnTarget)}
        onClose={() => !editAnnBusy && setEditAnnTarget(null)}
        title={t.classrooms.editAnnouncement}
      >
        <form onSubmit={saveEditAnnouncement}>
          <Flex direction="column" gap="1rem">
            <TextField
              label={t.classrooms.announcementTitlePh}
              required
              value={editAnnTitle}
              onChange={(e) => setEditAnnTitle(e.target.value)}
            />
            <TextAreaField
              label={t.classrooms.announcementBodyPh}
              required
              rows={4}
              value={editAnnBody}
              onChange={(e) => setEditAnnBody(e.target.value)}
            />
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button isDisabled={editAnnBusy} onClick={() => setEditAnnTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editAnnBusy}>
                {t.common.save}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Delete Announcement Confirmation */}
      <ModalDialog
        open={Boolean(deleteAnnTarget)}
        onClose={() => !deleteAnnBusy && setDeleteAnnTarget(null)}
        title={t.classrooms.deleteAnnouncementConfirmTitle}
        subtitle={deleteAnnTarget?.title ?? ""}
      >
        <p className="text-sm text-vibe-sub">{t.classrooms.deleteAnnouncementConfirmBody}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button isDisabled={deleteAnnBusy} onClick={() => setDeleteAnnTarget(null)}>
            {t.common.cancel}
          </Button>
          <Button variation="destructive" isLoading={deleteAnnBusy} onClick={confirmDeleteAnnouncement}>
            <Trash2 className="mr-1.5 h-4 w-4" /> {t.common.delete}
          </Button>
        </div>
      </ModalDialog>

      {/* Edit Exercise Assignment Modal */}
      <ModalDialog
        open={Boolean(editAssignTarget)}
        onClose={() => !editAssignBusy && setEditAssignTarget(null)}
        title={t.classrooms.editAssignmentTitle}
      >
        <form onSubmit={saveEditAssignment}>
          <Flex direction="column" gap="1rem">
            <TextField
              label={t.classrooms.customTitleOptional}
              required
              value={editAssignTitle}
              onChange={(e) => setEditAssignTitle(e.target.value)}
            />
            <TextAreaField
              label={t.exercises.instructionsOptionalLabel}
              rows={2}
              value={editAssignInstructions}
              onChange={(e) => setEditAssignInstructions(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t.classrooms.openDateOptional}
                type="date"
                value={editAssignOpen}
                onChange={(e) => setEditAssignOpen(e.target.value)}
              />
              <TextField
                label={t.classrooms.dueDateOptional}
                type="date"
                value={editAssignDue}
                onChange={(e) => setEditAssignDue(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t.exercises.timeLimitMinLabel}
                type="number"
                min={1}
                max={300}
                value={editAssignTimeLimit}
                onChange={(e) => setEditAssignTimeLimit(e.target.value)}
              />
              <TextField
                label={t.classrooms.maxAttemptsLabel}
                type="number"
                min={1}
                max={20}
                value={editAssignMaxAttempts}
                onChange={(e) => setEditAssignMaxAttempts(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-4">
              <SwitchField
                label={t.exercises.allowLateLabel}
                isChecked={editAssignAllowLate}
                onChange={(e) => setEditAssignAllowLate(e.target.checked)}
              />
              <SwitchField
                label={t.ielts.assignShowAnswerKeyLabel}
                isChecked={editAssignShowKey}
                onChange={(e) => setEditAssignShowKey(e.target.checked)}
              />
            </div>
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button isDisabled={editAssignBusy} onClick={() => setEditAssignTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editAssignBusy}>
                {t.common.save}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Unassign Exercise Confirmation */}
      <ModalDialog
        open={Boolean(deleteAssignTarget)}
        onClose={() => !deleteAssignBusy && setDeleteAssignTarget(null)}
        title={t.classrooms.unassignConfirmTitle}
        subtitle={deleteAssignTarget?.title ?? ""}
      >
        <p className="text-sm text-vibe-sub">{t.classrooms.unassignConfirmBody}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button isDisabled={deleteAssignBusy} onClick={() => setDeleteAssignTarget(null)}>
            {t.common.cancel}
          </Button>
          <Button variation="destructive" isLoading={deleteAssignBusy} onClick={confirmDeleteAssignment}>
            <Trash2 className="mr-1.5 h-4 w-4" /> {t.classrooms.unassignBtn}
          </Button>
        </div>
      </ModalDialog>

      {/* Edit IELTS Assignment Modal */}
      <ModalDialog
        open={Boolean(editIeltsTarget)}
        onClose={() => !editIeltsBusy && setEditIeltsTarget(null)}
        title={t.classrooms.editAssignmentTitle}
      >
        <form onSubmit={saveEditIeltsAssignment}>
          <Flex direction="column" gap="1rem">
            <TextField
              label={t.classrooms.customTitleOptional}
              required
              value={editIeltsTitle}
              onChange={(e) => setEditIeltsTitle(e.target.value)}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField
                label={t.classrooms.openDateOptional}
                type="date"
                value={editIeltsOpen}
                onChange={(e) => setEditIeltsOpen(e.target.value)}
              />
              <TextField
                label={t.classrooms.dueDateOptional}
                type="date"
                value={editIeltsDue}
                onChange={(e) => setEditIeltsDue(e.target.value)}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="text-xs font-bold text-vibe-ink">{t.ielts.assignModesLabel}</div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={editIeltsAllowExam}
                    onChange={(e) => setEditIeltsAllowExam(e.target.checked)}
                  />
                  <span>{t.ielts.examMode}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={editIeltsAllowPractice}
                    onChange={(e) => setEditIeltsAllowPractice(e.target.checked)}
                  />
                  <span>{t.ielts.practiceMode}</span>
                </label>
              </div>
              <div className="flex flex-col justify-between gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <TextField
                  label={t.ielts.assignMaxAttemptsLabel}
                  type="number"
                  min={1}
                  max={20}
                  value={editIeltsMaxAttempts}
                  onChange={(e) => setEditIeltsMaxAttempts(e.target.value)}
                />
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={editIeltsShowKey}
                    onChange={(e) => setEditIeltsShowKey(e.target.checked)}
                  />
                  <span>{t.ielts.assignShowAnswerKeyLabel}</span>
                </label>
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
              <input
                type="checkbox"
                checked={editIeltsLockSections}
                onChange={(e) => setEditIeltsLockSections(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-bold text-vibe-ink">{t.classrooms.strictSectionLock}</span>
                <span className="text-vibe-sub">{t.classrooms.strictSectionLockDesc}</span>
              </span>
            </label>
            <Flex justifyContent="flex-end" wrap="wrap" gap="0.625rem">
              <Button isDisabled={editIeltsBusy} onClick={() => setEditIeltsTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editIeltsBusy}>
                {t.common.save}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      {/* Unassign IELTS Mock Test Confirmation */}
      <ModalDialog
        open={Boolean(deleteIeltsTarget)}
        onClose={() => !deleteIeltsBusy && setDeleteIeltsTarget(null)}
        title={t.classrooms.unassignConfirmTitle}
        subtitle={deleteIeltsTarget?.title ?? ""}
      >
        <p className="text-sm text-vibe-sub">{t.classrooms.unassignConfirmBody}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button isDisabled={deleteIeltsBusy} onClick={() => setDeleteIeltsTarget(null)}>
            {t.common.cancel}
          </Button>
          <Button variation="destructive" isLoading={deleteIeltsBusy} onClick={confirmDeleteIeltsAssignment}>
            <Trash2 className="mr-1.5 h-4 w-4" /> {t.classrooms.unassignBtn}
          </Button>
        </div>
      </ModalDialog>
    </div>
  );
}
