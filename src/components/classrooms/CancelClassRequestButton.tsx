"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function CancelClassRequestButton({
  requestId,
  onCancelled,
}: {
  requestId: string;
  onCancelled?: (id: string) => void;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/requests/${requestId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onCancelled?.(requestId);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data?.error ?? t.classrooms.requestActionFailed);
      }
    } catch {
      setError(t.classrooms.requestActionFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={handleCancel}
        className="vibe-btn-secondary vibe-btn-sm"
      >
        <X className="h-3.5 w-3.5" />
        {busy ? t.common.loading : t.classrooms.cancelRequestBtn}
      </button>
      {error && (
        <span role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </span>
      )}
    </span>
  );
}
