"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert, Button, SelectField, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { toInputDate, toInputTime } from "@/lib/classrooms/session-format";

export interface EditingSessionInput {
  id: string;
  title: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
}

export interface CreatedSessionPayload {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  creatorName: string;
  classroomId: string | null;
  classroomTitle: string | null;
  studentId: string | null;
  studentName: string | null;
}

export function SessionFormModal({
  open,
  onClose,
  title,
  subtitle,
  fixedStudent,
  fixedClassroom,
  initialDateStr,
  classrooms = [],
  students = [],
  editingSession = null,
  onCreated,
  onUpdated,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  fixedStudent?: { id: string; name: string };
  fixedClassroom?: { id: string; title: string };
  initialDateStr?: string;
  classrooms?: Array<{ id: string; title: string }>;
  students?: Array<{ id: string; name: string; email: string }>;
  editingSession?: EditingSessionInput | null;
  onCreated: (sessions: CreatedSessionPayload[]) => void;
  onUpdated?: (session: EditingSessionInput) => void;
}) {
  const { t } = useLocale();
  const isEditing = Boolean(editingSession);
  const isFixed = Boolean(fixedStudent || fixedClassroom);
  const [targetKind, setTargetKind] = useState<"student" | "classroom">(
    fixedClassroom
      ? "classroom"
      : fixedStudent || students.length > 0
        ? "student"
        : "classroom",
  );
  const [selectedStudentId, setSelectedStudentId] = useState(
    fixedStudent?.id ?? students[0]?.id ?? "",
  );
  const [selectedClassroomId, setSelectedClassroomId] = useState(
    fixedClassroom?.id ?? classrooms[0]?.id ?? "",
  );
  const [sessionTitle, setSessionTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dateStr, setDateStr] = useState(() => initialDateStr ?? toInputDate(new Date()));
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("20:30");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [repeatWeeks, setRepeatWeeks] = useState("1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingSession) {
      const s = new Date(editingSession.startsAt);
      const e = new Date(editingSession.endsAt);
      setSessionTitle(editingSession.title);
      setDescription(editingSession.description ?? "");
      setDateStr(toInputDate(s));
      setStartTime(toInputTime(s));
      setEndTime(toInputTime(e));
      setMeetingUrl(editingSession.meetingUrl ?? "");
      setLocation(editingSession.location ?? "");
      setRepeatWeeks("1");
    } else {
      setSessionTitle("");
      setDescription("");
      setDateStr(initialDateStr ?? toInputDate(new Date()));
      setStartTime("19:00");
      setEndTime("20:30");
      setMeetingUrl("");
      setLocation("");
      setRepeatWeeks("1");
      if (fixedStudent) {
        setTargetKind("student");
        setSelectedStudentId(fixedStudent.id);
      } else if (fixedClassroom) {
        setTargetKind("classroom");
        setSelectedClassroomId(fixedClassroom.id);
      } else {
        setSelectedStudentId((prev) => prev || students[0]?.id || "");
        setSelectedClassroomId((prev) => prev || classrooms[0]?.id || "");
      }
    }
  }, [open, fixedStudent, fixedClassroom, initialDateStr, editingSession, students, classrooms]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const startsAt = new Date(`${dateStr}T${startTime}`);
      const endsAt = new Date(`${dateStr}T${endTime}`);
      if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
        setError(t.classrooms.invalidSessionTimeError);
        setBusy(false);
        return;
      }

      if (editingSession) {
        const res = await fetch(`/api/sessions/${editingSession.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: sessionTitle.trim() || editingSession.title,
            description: description.trim(),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            meetingUrl: meetingUrl.trim() || null,
            location: location.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? t.classrooms.saveSessionError);
          return;
        }
        onUpdated?.({
          id: editingSession.id,
          title: data.session?.title ?? (sessionTitle.trim() || editingSession.title),
          description: data.session?.description ?? description.trim(),
          startsAt: data.session?.startsAt ?? startsAt.toISOString(),
          endsAt: data.session?.endsAt ?? endsAt.toISOString(),
          meetingUrl: data.session?.meetingUrl ?? (meetingUrl.trim() || null),
          location: data.session?.location ?? location.trim(),
        });
        onClose();
        return;
      }

      const isStudentTarget =
        !fixedClassroom && (Boolean(fixedStudent) || (targetKind === "student" && students.length > 0));
      const defaultTitle = fixedStudent
        ? `${t.schedule.oneOnOneDefaultTitle} — ${fixedStudent.name}`
        : isStudentTarget
          ? t.schedule.oneOnOneDefaultTitle
          : fixedClassroom?.title ?? t.classrooms.scheduledClassBadge;

      const payload = isStudentTarget
        ? {
            studentId: fixedStudent?.id ?? selectedStudentId,
            title: sessionTitle.trim() || defaultTitle,
            description: description.trim(),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            meetingUrl: meetingUrl.trim() || null,
            location: location.trim(),
            repeatWeeks: Number(repeatWeeks) || 1,
          }
        : {
            classroomId: fixedClassroom?.id ?? selectedClassroomId,
            title: sessionTitle.trim() || defaultTitle,
            description: description.trim(),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            meetingUrl: meetingUrl.trim() || null,
            location: location.trim(),
            repeatWeeks: Number(repeatWeeks) || 1,
          };

      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.classrooms.saveSessionError);
        return;
      }
      onCreated((data.sessions ?? []) as CreatedSessionPayload[]);
      setSessionTitle("");
      setDescription("");
      setMeetingUrl("");
      setLocation("");
      setRepeatWeeks("1");
      onClose();
    } catch {
      setError(t.classrooms.saveSessionError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalDialog open={open} onClose={onClose} title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {error && <Alert variation="error">{error}</Alert>}

        {!isEditing && !isFixed && students.length > 0 && classrooms.length > 0 && (
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-vibe-border bg-vibe-canvas p-1">
            <button
              type="button"
              onClick={() => setTargetKind("student")}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                targetKind === "student" ? "vibe-brand-bg" : "text-vibe-sub hover:text-vibe-ink"
              }`}
            >
              {t.schedule.typeOneOnOne}
            </button>
            <button
              type="button"
              onClick={() => setTargetKind("classroom")}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                targetKind === "classroom" ? "vibe-brand-bg" : "text-vibe-sub hover:text-vibe-ink"
              }`}
            >
              {t.exercises.scopeClassroom}
            </button>
          </div>
        )}

        {!isEditing && !isFixed && targetKind === "student" && students.length > 0 && (
          <SelectField
            label={t.exercises.selectStudentLabel}
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
          >
            {students.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.email})
              </option>
            ))}
          </SelectField>
        )}

        {!isEditing && !isFixed && (targetKind === "classroom" || students.length === 0) && classrooms.length > 0 && (
          <SelectField
            label={t.vocab.classroom}
            value={selectedClassroomId}
            onChange={(e) => setSelectedClassroomId(e.target.value)}
          >
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </SelectField>
        )}

        <TextField
          label={t.classrooms.sessionTitle}
          placeholder={
            fixedStudent
              ? `${t.schedule.oneOnOneDefaultTitle} — ${fixedStudent.name}`
              : t.classrooms.sessionTitlePh
          }
          value={sessionTitle}
          onChange={(e) => setSessionTitle(e.target.value)}
        />
        <div className="grid items-end gap-3 sm:grid-cols-3">
          <TextField
            label={t.classrooms.sessionDate}
            type="date"
            required
            value={dateStr}
            onChange={(e) => setDateStr(e.target.value)}
          />
          <TextField
            label={t.classrooms.startTime}
            type="time"
            required
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
          />
          <TextField
            label={t.classrooms.endTime}
            type="time"
            required
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
          />
        </div>
        <TextField
          label={t.classrooms.meetingLink}
          placeholder={t.classrooms.meetingLinkPh}
          value={meetingUrl}
          onChange={(e) => setMeetingUrl(e.target.value)}
        />
        <div className={isEditing ? "" : "grid items-end gap-3 sm:grid-cols-2"}>
          <TextField
            label={t.classrooms.locationLabel}
            placeholder={t.classrooms.locationPh}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          {!isEditing && (
            <SelectField
              label={t.classrooms.repeatWeekly}
              value={repeatWeeks}
              onChange={(e) => setRepeatWeeks(e.target.value)}
            >
              <option value="1">{t.classrooms.repeatOnce}</option>
              {[2, 4, 6, 8, 12, 16].map((w) => (
                <option key={w} value={String(w)}>
                  {w} {t.classrooms.repeatWeeksUnit}
                </option>
              ))}
            </SelectField>
          )}
        </div>
        <TextAreaField
          label={t.classrooms.descriptionLabel}
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button size="small" type="button" isDisabled={busy} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button size="small" type="submit" variation="primary" isLoading={busy}>
            {isEditing ? t.common.save : t.classrooms.scheduleSession}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
