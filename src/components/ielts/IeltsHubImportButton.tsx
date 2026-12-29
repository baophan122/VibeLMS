"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { IeltsImportModal } from "@/components/ielts/IeltsImportModal";

export function IeltsHubImportButton() {
  const { t } = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="vibe-btn-secondary px-4 py-2 text-sm"
      >
        <Upload className="h-4 w-4" /> {t.ielts.importMockTestBtn}
      </button>
      <IeltsImportModal
        open={open}
        onClose={() => setOpen(false)}
        mode="create-test"
        onCreatedTest={(newId) => {
          setOpen(false);
          router.push(`/ielts/${newId}/edit`);
          router.refresh();
        }}
      />
    </>
  );
}
