"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert, Badge, Card, Heading } from "@aws-amplify/ui-react";
import {
  Calendar,
  CheckSquare,
  Clock,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  Video,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { SessionAttendanceModal } from "@/components/classrooms/SessionAttendanceModal";
import { SessionFormModal, type EditingSessionInput } from "@/components/schedule/SessionFormModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateShort } from "@/lib/utils";
import {
  formatSessionTimeRange,
  getAttendanceBadgeMeta,
} from "@/lib/classrooms/session-format";
import type { AttendanceStatus } from "@/lib/classrooms/attendance";
import type { SessionResourceItem } from "@/lib/classrooms/lesson-bundle";
import { SessionBundleChips } from "@/components/schedule/SessionBundleChips";

export interface StudentDirectSessionItem {
  id: string;
  title: string;
  description: string;
  lessonSummary?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  classroomId: string | null;
  classroomTitle: string | null;
  canEdit?: boolean;
  attendanceStatus: AttendanceStatus | null;
  resources?: SessionResourceItem[];
}

export function StudentSessionsCard({
  studentId,
  studentName,
  canManage,
  initialSessions,
}: {
  studentId: string;
  studentName: string;
  canManage: boolean;
  initialSessions: StudentDirectSessionItem[];
}) {
  const { t, locale } = useLocale();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const [sessions, setSessions] = useState<StudentDirectSessionItem[]>(initialSessions);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<EditingSessionInput | null>(null);
  const [attTarget, setAttTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StudentDirectSessionItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/sessions/${deleteTarget.id}`, { method: "DELETE" });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== deleteTarget.id));
        setDeleteTarget(null);
      } else {
        const data = await res.json().catch(() => ({}));
        setActionError(data.error ?? t.classrooms.deleteSessionError);
        setDeleteTarget(null);
      }
    } catch {
      setActionError(t.classrooms.deleteSessionError);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Card variation="outlined" padding="1.25rem">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-vibe-secondary" />
            <Heading level={5} className="font-bold">
              {t.schedule.studentSessionsTitle}
            </Heading>
            {sessions.length > 0 && <Badge size="small">{sessions.length}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/schedule"
              className="vibe-btn-ghost vibe-btn-sm"
            >
              {t.schedule.openFullSchedule}
            </Link>
            {canManage && (
              <button
                type="button"
                className="vibe-btn-primary vibe-btn-sm"
                onClick={() => setModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                {t.schedule.scheduleOneOnOne}
              </button>
            )}
          </div>
        </div>

        {actionError && (
          <Alert variation="error" isDismissible onDismiss={() => setActionError(null)}>
            {actionError}
          </Alert>
        )}

        {sessions.length === 0 ? (
          <p className="text-sm text-vibe-sub">{t.schedule.noSessionsForStudent}</p>
        ) : (
          <div className="divide-y divide-vibe-border">
            {sessions.slice(0, 8).map((s) => {
              const att = getAttendanceBadgeMeta(s.attendanceStatus, t.attendance);
              const isDirect = !s.classroomId;
              return (
                <div key={s.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-vibe-ink">{s.title}</span>
                      <Badge size="small" variation={isDirect ? "info" : undefined}>
                        {s.classroomTitle ?? t.roles.oneOnOne}
                      </Badge>
                      {att && (
                        <Badge size="small" variation={att.variation}>
                          {att.text}
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-vibe-sub">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDateShort(s.startsAt, locale, mounted ? null : "UTC")} ·{" "}
                        {formatSessionTimeRange(s.startsAt, s.endsAt, locale, !mounted)}
                      </span>
                      {s.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {s.location}
                        </span>
                      )}
                    </div>
                    <SessionBundleChips lessonSummary={s.lessonSummary} resources={s.resources} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {s.meetingUrl && (
                      <a
                        href={s.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="vibe-btn-primary vibe-btn-sm"
                      >
                        <Video className="h-3.5 w-3.5" />
                        {t.classrooms.joinMeeting}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setAttTarget({ id: s.id, title: s.title })}
                        className="vibe-btn-secondary vibe-btn-sm"
                      >
                        <CheckSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        {t.attendance.markBtn}
                      </button>
                    )}
                    {canManage && isDirect && (s.canEdit ?? true) && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSession({
                            id: s.id,
                            title: s.title,
                            description: s.description,
                            lessonSummary: s.lessonSummary,
                            startsAt: s.startsAt,
                            endsAt: s.endsAt,
                            meetingUrl: s.meetingUrl,
                            location: s.location,
                            resources: s.resources,
                          });
                          setModalOpen(true);
                        }}
                        className="vibe-icon-btn vibe-icon-btn-sm"
                        aria-label={t.classrooms.editSession}
                        title={t.classrooms.editSession}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canManage && isDirect && (s.canEdit ?? true) && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                        aria-label={t.common.delete}
                        title={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <SessionFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingSession(null);
        }}
        title={editingSession ? t.classrooms.editSession : t.schedule.scheduleOneOnOne}
        subtitle={studentName}
        fixedStudent={{ id: studentId, name: studentName }}
        editingSession={editingSession}
        onCreated={(created) => {
          setSessions((prev) =>
            [
              ...prev,
              ...created.map((s) => ({
                id: s.id,
                title: s.title,
                description: s.description,
                lessonSummary: s.lessonSummary,
                startsAt: s.startsAt,
                endsAt: s.endsAt,
                meetingUrl: s.meetingUrl,
                location: s.location,
                classroomId: s.classroomId,
                classroomTitle: s.classroomTitle,
                canEdit: true,
                attendanceStatus: null,
                resources: s.resources,
              })),
            ].sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime()),
          );
        }}
        onUpdated={(updated) => {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === updated.id
                ? {
                    ...s,
                    title: updated.title,
                    description: updated.description ?? s.description,
                    lessonSummary: updated.lessonSummary ?? s.lessonSummary,
                    startsAt: updated.startsAt,
                    endsAt: updated.endsAt,
                    meetingUrl: updated.meetingUrl,
                    location: updated.location,
                    resources: updated.resources ?? s.resources,
                  }
                : s,
            ),
          );
          setEditingSession(null);
        }}
      />

      <SessionAttendanceModal
        open={Boolean(attTarget)}
        sessionId={attTarget?.id ?? null}
        sessionTitle={attTarget?.title ?? ""}
        onClose={() => setAttTarget(null)}
        onSaved={(sid, saved) => {
          const rec = saved.find((a) => a.studentId === studentId);
          if (rec) {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === sid ? { ...s, attendanceStatus: rec.status as AttendanceStatus } : s,
              ),
            );
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title={t.classrooms.deleteSessionConfirm}
        subtitle={deleteTarget?.title ?? ""}
        body={t.classrooms.deleteSessionConfirmBody}
        busy={deleting}
      />
    </Card>
  );
}
