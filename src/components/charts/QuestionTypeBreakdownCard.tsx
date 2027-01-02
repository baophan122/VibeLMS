"use client";

import { Card, Heading } from "@aws-amplify/ui-react";
import { Target } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  formatQuestionTypeLabel,
  type QuestionTypeStat,
} from "@/lib/ielts/question-type-analytics";

export function QuestionTypeBreakdownCard({
  stats,
  title,
  subtitle,
}: {
  stats: QuestionTypeStat[];
  title?: string;
  subtitle?: string;
}) {
  const { t, locale } = useLocale();

  if (stats.length === 0) return null;

  const skillShort = (skill: string) =>
    skill === "LISTENING"
      ? t.ielts.skillListening
      : skill === "READING"
        ? t.ielts.skillReading
        : skill;

  return (
    <Card variation="outlined" padding="0">
      <div className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <Heading level={5} className="font-bold">
              {title ?? t.analytics.questionTypesTitle}
            </Heading>
            <p className="mt-0.5 text-xs text-vibe-sub">
              {subtitle ?? t.analytics.questionTypesSub}
            </p>
          </div>
          <Target className="h-5 w-5 shrink-0 text-vibe-secondary" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {stats.map((row) => {
            const barClass =
              row.accuracyPct >= 75
                ? "bg-emerald-600"
                : row.accuracyPct >= 55
                  ? "bg-amber-500"
                  : "bg-rose-600";
            const pctClass =
              row.accuracyPct >= 75
                ? "text-emerald-700 dark:text-emerald-400"
                : row.accuracyPct >= 55
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-rose-700 dark:text-rose-400";

            return (
              <div
                key={row.type}
                className="rounded-xl border border-vibe-border bg-vibe-canvas p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-vibe-ink">
                      {formatQuestionTypeLabel(row.type, locale)}
                    </div>
                    {row.skills.length > 0 && (
                      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-vibe-dim">
                        {row.skills.map(skillShort).join(" · ")}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className={`font-mono font-tabular text-sm font-extrabold ${pctClass}`}>
                      {row.accuracyPct}%
                    </div>
                    <div className="font-mono font-tabular text-[10px] text-vibe-dim">
                      {row.correct}/{row.total}
                    </div>
                  </div>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={row.accuracyPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${formatQuestionTypeLabel(row.type, locale)}: ${row.accuracyPct}%`}
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-vibe-muted"
                >
                  <div
                    className={`h-full rounded-full transition-all ${barClass}`}
                    style={{ width: `${row.accuracyPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
