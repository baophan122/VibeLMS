"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Flex, SelectField, TextField } from "@aws-amplify/ui-react";
import { Check, Send } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";

export function IeltsAssignButton({
  testId,
  testTitle,
  classrooms,
}: {
  testId: string;
  testTitle: string;
  classrooms: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [classroomId, setClassroomId] = useState(classrooms[0]?.id ?? "");
  const [openAt, setOpenAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [lockSections, setLockSections] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assigned, setAssigned] = useState(false);

  if (classrooms.length === 0) return null;

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    if (!classroomId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          classroomId,
          openAt: openAt || null,
          dueAt: dueAt || null,
          allowExam: true,
          allowPractice: true,
          lockSections,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.classrooms.unableEnrollError);
        return;
      }
      setOpen(false);
      setOpenAt("");
      setDueAt("");
      setLockSections(false);
      setAssigned(true);
      window.setTimeout(() => setAssigned(false), 3000);
      router.refresh();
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
          setOpen(true);
        }}
        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--vibe-secondary,#0E7490)]/30 bg-[var(--vibe-secondary,#0E7490)]/10 px-2.5 py-1 text-xs font-semibold text-[#0E7490] transition hover:opacity-85 dark:text-[#67E8F9] sm:min-h-0"
      >
        {assigned ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" /> {t.exercises.assignedBadge}
          </>
        ) : (
          <>
            <Send className="h-3 w-3" /> {t.exercises.assign}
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
            <label className="flex items-start gap-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3 text-xs">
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
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button isDisabled={busy} onClick={() => setOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                {t.classrooms.assignMockTestBtn}
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </>
  );
}
