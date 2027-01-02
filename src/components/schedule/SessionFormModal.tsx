"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Alert, Button, SelectField, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { Plus, X } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { toInputDate, toInputTime } from "@/lib/classrooms/session-format";
import type {
  SessionResourceItem,
  SessionResourceType,
} from "@/lib/classrooms/lesson-bundle";

export interface EditingSessionInput {
  id: string;
  title: string;
  description?: string;
  lessonSummary?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  resources?: SessionResourceItem[];
}

export interface CreatedSessionPayload {
  id: string;
  title: string;
  description: string;
  lessonSummary?: string;
  startsAt: string;
  endsAt: string;
  meetingUrl: string | null;
  location: string;
  creatorName: string;
  classroomId: string | null;
  classroomTitle: string | null;
  studentId: string | null;
  studentName: string | null;
  resources?: SessionResourceItem[];
}

interface ResourceOptionCatalog {
  materials: Array<{ id: string; title: string; kind: string }>;
  vocabDecks: Array<{ id: string; title: string; topicTag: string }>;
  exercises: Array<{ id: string; title: string; skill: string }>;
  ieltsTests: Array<{ id: string; title: string; module: string }>;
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
  const attachResourcesId = useId();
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
  const [lessonSummary, setLessonSummary] = useState("");
  const [dateStr, setDateStr] = useState(() => initialDateStr ?? toInputDate(new Date()));
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("20:30");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [repeatWeeks, setRepeatWeeks] = useState("1");
  const [attachedResources, setAttachedResources] = useState<
    Array<{ resourceType: SessionResourceType; resourceId: string; title: string }>
  >([]);
  const [pickerType, setPickerType] = useState<SessionResourceType>("MATERIAL");
  const [pickerId, setPickerId] = useState("");
  const [catalog, setCatalog] = useState<ResourceOptionCatalog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasTimeRangeError = (() => {
    if (!dateStr || !startTime || !endTime) return false;
    const s = new Date(`${dateStr}T${startTime}`);
    const e = new Date(`${dateStr}T${endTime}`);
    return !Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && e <= s;
  })();

  useEffect(() => {
    if (!open || catalog) return;
    let cancelled = false;
    void fetch("/api/sessions/resource-options")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) {
          setCatalog(data as ResourceOptionCatalog);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, catalog]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPickerId("");
    if (editingSession) {
      const s = new Date(editingSession.startsAt);
      const e = new Date(editingSession.endsAt);
      setSessionTitle(editingSession.title);
      setDescription(editingSession.description ?? "");
      setLessonSummary(editingSession.lessonSummary ?? "");
      setAttachedResources(
        (editingSession.resources ?? []).map((r) => ({
          resourceType: r.resourceType,
          resourceId: r.resourceId,
          title: r.title,
        })),
      );
      setDateStr(toInputDate(s));
      setStartTime(toInputTime(s));
      setEndTime(toInputTime(e));
      setMeetingUrl(editingSession.meetingUrl ?? "");
      setLocation(editingSession.location ?? "");
      setRepeatWeeks("1");
    } else {
      setSessionTitle("");
      setDescription("");
      setLessonSummary("");
      setAttachedResources([]);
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

  const pickerOptions =
    pickerType === "MATERIAL"
      ? (catalog?.materials ?? []).map((m) => ({ id: m.id, title: m.title }))
      : pickerType === "VOCAB_DECK"
        ? (catalog?.vocabDecks ?? []).map((d) => ({ id: d.id, title: d.title }))
        : pickerType === "EXERCISE"
          ? (catalog?.exercises ?? []).map((e) => ({ id: e.id, title: e.title }))
          : (catalog?.ieltsTests ?? []).map((tItem) => ({ id: tItem.id, title: tItem.title }));

  function handleAttachSelected() {
    if (!pickerId) return;
    const match = pickerOptions.find((o) => o.id === pickerId);
    if (!match) return;
    setAttachedResources((prev) => {
      if (prev.some((p) => p.resourceType === pickerType && p.resourceId === pickerId)) {
        return prev;
      }
      return [...prev, { resourceType: pickerType, resourceId: pickerId, title: match.title }];
    });
    setPickerId("");
  }

  function resourceTypeBadgeLabel(rt: SessionResourceType): string {
    switch (rt) {
      case "MATERIAL":
        return t.schedule.resourceTypeMaterial;
      case "VOCAB_DECK":
        return t.schedule.resourceTypeVocab;
      case "EXERCISE":
        return t.schedule.resourceTypeExercise;
      case "IELTS_TEST":
        return t.schedule.resourceTypeIelts;
    }
  }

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

      const resourceInputs = attachedResources.map((r) => ({
        resourceType: r.resourceType,
        resourceId: r.resourceId,
      }));

      if (editingSession) {
        const res = await fetch(`/api/sessions/${editingSession.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: sessionTitle.trim() || editingSession.title,
            description: description.trim(),
            lessonSummary: lessonSummary.trim(),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            meetingUrl: meetingUrl.trim() || null,
            location: location.trim(),
            resources: resourceInputs,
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
          lessonSummary: data.session?.lessonSummary ?? lessonSummary.trim(),
          startsAt: data.session?.startsAt ?? startsAt.toISOString(),
          endsAt: data.session?.endsAt ?? endsAt.toISOString(),
          meetingUrl: data.session?.meetingUrl ?? (meetingUrl.trim() || null),
          location: data.session?.location ?? location.trim(),
          resources: (data.session?.resources ?? []) as SessionResourceItem[],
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
            lessonSummary: lessonSummary.trim(),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            meetingUrl: meetingUrl.trim() || null,
            location: location.trim(),
            repeatWeeks: Number(repeatWeeks) || 1,
            resources: resourceInputs,
          }
        : {
            classroomId: fixedClassroom?.id ?? selectedClassroomId,
            title: sessionTitle.trim() || defaultTitle,
            description: description.trim(),
            lessonSummary: lessonSummary.trim(),
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            meetingUrl: meetingUrl.trim() || null,
            location: location.trim(),
            repeatWeeks: Number(repeatWeeks) || 1,
            resources: resourceInputs,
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
          <div className="vibe-segmented grid w-full grid-cols-2" role="group" aria-label={t.exercises.assignScopeLabel}>
            <button
              type="button"
              aria-pressed={targetKind === "student"}
              onClick={() => setTargetKind("student")}
              className={`vibe-segmented-btn ${targetKind === "student" ? "vibe-segmented-btn-active" : ""}`}
            >
              {t.schedule.typeOneOnOne}
            </button>
            <button
              type="button"
              aria-pressed={targetKind === "classroom"}
              onClick={() => setTargetKind("classroom")}
              className={`vibe-segmented-btn ${targetKind === "classroom" ? "vibe-segmented-btn-active" : ""}`}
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
        <div className="grid items-end gap-3 sm:grid-cols-3 [&>*]:min-w-0">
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
            hasError={hasTimeRangeError}
            errorMessage={
              hasTimeRangeError ? t.classrooms.invalidSessionTimeError : undefined
            }
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
          />
        </div>
        <TextField
          label={t.classrooms.meetingLink}
          type="url"
          inputMode="url"
          placeholder={t.classrooms.meetingLinkPh}
          value={meetingUrl}
          onChange={(e) => setMeetingUrl(e.target.value)}
        />
        <div className={isEditing ? "" : "grid items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0"}>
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

        <div className="space-y-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5">
          <div className="text-xs font-bold uppercase tracking-wider text-vibe-secondary">
            {t.schedule.lessonBundleTitle}
          </div>
          <TextAreaField
            label={t.schedule.lessonSummaryLabel}
            placeholder={t.schedule.lessonSummaryPh}
            rows={2}
            value={lessonSummary}
            onChange={(e) => setLessonSummary(e.target.value)}
          />
          <div className="space-y-2">
            <label
              htmlFor={attachResourcesId}
              className="block text-xs font-semibold text-vibe-ink"
            >
              {t.schedule.attachResourcesLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <select
                id={attachResourcesId}
                aria-label={t.schedule.attachResourcesLabel}
                value={pickerType}
                onChange={(e) => {
                  setPickerType(e.target.value as SessionResourceType);
                  setPickerId("");
                }}
                className="vibe-select vibe-select-sm w-auto"
              >
                <option value="MATERIAL">{t.schedule.resourceTypeMaterial}</option>
                <option value="VOCAB_DECK">{t.schedule.resourceTypeVocab}</option>
                <option value="EXERCISE">{t.schedule.resourceTypeExercise}</option>
                <option value="IELTS_TEST">{t.schedule.resourceTypeIelts}</option>
              </select>
              <select
                aria-label={t.schedule.selectResourcePlaceholder}
                value={pickerId}
                onChange={(e) => setPickerId(e.target.value)}
                className="vibe-select vibe-select-sm min-w-[160px] flex-1"
              >
                <option value="">{t.schedule.selectResourcePlaceholder}</option>
                {pickerOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!pickerId}
                onClick={handleAttachSelected}
                className="vibe-btn-secondary vibe-btn-sm disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.schedule.addResourceBtn}
              </button>
            </div>

            {attachedResources.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {attachedResources.map((item) => (
                  <span
                    key={`${item.resourceType}:${item.resourceId}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-vibe-border bg-vibe-surface pl-2.5 pr-1 py-0.5 text-xs text-vibe-ink"
                  >
                    <span className="shrink-0 font-bold text-vibe-brand">
                      {resourceTypeBadgeLabel(item.resourceType)}:
                    </span>
                    <span className="truncate">{item.title}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachedResources((prev) =>
                          prev.filter(
                            (p) =>
                              !(
                                p.resourceType === item.resourceType &&
                                p.resourceId === item.resourceId
                              ),
                          ),
                        )
                      }
                      aria-label={t.schedule.removeResource}
                      title={t.schedule.removeResource}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-ghost"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-vibe-dim">{t.schedule.noResourcesAttached}</p>
            )}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
          <Button type="button" isDisabled={busy} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button type="submit" variation="primary" isLoading={busy}>
            {isEditing ? t.common.save : t.classrooms.scheduleSession}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
