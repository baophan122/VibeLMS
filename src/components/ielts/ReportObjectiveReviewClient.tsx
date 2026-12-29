"use client";

import { useState } from "react";
import { Badge, Card, Heading } from "@aws-amplify/ui-react";
import { CheckCircle2, Flag, XCircle } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export interface ReportObjectiveQuestion {
  id: string;
  questionNumber: number | null;
  ok: boolean;
  flagged: boolean;
  overridden: boolean;
  userAnswer: string;
  expectedAnswer: string | null;
}

export interface ReportObjectiveSection {
  id: string;
  skill: string;
  band: number | null;
  groups: Array<{
    id: string;
    title: string;
    right: number;
    total: number;
  }>;
  questions: ReportObjectiveQuestion[];
}

export function ReportObjectiveReviewClient({
  sections,
}: {
  sections: ReportObjectiveSection[];
}) {
  const { t } = useLocale();
  const [filter, setFilter] = useState<"ALL" | "WRONG" | "FLAGGED">("ALL");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level={4} className="font-bold">
          {t.ielts.objectiveReviewTitle}
        </Heading>
        <div className="flex gap-1.5">
          {(
            [
              { key: "ALL", label: t.ielts.filterAll },
              { key: "WRONG", label: t.ielts.filterWrong },
              { key: "FLAGGED", label: t.ielts.filterFlagged },
            ] as const
          ).map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                filter === f.key
                  ? "vibe-brand-bg"
                  : "border border-vibe-border bg-vibe-canvas text-vibe-sub hover:text-vibe-ink"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {sections.map((sec) => {
        const shown = sec.questions.filter((q) => {
          if (filter === "WRONG") return !q.ok;
          if (filter === "FLAGGED") return q.flagged;
          return true;
        });

        return (
          <Card key={sec.id} variation="outlined" padding="1.25rem">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <Heading level={5} className="font-bold">
                {sec.skill === "LISTENING" ? t.ielts.skillListening : t.ielts.skillReading}
              </Heading>
              <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
                {t.reports.bandPrefix} {sec.band != null ? sec.band.toFixed(1) : "—"}
              </Badge>
            </div>

            <div className="mb-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {sec.groups.map((g) => {
                const pct = g.total > 0 ? Math.round((g.right / g.total) * 100) : 0;
                return (
                  <div key={g.id} className="rounded-lg border border-vibe-border bg-vibe-canvas p-2.5">
                    <div className="truncate text-[11px] font-bold text-vibe-sub">{g.title}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-xs font-bold">
                      <span>
                        {g.right}/{g.total}
                      </span>
                      <span
                        className={
                          pct >= 70
                            ? "text-emerald-600"
                            : pct >= 50
                              ? "text-amber-600"
                              : "text-red-600"
                        }
                      >
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-vibe-muted">
                      <div
                        className={`h-full ${
                          pct >= 70 ? "bg-emerald-600" : pct >= 50 ? "bg-amber-500" : "bg-red-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {shown.length === 0 ? (
              <p className="py-3 text-center text-xs text-vibe-sub">—</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {shown.map((q) => (
                  <div
                    key={q.id}
                    className={`rounded-lg border p-2.5 text-xs ${
                      q.ok
                        ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30"
                        : "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30"
                    }`}
                  >
                    <div className="flex items-center justify-between font-bold">
                      <span className="inline-flex items-center gap-1 font-mono">
                        Q{q.questionNumber}
                        {q.flagged && <Flag className="h-3 w-3 text-amber-600" />}
                        {q.overridden && (
                          <span className="text-[9px] text-amber-700">({t.ielts.adjustedShort})</span>
                        )}
                      </span>
                      {q.ok ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-600" />
                      )}
                    </div>
                    <div className="mt-1 truncate text-vibe-sub">
                      {t.ielts.youPrefix}: {q.userAnswer || "—"}
                    </div>
                    {!q.ok && q.expectedAnswer && (
                      <div className="mt-0.5 truncate font-semibold text-emerald-700 dark:text-emerald-400">
                        {t.ielts.keyPrefix}: {q.expectedAnswer}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
