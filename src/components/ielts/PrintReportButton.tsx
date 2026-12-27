"use client";

import { Button } from "@aws-amplify/ui-react";
import { Printer } from "lucide-react";

export function PrintReportButton() {
  return (
    <Button size="small" onClick={() => window.print()} className="no-print">
      <Printer className="mr-1.5 h-3.5 w-3.5" /> Print / Save PDF
    </Button>
  );
}
