"use client";

import { Card } from "@aws-amplify/ui-react";
import { Flame } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { StreakStats } from "@/lib/vocab/streak";

export function VocabActivityCard({
  streakStats,
  title,
  showIcon = false,
}: {
  streakStats: StreakStats;
  title?: string;
  showIcon?: boolean;
}) {
  const { t } = useLocale();
  const headingText = title ?? t.vocab.heatmapTitle;

  return (
    <Card variation="outlined" padding="1.25rem">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr] lg:items-stretch">
        {/* Left: 12-Week Activity Heatmap */}
        <div className="flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
              {showIcon && <Flame className="h-3.5 w-3.5 text-amber-500" />}
              <span>{headingText}</span>
            </div>
            <div className="mt-0.5 text-xs text-vibe-dim">
              {streakStats.totalReviews} {t.vocab.totalReviewsLabel} ·{" "}
              <strong className="text-vibe-ink">{streakStats.currentStreak}</strong>{" "}
              {t.vocab.currentStreak} · {t.vocab.bestStreak}{" "}
              <strong className="text-vibe-ink">
                {streakStats.longestStreak}
                {t.vocab.daysShort}
              </strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
              {streakStats.heatmap.map((day) => {
                const bg =
                  day.level === 0
                    ? "bg-vibe-muted"
                    : day.level === 1
                      ? "bg-emerald-200 dark:bg-emerald-900"
                      : day.level === 2
                        ? "bg-emerald-400 dark:bg-emerald-700"
                        : day.level === 3
                          ? "bg-emerald-600 dark:bg-emerald-500"
                          : "bg-emerald-800 dark:bg-emerald-300";
                return (
                  <span
                    key={day.dateKey}
                    aria-label={`${day.dateKey}: ${day.count} ${t.vocab.reviewUnit}`}
                    title={`${day.dateKey}: ${day.count} ${t.vocab.reviewUnit}`}
                    className={`h-3 w-3 rounded-[2px] ${bg}`}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1 text-[10px] font-semibold text-vibe-dim">
            <span>{t.vocab.less}</span>
            <span className="h-2.5 w-2.5 rounded-[2px] bg-vibe-muted" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-200 dark:bg-emerald-900" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-400 dark:bg-emerald-700" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-600 dark:bg-emerald-500" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-800 dark:bg-emerald-300" />
            <span>{t.vocab.more}</span>
          </div>
        </div>

        {/* Right: 30d / 7d / 3d Learning Rate */}
        {streakStats.learningRates && (
          <div className="flex flex-col justify-between gap-3 border-t border-vibe-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
                {t.vocab.learningRateTitle}
              </div>
              <div className="mt-0.5 text-xs text-vibe-dim">
                {t.vocab.past30Days} · {t.vocab.past7Days} · {t.vocab.past3Days}
              </div>
            </div>

            <div className="grid flex-1 grid-cols-1 divide-y divide-vibe-border rounded-xl border border-vibe-border bg-vibe-canvas sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {(
                [
                  { label: t.vocab.past30Days, rate: streakStats.learningRates.d30 },
                  { label: t.vocab.past7Days, rate: streakStats.learningRates.d7 },
                  { label: t.vocab.past3Days, rate: streakStats.learningRates.d3 },
                ] as const
              ).map(({ label, rate }) => {
                const paceText = Number.isInteger(rate.perDay)
                  ? String(rate.perDay)
                  : rate.perDay.toFixed(1);
                return (
                  <div key={rate.days} className="flex flex-col justify-between p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-vibe-sub">
                      <span>{label}</span>
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          rate.consistencyPct > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-vibe-dim"
                        }`}
                      >
                        {rate.consistencyPct}%
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="font-mono text-2xl font-extrabold leading-none text-vibe-ink">
                        {paceText}
                      </span>
                      <span className="text-xs font-medium text-vibe-dim">
                        {t.vocab.reviewUnit}
                        {t.vocab.perDayUnit}
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="h-1.5 overflow-hidden rounded-full bg-vibe-muted">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${rate.consistencyPct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 text-[11px] text-vibe-dim">
                        {rate.reviews} {t.vocab.reviewUnit} · {rate.activeDays}/{rate.days}{" "}
                        {t.vocab.activeDaysUnit}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
