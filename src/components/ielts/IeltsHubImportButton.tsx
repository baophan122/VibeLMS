"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { IeltsImportModal } from "@/components/ielts/IeltsImportModal";
import type {
  AudienceClassroomOption,
  AudienceStudentOption,
} from "@/components/ui/AudienceSelector";

export function IeltsHubImportButton({
  classrooms = [],
  students = [],
}: {
  classrooms?: AudienceClassroomOption[];
  students?: AudienceStudentOption[];
}) {
  const { t } = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="vibe-btn-secondary"
      >
        <Upload className="h-4 w-4" /> {t.ielts.importMockTestBtn}
      </button>
      <IeltsImportModal
        open={open}
        onClose={() => setOpen(false)}
        mode="create-test"
        classrooms={classrooms}
        students={students}
        onCreatedTest={(newId) => {
          setOpen(false);
          router.push(`/ielts/${newId}/edit`);
          router.refresh();
        }}
      />
    </>
  );
}
