"use client";

import { Printer } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function PrintReportButton() {
  const { t } = useLocale();
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="vibe-btn-secondary vibe-btn-sm no-print"
    >
      <Printer className="h-3.5 w-3.5" /> {t.reports.printPdf}
    </button>
  );
}
