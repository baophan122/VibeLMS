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
    <Card variation="outlined" padding="0">
      <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 lg:grid-cols-[auto_1fr] lg:items-stretch lg:gap-6">
        {/* Left: 12-Week Activity Heatmap */}
        <div className="flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-vibe-sub">
              {showIcon && <Flame className="h-3.5 w-3.5 text-amber-500" />}
              <span>{headingText}</span>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-semibold text-vibe-dim lg:hidden">
              <span>{t.vocab.less}</span>
              <span className="h-2.5 w-2.5 rounded-[2px] bg-vibe-muted" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-200 dark:bg-emerald-900" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-400 dark:bg-emerald-700" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-600 dark:bg-emerald-500" />
              <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-800 dark:bg-emerald-300" />
              <span>{t.vocab.more}</span>
            </div>
          </div>

          {/* Mobile compact 3-up summary strip */}
          <div className="grid grid-cols-3 divide-x divide-vibe-border rounded-xl border border-vibe-border bg-vibe-canvas text-center lg:hidden">
            <div className="px-2 py-2">
              <div className="font-tabular font-mono text-base font-extrabold leading-tight text-vibe-ink">
                {streakStats.totalReviews}
              </div>
              <div className="mt-0.5 truncate text-[10px] font-medium text-vibe-dim">
                {t.vocab.totalReviewsLabel}
              </div>
            </div>
            <div className="px-2 py-2">
              <div className="font-tabular font-mono text-base font-extrabold leading-tight text-vibe-ink">
                {streakStats.currentStreak}
              </div>
              <div className="mt-0.5 truncate text-[10px] font-medium text-vibe-dim">
                {t.vocab.currentStreak}
              </div>
            </div>
            <div className="px-2 py-2">
              <div className="font-tabular text-base font-extrabold leading-tight text-vibe-ink">
                <span className="font-mono">{streakStats.longestStreak}</span>
                <span className="text-xs font-bold text-vibe-sub">{t.vocab.daysShort}</span>
              </div>
              <div className="mt-0.5 truncate text-[10px] font-medium text-vibe-dim">
                {t.vocab.bestStreak}
              </div>
            </div>
          </div>

          {/* Desktop inline summary line */}
          <div className="hidden text-xs text-vibe-dim lg:block">
            <strong className="font-mono font-tabular text-vibe-ink">{streakStats.totalReviews}</strong>{" "}
            {t.vocab.totalReviewsLabel} ·{" "}
            <strong className="font-mono font-tabular text-vibe-ink">{streakStats.currentStreak}</strong>{" "}
            {t.vocab.currentStreak} · {t.vocab.bestStreak}{" "}
            <strong className="font-tabular text-vibe-ink">
              <span className="font-mono">{streakStats.longestStreak}</span>
              {t.vocab.daysShort}
            </strong>
          </div>

          {/* Heatmap Grid: fills container neatly on mobile, compact fixed grid on desktop */}
          <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0">
            <div className="mx-auto w-full max-w-[320px] lg:mx-0 lg:w-max lg:max-w-none">
              <div className="grid auto-cols-fr grid-flow-col grid-rows-7 gap-1 lg:auto-cols-auto">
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
                      className={`aspect-square w-full rounded-[3px] lg:h-3 lg:w-3 lg:rounded-[2px] ${bg}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="hidden items-center gap-1 text-[10px] font-semibold text-vibe-dim lg:flex">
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
          <div className="flex flex-col justify-between gap-3 border-t border-vibe-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div className="flex flex-wrap items-baseline justify-between gap-1">
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
                {t.vocab.learningRateTitle}
              </div>
              <div className="hidden text-xs text-vibe-dim sm:block">
                {t.vocab.past30Days} · {t.vocab.past7Days} · {t.vocab.past3Days}
              </div>
            </div>

            <div className="grid flex-1 grid-cols-3 divide-x divide-vibe-border rounded-xl border border-vibe-border bg-vibe-canvas">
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
                  <div key={rate.days} className="flex min-w-0 flex-col justify-between p-2.5 sm:p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-[11px] font-semibold text-vibe-sub sm:text-xs">
                      <span className="truncate">{label}</span>
                      <span
                        className={`font-mono font-tabular text-[10px] font-bold sm:text-[11px] ${
                          rate.consistencyPct > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-vibe-dim"
                        }`}
                      >
                        {rate.consistencyPct}%
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
                      <span className="font-tabular font-mono text-xl font-extrabold leading-none text-vibe-ink sm:text-2xl">
                        {paceText}
                      </span>
                      <span className="text-[10px] font-medium leading-tight text-vibe-dim sm:text-xs">
                        {t.vocab.reviewUnit}
                        {t.vocab.perDayUnit}
                      </span>
                    </div>
                    <div className="mt-2.5 sm:mt-3">
                      <div
                        className="h-1.5 overflow-hidden rounded-full bg-vibe-muted"
                        role="progressbar"
                        aria-valuenow={rate.consistencyPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${t.vocab.learningRateTitle} — ${label}`}
                      >
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all"
                          style={{ width: `${rate.consistencyPct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 text-[10px] leading-snug text-vibe-dim sm:text-[11px]">
                        <span className="hidden sm:inline">
                          <span className="font-mono font-tabular">{rate.reviews}</span> {t.vocab.reviewUnit} ·{" "}
                        </span>
                        <span className="font-mono font-tabular">
                          {rate.activeDays}/{rate.days}
                        </span>{" "}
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
