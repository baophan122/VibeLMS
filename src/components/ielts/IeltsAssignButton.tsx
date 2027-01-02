"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Flex, SelectField, TextField } from "@aws-amplify/ui-react";
import { Check, Send } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";

export function IeltsAssignButton({
  testId,
  testTitle,
  classrooms,
  defaultClassroomId = null,
  assignedClassroomNames = [],
}: {
  testId: string;
  testTitle: string;
  classrooms: Array<{ id: string; title: string }>;
  defaultClassroomId?: string | null;
  assignedClassroomNames?: string[];
}) {
  const router = useRouter();
  const { t } = useLocale();
  const resolvedDefault =
    (defaultClassroomId && classrooms.some((c) => c.id === defaultClassroomId)
      ? defaultClassroomId
      : classrooms[0]?.id) ?? "";

  const [open, setOpen] = useState(false);
  const [classroomId, setClassroomId] = useState(resolvedDefault);
  const [openAt, setOpenAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [allowExam, setAllowExam] = useState(true);
  const [allowPractice, setAllowPractice] = useState(true);
  const [showAnswerKey, setShowAnswerKey] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState("2");
  const [lockSections, setLockSections] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assigned, setAssigned] = useState(false);
  const assignedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (assignedTimerRef.current) clearTimeout(assignedTimerRef.current);
    };
  }, []);

  if (classrooms.length === 0) return null;

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    if (busy || !classroomId) return;
    if (!allowExam && !allowPractice) {
      setError(t.ielts.assignNeedOneModeError);
      return;
    }
    const attemptsNum = Math.max(1, Math.min(20, Math.round(Number(maxAttempts) || 2)));
    setBusy(true);
    setError(null);
    try {
      const openAtIso = openAt ? new Date(`${openAt}T00:00:00`).toISOString() : null;
      const dueAtIso = dueAt ? new Date(`${dueAt}T23:59:59`).toISOString() : null;
      const res = await fetch(`/api/ielts/tests/${testId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId,
          openAt: openAtIso,
          dueAt: dueAtIso,
          allowExam,
          allowPractice,
          showAnswerKey,
          maxAttempts: attemptsNum,
          lockSections,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t.classrooms.updateAssignmentError);
        return;
      }
      setOpen(false);
      setOpenAt("");
      setDueAt("");
      setAllowExam(true);
      setAllowPractice(true);
      setShowAnswerKey(true);
      setMaxAttempts("2");
      setLockSections(false);
      setAssigned(true);
      if (assignedTimerRef.current) clearTimeout(assignedTimerRef.current);
      assignedTimerRef.current = setTimeout(() => {
        assignedTimerRef.current = null;
        setAssigned(false);
      }, 3000);
      router.refresh();
    } catch {
      setError(t.classrooms.updateAssignmentError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setClassroomId(resolvedDefault);
          setOpen(true);
        }}
        className="vibe-btn-secondary vibe-btn-sm"
      >
        {assigned ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> {t.exercises.assignedBadge}
          </>
        ) : (
          <>
            <Send className="h-3.5 w-3.5 text-vibe-secondary" /> {t.exercises.assign}
          </>
        )}
      </button>

      <ModalDialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title={t.classrooms.assignMockTestTitle}
        subtitle={testTitle}
      >
        <form onSubmit={handleAssign}>
          <Flex direction="column" gap="1rem">
            {error && <Alert variation="error">{error}</Alert>}
            {assignedClassroomNames.length > 0 && (
              <div className="rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-xs text-vibe-sub">
                <span className="font-semibold text-vibe-ink">{t.ielts.alreadyAssignedToLabel}: </span>
                {assignedClassroomNames.join(", ")}
              </div>
            )}
            <SelectField
              label={t.vocab.classroom}
              value={classroomId}
              onChange={(e) => setClassroomId(e.target.value)}
            >
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </SelectField>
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

            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <div className="space-y-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3">
                <div className="text-xs font-bold text-vibe-ink">{t.ielts.assignModesLabel}</div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={allowExam}
                    onChange={(e) => setAllowExam(e.target.checked)}
                  />
                  <span>{t.ielts.examMode}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={allowPractice}
                    onChange={(e) => setAllowPractice(e.target.checked)}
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
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                />
                <label className="flex cursor-pointer items-center gap-2 text-xs text-vibe-sub">
                  <input
                    type="checkbox"
                    checked={showAnswerKey}
                    onChange={(e) => setShowAnswerKey(e.target.checked)}
                  />
                  <span>{t.ielts.assignShowAnswerKeyLabel}</span>
                </label>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
              <input
                type="checkbox"
                checked={lockSections}
                onChange={(e) => setLockSections(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-bold text-vibe-ink">{t.classrooms.strictSectionLock}</span>
                <span className="text-vibe-sub">{t.classrooms.strictSectionLockDesc}</span>
              </span>
            </label>
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
              <Button type="button" isDisabled={busy} onClick={() => setOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.classrooms.assignMockTestBtn}
              </Button>
            </div>
          </Flex>
        </form>
      </ModalDialog>
    </>
  );
}
