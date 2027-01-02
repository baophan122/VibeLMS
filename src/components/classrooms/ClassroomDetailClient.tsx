"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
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
  Eye,
} from "lucide-react";
import { ConfirmDialog, ModalDialog, SkillBadge, StatusBadge } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import { parseSelectedGroupIds } from "@/lib/ielts/attempt-scope";
import { formatDateShort } from "@/lib/utils";

interface AssignableTestSection {
  id: string;
  skill: string;
  groups: Array<{ id: string; title: string }>;
}

interface AnnouncementCommentItem {
  id: string;
  body: string;
  createdAt: string;
  authorId: string | null;
  authorName: string | null;
  authorRole: string | null;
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
    assignedGroupIds?: string[] | null;
    totalGroupCount?: number;
    sections?: AssignableTestSection[];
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
  availableTests: Array<{
    id: string;
    title: string;
    module: string;
    sections?: AssignableTestSection[];
  }>;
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
  const deletedUserLabel =
    (t.common as Record<string, string>).deletedUser ??
    (locale === "vi" ? "Người dùng đã xóa" : "Deleted user");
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
  const [editIeltsScopeMode, setEditIeltsScopeMode] = useState<"FULL" | "PARTIAL">("FULL");
  const [editIeltsSelectedGroupIds, setEditIeltsSelectedGroupIds] = useState<string[]>([]);
  const [editIeltsErr, setEditIeltsErr] = useState<string | null>(null);
  const [editIeltsBusy, setEditIeltsBusy] = useState(false);
  const [deleteIeltsTarget, setDeleteIeltsTarget] = useState<(typeof ieltsAssignments)[number] | null>(null);
  const [deleteIeltsBusy, setDeleteIeltsBusy] = useState(false);
  const [deletingReplyIds, setDeletingReplyIds] = useState<Set<string>>(() => new Set());
  const deletingReplyIdsRef = useRef<Set<string>>(new Set());
  const [pinningAnnIds, setPinningAnnIds] = useState<Set<string>>(() => new Set());
  const pinningAnnIdsRef = useRef<Set<string>>(new Set());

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
    if (replyBusyId === announcementId) return;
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
    if (deletingReplyIdsRef.current.has(commentId)) return;
    deletingReplyIdsRef.current.add(commentId);
    setDeletingReplyIds((prev) => {
      const next = new Set(prev);
      next.add(commentId);
      return next;
    });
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
        setStreamError(data?.error ?? t.classrooms.deleteReplyError);
      }
    } catch {
      setStreamError(t.classrooms.deleteReplyError);
    } finally {
      deletingReplyIdsRef.current.delete(commentId);
      setDeletingReplyIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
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
  const [testScopeMode, setTestScopeMode] = useState<"FULL" | "PARTIAL">("FULL");
  const [testSelectedGroupIds, setTestSelectedGroupIds] = useState<string[]>(() =>
    (availableTests[0]?.sections ?? []).flatMap((s) => s.groups.map((g) => g.id)),
  );
  const [err, setErr] = useState<string | null>(null);

  const selectedTestSections =
    availableTests.find((item) => item.id === selectedTestId)?.sections ?? [];
  const selectedTestAllGroupIds = selectedTestSections.flatMap((s) => s.groups.map((g) => g.id));

  const editIeltsSections = editIeltsTarget
    ? editIeltsTarget.sections && editIeltsTarget.sections.length > 0
      ? editIeltsTarget.sections
      : (availableTests.find((item) => item.id === editIeltsTarget.testId)?.sections ?? [])
    : [];
  const editIeltsAllGroupIds = editIeltsSections.flatMap((s) => s.groups.map((g) => g.id));

  function renderScopePicker(opts: {
    sections: AssignableTestSection[];
    scopeMode: "FULL" | "PARTIAL";
    selectedIds: string[];
    onModeChange: (next: "FULL" | "PARTIAL") => void;
    onSelectedChange: (next: string[]) => void;
    locked?: boolean;
  }) {
    const allIds = opts.sections.flatMap((s) => s.groups.map((g) => g.id));
    if (allIds.length <= 1) return null;

    const toggleGroup = (groupId: string) => {
      if (opts.locked) return;
      opts.onSelectedChange(
        opts.selectedIds.includes(groupId)
          ? opts.selectedIds.filter((id) => id !== groupId)
          : [...opts.selectedIds, groupId],
      );
    };

    const toggleSection = (secIds: string[]) => {
      if (opts.locked) return;
      const allIn = secIds.every((id) => opts.selectedIds.includes(id));
      opts.onSelectedChange(
        allIn
          ? opts.selectedIds.filter((id) => !secIds.includes(id))
          : Array.from(new Set([...opts.selectedIds, ...secIds])),
      );
    };

    return (
      <div className="space-y-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-vibe-ink">{t.ielts.assignScopeLabel}</div>
          <div className="vibe-segmented" role="group" aria-label={t.ielts.assignScopeLabel}>
            <button
              type="button"
              disabled={opts.locked}
              aria-pressed={opts.scopeMode === "FULL"}
              onClick={() => opts.onModeChange("FULL")}
              className={`vibe-segmented-btn ${
                opts.scopeMode === "FULL" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {t.ielts.assignScopeFull}
            </button>
            <button
              type="button"
              disabled={opts.locked}
              aria-pressed={opts.scopeMode === "PARTIAL"}
              onClick={() => {
                if (opts.scopeMode !== "PARTIAL") {
                  opts.onSelectedChange(allIds);
                  opts.onModeChange("PARTIAL");
                }
              }}
              className={`vibe-segmented-btn ${
                opts.scopeMode === "PARTIAL" ? "vibe-segmented-btn-active" : ""
              }`}
            >
              {t.ielts.assignScopePartial}
            </button>
          </div>
        </div>

        {opts.scopeMode === "PARTIAL" && (
          <div className="space-y-2">
            <div className="font-tabular text-xs text-vibe-sub">
              {t.ielts.assignScopeSelectedSummary
                .replace("{selected}", String(opts.selectedIds.length))
                .replace("{total}", String(allIds.length))}
            </div>
            <div className="max-h-52 space-y-2 overflow-y-auto pr-0.5">
              {opts.sections.map((sec) => {
                const secIds = sec.groups.map((g) => g.id);
                const secSelectedCount = secIds.filter((id) =>
                  opts.selectedIds.includes(id),
                ).length;
                const allSecSelected = secIds.length > 0 && secSelectedCount === secIds.length;
                const unitLabel =
                  sec.skill === "READING"
                    ? t.ielts.passageUnit
                    : sec.skill === "WRITING"
                      ? t.ielts.taskUnit
                      : t.ielts.partUnit;
                return (
                  <div
                    key={sec.id}
                    className="rounded-lg border border-vibe-border bg-vibe-surface p-2.5"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-xs font-bold uppercase tracking-wider text-vibe-secondary sm:min-h-0">
                        <input
                          type="checkbox"
                          disabled={opts.locked}
                          checked={allSecSelected}
                          onChange={() => toggleSection(secIds)}
                        />
                        <span>{skillLabel(sec.skill)}</span>
                      </label>
                      <span className="font-mono font-tabular text-[11px] text-vibe-dim">
                        {secSelectedCount}/{secIds.length}
                      </span>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {sec.groups.map((grp, gi) => {
                        const checked = opts.selectedIds.includes(grp.id);
                        const grpLabel = grp.title.trim() || `${unitLabel} ${gi + 1}`;
                        return (
                          <label
                            key={grp.id}
                            className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs text-vibe-ink hover:bg-vibe-muted sm:min-h-0"
                          >
                            <input
                              type="checkbox"
                              disabled={opts.locked}
                              checked={checked}
                              onChange={() => toggleGroup(grp.id)}
                            />
                            <span className="truncate">{grpLabel}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  async function postAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (posting || !annTitle.trim() || !annBody.trim()) return;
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
    if (pinningAnnIdsRef.current.has(a.id)) return;
    pinningAnnIdsRef.current.add(a.id);
    setPinningAnnIds((prev) => {
      const next = new Set(prev);
      next.add(a.id);
      return next;
    });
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
        setStreamError(data?.error ?? t.classrooms.updateAnnouncementError);
      }
    } catch {
      setStreamError(t.classrooms.updateAnnouncementError);
    } finally {
      pinningAnnIdsRef.current.delete(a.id);
      setPinningAnnIds((prev) => {
        const next = new Set(prev);
        next.delete(a.id);
        return next;
      });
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
      setEditIeltsErr(t.ielts.assignNeedOneModeError);
      return;
    }
    const canEditScope = editIeltsAllGroupIds.length > 1 && editIeltsTarget.attemptCount === 0;
    if (canEditScope && editIeltsScopeMode === "PARTIAL" && editIeltsSelectedGroupIds.length === 0) {
      setEditIeltsErr(t.ielts.assignScopeRequiredError);
      return;
    }
    setEditIeltsBusy(true);
    setEditIeltsErr(null);
    setStreamError(null);
    try {
      const openAtPayload = editIeltsOpen.trim() || null;
      const dueAtPayload = editIeltsDue.trim() || null;
      const assignedGroupIdsPayload = canEditScope
        ? editIeltsScopeMode === "PARTIAL" &&
          editIeltsSelectedGroupIds.length < editIeltsAllGroupIds.length
          ? editIeltsSelectedGroupIds
          : null
        : undefined;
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
          ...(assignedGroupIdsPayload !== undefined
            ? { assignedGroupIds: assignedGroupIdsPayload }
            : {}),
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
                  assignedGroupIds: parseSelectedGroupIds(data.assignment.assignedGroupIdsJson),
                }
              : item,
          ),
        );
        setEditIeltsTarget(null);
        router.refresh();
      } else {
        setEditIeltsErr(data.error ?? t.classrooms.updateAssignmentError);
      }
    } catch {
      setEditIeltsErr(t.classrooms.updateAssignmentError);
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
    if (assignBusy || !selectedExId) return;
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
        setErr(data?.error ?? t.classrooms.updateAssignmentError);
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
    } catch {
      setErr(t.classrooms.updateAssignmentError);
    } finally {
      setAssignBusy(false);
    }
  }

  async function handleAssignTest(e: FormEvent) {
    e.preventDefault();
    if (assignBusy || !selectedTestId) return;
    if (!testAllowExam && !testAllowPractice) {
      setErr(t.ielts.assignNeedOneModeError);
      return;
    }
    const canScope = selectedTestAllGroupIds.length > 1;
    if (canScope && testScopeMode === "PARTIAL" && testSelectedGroupIds.length === 0) {
      setErr(t.ielts.assignScopeRequiredError);
      return;
    }
    setAssignBusy(true);
    setErr(null);
    try {
      const openAtPayload = testOpenAt.trim() || null;
      const dueAtPayload = testDueAt.trim() || null;
      const assignedGroupIds =
        canScope &&
        testScopeMode === "PARTIAL" &&
        testSelectedGroupIds.length < selectedTestAllGroupIds.length
          ? testSelectedGroupIds
          : null;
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
          assignedGroupIds,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data?.error ?? t.classrooms.updateAssignmentError);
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
      setTestScopeMode("FULL");
      setTestSelectedGroupIds(selectedTestAllGroupIds);
      router.refresh();
    } catch {
      setErr(t.classrooms.updateAssignmentError);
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
                    <Megaphone className="h-4 w-4 text-vibe-brand" />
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
                    {a.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-vibe-secondary" />}
                    <span className="text-sm font-bold text-vibe-ink">{a.title}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="mr-1 text-[11px] text-vibe-dim">{formatDateShort(a.createdAt, locale)}</span>
                    {isTeacher && (
                      <>
                        <button
                          type="button"
                          disabled={pinningAnnIds.has(a.id)}
                          onClick={() => void togglePinAnnouncement(a)}
                          className={`vibe-icon-btn vibe-icon-btn-sm ${
                            a.pinned
                              ? "border-vibe-teal/40 bg-vibe-teal/10 text-vibe-secondary"
                              : ""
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
                          className="vibe-icon-btn vibe-icon-btn-sm"
                          title={t.classrooms.editAnnouncement}
                          aria-label={t.classrooms.editAnnouncement}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteAnnTarget(a)}
                          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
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
                            <span
                              className={
                                c.authorName
                                  ? "font-bold text-vibe-ink"
                                  : "font-semibold italic text-vibe-dim"
                              }
                            >
                              {c.authorName ?? deletedUserLabel}
                            </span>
                            <span className="ml-1.5 text-[10px] text-vibe-dim">
                              {formatDateShort(c.createdAt, locale)}
                            </span>
                            <p className="mt-0.5 break-words text-vibe-sub">{c.body}</p>
                          </div>
                          {(isTeacher || (c.authorId !== null && currentUserId === c.authorId)) && (
                            <button
                              type="button"
                              disabled={deletingReplyIds.has(c.id)}
                              onClick={() => void deleteReply(a.id, c.id)}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost hover:text-red-600 dark:hover:text-red-400"
                              aria-label={t.classrooms.deleteReplyLabel}
                              title={t.classrooms.deleteReplyLabel}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      enterKeyHint="send"
                      aria-label={t.classrooms.addCommentPlaceholder}
                      placeholder={t.classrooms.addCommentPlaceholder}
                      value={replyDrafts[a.id] ?? ""}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === "Enter") {
                          e.preventDefault();
                          postReply(a.id);
                        }
                      }}
                      className="vibe-input vibe-input-sm flex-1"
                    />
                    <Button
                      type="button"
                      size="small"
                      isDisabled={!(replyDrafts[a.id] ?? "").trim() || replyBusyId === a.id}
                      onClick={() => postReply(a.id)}
                    >
                      <MessageSquare className="mr-1 h-3.5 w-3.5" /> {t.classrooms.postComment}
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
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <Heading level={5} className="font-bold">
                  {t.classrooms.upcomingClasses}
                </Heading>
              </div>
              <Link
                href={`/classrooms/${classroom.id}/calendar`}
                className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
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
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 font-tabular text-xs text-vibe-sub">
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
                          className="vibe-btn-primary vibe-btn-sm mt-2.5"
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
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-vibe-brand" />
                <Heading level={5} className="font-bold">
                  {t.classrooms.exercisesLabel}
                </Heading>
              </div>
              {isTeacher && (
                <Button
                  type="button"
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
                      <Link href={href} prefetch={false} className="block">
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
                            <span className="font-tabular font-semibold">{a.submittedCount} {t.classrooms.submittedUnit}</span>
                          ) : a.mySubmission ? (
                            <StatusBadge status={a.mySubmission.status} />
                          ) : (
                            <span className="font-semibold text-vibe-brand">{t.classrooms.startArrow}</span>
                          )}
                        </div>
                      </Link>
                      {isTeacher && (
                        <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-vibe-border/70 pt-2">
                          <Link
                            href={`/exercises/${a.exerciseId}/preview?assignmentId=${a.id}`}
                            className="vibe-btn-secondary vibe-btn-sm"
                          >
                            <Eye className="h-3.5 w-3.5" /> {t.exercises.previewBtn}
                          </Link>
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
                            className="vibe-btn-secondary vibe-btn-sm"
                          >
                            <Pencil className="h-3.5 w-3.5" /> {t.common.edit}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteAssignTarget(a)}
                            className="vibe-btn-danger vibe-btn-sm"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> {t.classrooms.unassignBtn}
                          </button>
                        </div>
                      )}
                      {canRetake && (
                        <div className="mt-2 flex justify-end border-t border-vibe-border/70 pt-2">
                          <Link
                            href={`/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`}
                            prefetch={false}
                            className="vibe-link inline-flex min-h-[40px] items-center text-xs sm:min-h-0"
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
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-vibe-secondary" />
                <Heading level={5} className="font-bold">
                  {t.classrooms.ieltsMockTests}
                </Heading>
              </div>
              {isTeacher && classroom.isIeltsClass && (
                <Button
                  type="button"
                  size="small"
                  variation="link"
                  onClick={() => {
                    setErr(null);
                    setTestScopeMode("FULL");
                    setTestSelectedGroupIds(selectedTestAllGroupIds);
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
                    className="rounded-lg border border-vibe-border bg-vibe-canvas p-3 transition hover:border-vibe-teal"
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
                      {ia.assignedGroupIds &&
                        ia.assignedGroupIds.length > 0 &&
                        (ia.totalGroupCount ?? 0) > ia.assignedGroupIds.length && (
                          <div className="mt-1.5">
                            <span className="inline-flex items-center rounded-full border border-vibe-border bg-vibe-surface px-2 py-0.5 font-tabular text-[11px] font-semibold text-vibe-secondary">
                              {t.ielts.assignedScopeBadge
                                .replace("{count}", String(ia.assignedGroupIds.length))
                                .replace(
                                  "{total}",
                                  String(ia.totalGroupCount ?? ia.assignedGroupIds.length),
                                )}
                            </span>
                          </div>
                        )}
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-vibe-sub">
                        <span>
                          {ia.dueAt
                            ? `${t.classrooms.duePrefix} ${formatDateShort(ia.dueAt, locale)}`
                            : formatDateShort(null, locale)}
                        </span>
                        <span className="font-semibold text-vibe-secondary">
                          {isTeacher
                            ? `${ia.attemptCount} ${pickCountUnit(ia.attemptCount, t.classrooms.attemptSingular, t.classrooms.attemptsUnit, locale)}`
                            : t.classrooms.openLobbyArrow}
                        </span>
                      </div>
                    </Link>
                    {isTeacher && (
                      <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5 border-t border-vibe-border/70 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            const iaSections =
                              ia.sections && ia.sections.length > 0
                                ? ia.sections
                                : (availableTests.find((item) => item.id === ia.testId)
                                    ?.sections ?? []);
                            const allIds = iaSections.flatMap((s) => s.groups.map((g) => g.id));
                            const isPartialAssigned = Boolean(
                              ia.assignedGroupIds &&
                                ia.assignedGroupIds.length > 0 &&
                                ia.assignedGroupIds.length < allIds.length,
                            );
                            setEditIeltsErr(null);
                            setEditIeltsTarget(ia);
                            setEditIeltsTitle(ia.title);
                            setEditIeltsOpen(ia.openAt ? ia.openAt.slice(0, 10) : "");
                            setEditIeltsDue(ia.dueAt ? ia.dueAt.slice(0, 10) : "");
                            setEditIeltsAllowExam(ia.allowExam);
                            setEditIeltsAllowPractice(ia.allowPractice);
                            setEditIeltsShowKey(ia.showAnswerKey ?? true);
                            setEditIeltsMaxAttempts(String(ia.maxAttempts ?? 2));
                            setEditIeltsLockSections(ia.lockSections ?? false);
                            setEditIeltsScopeMode(isPartialAssigned ? "PARTIAL" : "FULL");
                            setEditIeltsSelectedGroupIds(
                              isPartialAssigned && ia.assignedGroupIds
                                ? ia.assignedGroupIds
                                : allIds,
                            );
                          }}
                          className="vibe-btn-secondary vibe-btn-sm"
                        >
                          <Pencil className="h-3.5 w-3.5" /> {t.common.edit}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteIeltsTarget(ia)}
                          className="vibe-btn-danger vibe-btn-sm"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> {t.classrooms.unassignBtn}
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
                  className="vibe-btn-primary vibe-btn-sm mt-3"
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
            <div className="grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
            <div className="grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <TextField
                label={t.exercises.timeLimitMinLabel}
                type="number"
                inputMode="numeric"
                min={1}
                max={300}
                value={timeLimitMin}
                onChange={(e) => setTimeLimitMin(e.target.value)}
              />
              <TextField
                label={t.classrooms.maxAttemptsLabel}
                type="number"
                inputMode="numeric"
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
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setAssignExOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy} isDisabled={!selectedExId}>
                {t.classrooms.assignToClass}
              </Button>
            </div>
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
                  className="vibe-btn-primary vibe-btn-sm mt-3"
                >
                  {t.classrooms.createTestLink} →
                </Link>
              </div>
            ) : (
              <div className="min-w-0">
                <SelectField
                  label={t.classrooms.ieltsTestLabel}
                  value={selectedTestId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedTestId(nextId);
                    const nextSections =
                      availableTests.find((item) => item.id === nextId)?.sections ?? [];
                    setTestScopeMode("FULL");
                    setTestSelectedGroupIds(
                      nextSections.flatMap((s) => s.groups.map((g) => g.id)),
                    );
                    setErr(null);
                  }}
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
            {renderScopePicker({
              sections: selectedTestSections,
              scopeMode: testScopeMode,
              selectedIds: testSelectedGroupIds,
              onModeChange: (next) => {
                setTestScopeMode(next);
                setErr(null);
              },
              onSelectedChange: (next) => {
                setTestSelectedGroupIds(next);
                setErr(null);
              },
            })}
            <div className="grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
                  inputMode="numeric"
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
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" onClick={() => setAssignTestOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={assignBusy} isDisabled={!selectedTestId}>
                {t.classrooms.assignMockTestBtn}
              </Button>
            </div>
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
              label={t.classrooms.announcementTitleLabel}
              required
              value={editAnnTitle}
              onChange={(e) => setEditAnnTitle(e.target.value)}
            />
            <TextAreaField
              label={t.classrooms.announcementBodyLabel}
              required
              rows={4}
              value={editAnnBody}
              onChange={(e) => setEditAnnBody(e.target.value)}
            />
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" isDisabled={editAnnBusy} onClick={() => setEditAnnTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editAnnBusy}>
                {t.common.save}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      {/* Delete Announcement Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteAnnTarget)}
        onClose={() => setDeleteAnnTarget(null)}
        onConfirm={confirmDeleteAnnouncement}
        title={t.classrooms.deleteAnnouncementConfirmTitle}
        subtitle={deleteAnnTarget?.title ?? ""}
        body={t.classrooms.deleteAnnouncementConfirmBody}
        busy={deleteAnnBusy}
      />

      {/* Edit Exercise Assignment Modal */}
      <ModalDialog
        open={Boolean(editAssignTarget)}
        onClose={() => !editAssignBusy && setEditAssignTarget(null)}
        title={t.classrooms.editAssignmentTitle}
      >
        <form onSubmit={saveEditAssignment}>
          <Flex direction="column" gap="1rem">
            <TextField
              label={t.classrooms.assignmentTitleLabel}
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
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <TextField
                label={t.exercises.timeLimitMinLabel}
                type="number"
                inputMode="numeric"
                min={1}
                max={300}
                value={editAssignTimeLimit}
                onChange={(e) => setEditAssignTimeLimit(e.target.value)}
              />
              <TextField
                label={t.classrooms.maxAttemptsLabel}
                type="number"
                inputMode="numeric"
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
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" isDisabled={editAssignBusy} onClick={() => setEditAssignTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editAssignBusy}>
                {t.common.save}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      {/* Unassign Exercise Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteAssignTarget)}
        onClose={() => setDeleteAssignTarget(null)}
        onConfirm={confirmDeleteAssignment}
        title={t.classrooms.unassignConfirmTitle}
        subtitle={deleteAssignTarget?.title ?? ""}
        body={t.classrooms.unassignConfirmBody}
        confirmLabel={t.classrooms.unassignBtn}
        busy={deleteAssignBusy}
      />

      {/* Edit IELTS Assignment Modal */}
      <ModalDialog
        open={Boolean(editIeltsTarget)}
        onClose={() => !editIeltsBusy && setEditIeltsTarget(null)}
        title={t.classrooms.editAssignmentTitle}
      >
        <form onSubmit={saveEditIeltsAssignment}>
          <Flex direction="column" gap="1rem">
            {editIeltsErr && <Alert variation="error">{editIeltsErr}</Alert>}
            <TextField
              label={t.classrooms.assignmentTitleLabel}
              required
              value={editIeltsTitle}
              onChange={(e) => setEditIeltsTitle(e.target.value)}
            />
            {renderScopePicker({
              sections: editIeltsSections,
              scopeMode: editIeltsScopeMode,
              selectedIds: editIeltsSelectedGroupIds,
              locked: Boolean(editIeltsTarget && editIeltsTarget.attemptCount > 0),
              onModeChange: (next) => {
                setEditIeltsScopeMode(next);
                setEditIeltsErr(null);
              },
              onSelectedChange: (next) => {
                setEditIeltsSelectedGroupIds(next);
                setEditIeltsErr(null);
              },
            })}
            <div className="grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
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
                  inputMode="numeric"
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
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" isDisabled={editIeltsBusy} onClick={() => setEditIeltsTarget(null)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={editIeltsBusy}>
                {t.common.save}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>

      {/* Unassign IELTS Mock Test Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteIeltsTarget)}
        onClose={() => setDeleteIeltsTarget(null)}
        onConfirm={confirmDeleteIeltsAssignment}
        title={t.classrooms.unassignConfirmTitle}
        subtitle={deleteIeltsTarget?.title ?? ""}
        body={t.classrooms.unassignConfirmBody}
        confirmLabel={t.classrooms.unassignBtn}
        busy={deleteIeltsBusy}
      />
    </div>
  );
}
