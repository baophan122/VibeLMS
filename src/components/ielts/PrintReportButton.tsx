"use client";

import { Button } from "@aws-amplify/ui-react";
import { Printer } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function PrintReportButton() {
  const { t } = useLocale();
  return (
    <Button size="small" onClick={() => window.print()} className="no-print">
      <Printer className="mr-1.5 h-3.5 w-3.5" /> {t.reports.printPdf}
    </Button>
  );
}
