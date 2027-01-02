"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@aws-amplify/ui-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { ClassroomDeleteResourcePolicy } from "@/lib/classrooms/delete-classroom";

export interface ClassroomResourceCounts {
  materials: number;
  vocabDecks: number;
  audienceExercises: number;
  audienceIeltsTests: number;
}

export function ClassroomDeleteModal({
  open,
  onClose,
  onConfirm,
  classroomTitle,
  counts = null,
  countsLoading = false,
  busy = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (policy: ClassroomDeleteResourcePolicy) => void;
  classroomTitle: string;
  counts?: ClassroomResourceCounts | null;
  countsLoading?: boolean;
  busy?: boolean;
}) {
  const { t, locale } = useLocale();
  const radioName = useId();
  const [policy, setPolicy] = useState<ClassroomDeleteResourcePolicy>("keep_private");

  useEffect(() => {
    if (open) {
      setPolicy("keep_private");
    }
  }, [open]);

  const summaryText = counts
    ? (() => {
        let text = t.classrooms.deleteResourceSummary
          .replace("{materials}", String(counts.materials))
          .replace("{vocabDecks}", String(counts.vocabDecks))
          .replace("{exercises}", String(counts.audienceExercises))
          .replace("{tests}", String(counts.audienceIeltsTests));
        if (locale === "en") {
          if (counts.materials === 1) text = text.replace(/\b1 materials\b/, "1 material");
          if (counts.vocabDecks === 1) text = text.replace(/\b1 vocab decks\b/, "1 vocab deck");
          if (counts.audienceExercises === 1) text = text.replace(/\b1 exercises\b/, "1 exercise");
          if (counts.audienceIeltsTests === 1) text = text.replace(/\b1 IELTS tests\b/, "1 IELTS test");
        }
        return text;
      })()
    : null;

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={t.classrooms.deleteModalTitle}
      subtitle={classroomTitle}
    >
      <div className="space-y-4">
        <p className="text-sm text-vibe-sub">{t.classrooms.deleteModalWarning}</p>

        {(countsLoading || summaryText) && (
          <div className="rounded-lg border border-vibe-border bg-vibe-canvas px-3.5 py-2.5 font-tabular text-xs font-medium text-vibe-sub">
            {countsLoading ? t.classrooms.deleteModalLoadingCounts : summaryText}
          </div>
        )}

        <div className="space-y-2.5" role="radiogroup" aria-label={t.classrooms.deleteModalTitle}>
          <label
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
              policy === "keep_private"
                ? "border-vibe-primary bg-[var(--vibe-primary-soft,rgba(29,78,137,0.08))]"
                : "border-vibe-border bg-vibe-surface hover:bg-vibe-muted"
            }`}
          >
            <input
              type="radio"
              name={radioName}
              value="keep_private"
              checked={policy === "keep_private"}
              disabled={busy}
              onChange={() => setPolicy("keep_private")}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--vibe-primary)]"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-vibe-ink">
                {t.classrooms.deleteKeepPrivateTitle}
              </div>
              <p className="mt-0.5 text-xs text-vibe-sub">
                {t.classrooms.deleteKeepPrivateDesc}
              </p>
            </div>
          </label>

          <label
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
              policy === "delete"
                ? "border-red-500 bg-red-50/70 dark:border-red-700 dark:bg-red-950/30"
                : "border-vibe-border bg-vibe-surface hover:bg-vibe-muted"
            }`}
          >
            <input
              type="radio"
              name={radioName}
              value="delete"
              checked={policy === "delete"}
              disabled={busy}
              onChange={() => setPolicy("delete")}
              className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
            />
            <div className="min-w-0">
              <div className="text-sm font-bold text-red-700 dark:text-red-400">
                {t.classrooms.deletePurgeTitle}
              </div>
              <p className="mt-0.5 text-xs text-vibe-sub">
                {t.classrooms.deletePurgeDesc}
              </p>
            </div>
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
          <Button type="button" isDisabled={busy} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            type="button"
            variation="destructive"
            isLoading={busy}
            onClick={() => onConfirm(policy)}
          >
            {t.classrooms.deleteConfirmBtn}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
