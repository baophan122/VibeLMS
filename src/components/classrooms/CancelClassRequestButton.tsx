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

  async function handleCancel() {
    setBusy(true);
    try {
      const res = await fetch(`/api/classrooms/requests/${requestId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        onCancelled?.(requestId);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={handleCancel}
      className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-amber-400/60 bg-white/80 px-2.5 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
    >
      <X className="h-3 w-3" />
      {busy ? t.common.loading : t.classrooms.cancelRequestBtn}
    </button>
  );
}
