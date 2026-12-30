"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button } from "@aws-amplify/ui-react";
import { Trash2 } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";

export function IeltsDeleteTestButton({
  testId,
  testTitle,
  variant = "icon",
  redirectTo,
}: {
  testId: string;
  testTitle: string;
  variant?: "icon" | "button";
  redirectTo?: string;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/ielts/tests/${testId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? t.ielts.deleteTestError);
        return;
      }
      setOpen(false);
      if (redirectTo) {
        router.push(redirectTo);
      }
      router.refresh();
    } catch {
      setError(t.ielts.deleteTestError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {variant === "button" ? (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
          className="inline-flex min-h-[2.5rem] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-300"
        >
          <Trash2 className="h-4 w-4" />
          <span>{t.common.delete}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
          aria-label={`${t.common.delete} ${testTitle}`}
          title={t.common.delete}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50/70 text-red-600 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}

      <ModalDialog
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        title={t.ielts.deleteTestTitle}
        subtitle={testTitle}
      >
        <div className="space-y-4">
          {error && <Alert variation="error">{error}</Alert>}
          <p className="text-sm text-vibe-sub">{t.ielts.deleteTestBody}</p>
          <div className="flex justify-end gap-2.5">
            <Button isDisabled={busy} onClick={() => setOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variation="destructive" isLoading={busy} onClick={handleConfirm}>
              {t.common.delete}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </>
  );
}
