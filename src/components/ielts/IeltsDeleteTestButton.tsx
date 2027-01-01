"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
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
          className="vibe-btn-danger"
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
          className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}

      <ConfirmDialog
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        onConfirm={handleConfirm}
        title={t.ielts.deleteTestTitle}
        subtitle={testTitle}
        body={error ? `${t.ielts.deleteTestBody}\n\n${error}` : t.ielts.deleteTestBody}
        confirmLabel={t.common.delete}
        busy={busy}
        destructive
      />
    </>
  );
}
