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
      className="vibe-btn-secondary vibe-btn-sm"
    >
      <X className="h-3.5 w-3.5" />
      {busy ? t.common.loading : t.classrooms.cancelRequestBtn}
    </button>
  );
}
