"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card } from "@aws-amplify/ui-react";
import { CheckCircle2, Flame, Pencil, Target } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function WeeklyGoalCard({
  reviewGoal: initialReviewGoal,
  daysGoal: initialDaysGoal,
  reviews7d,
  activeDays7d,
  editable = true,
}: {
  reviewGoal: number;
  daysGoal: number;
  reviews7d: number;
  activeDays7d: number;
  editable?: boolean;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [reviewGoal, setReviewGoal] = useState(initialReviewGoal);
  const [daysGoal, setDaysGoal] = useState(initialDaysGoal);
  const [editing, setEditing] = useState(false);
  const [draftReviews, setDraftReviews] = useState(String(initialReviewGoal));
  const [draftDays, setDraftDays] = useState(String(initialDaysGoal));
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const reviewPct = reviewGoal > 0 ? Math.min(100, Math.round((reviews7d / reviewGoal) * 100)) : 0;
  const daysPct = daysGoal > 0 ? Math.min(100, Math.round((activeDays7d / daysGoal) * 100)) : 0;
  const combinedPct = Math.round((reviewPct + daysPct) / 2);
  const goalReached = reviewPct >= 100 && daysPct >= 100;

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (combinedPct / 100) * circumference;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    const rawRev = Number(draftReviews.trim());
    if (!draftReviews.trim() || !Number.isInteger(rawRev) || rawRev < 5 || rawRev > 1000) {
      setReviewError(`${t.vocab.weeklyReviewsTarget}: 5–1000`);
      return;
    }
    const nextRev = rawRev;
    const nextDays = Math.max(1, Math.min(7, Number.parseInt(draftDays, 10) || 5));
    setBusy(true);
    setSaveError(null);
    setReviewError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weeklyReviewGoal: nextRev, weeklyDaysGoal: nextDays }),
      });
      if (res.ok) {
        setReviewGoal(nextRev);
        setDaysGoal(nextDays);
        setEditing(false);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setSaveError(data.error ?? t.vocab.weeklyGoalSaveError);
      }
    } catch {
      setSaveError(t.vocab.weeklyGoalSaveError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card variation="outlined" padding="0">
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            {/* Circular SVG progress ring */}
            <div className="relative h-16 w-16 shrink-0">
              <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  className="text-vibe-muted"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className={
                    goalReached
                      ? "text-emerald-500 transition-all duration-300"
                      : "text-vibe-brand transition-all duration-300"
                  }
                />
              </svg>
              <div className="font-tabular absolute inset-0 flex items-center justify-center font-mono text-xs font-extrabold text-vibe-ink">
                {combinedPct}%
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Target className="h-3.5 w-3.5 text-vibe-secondary" />
                <span className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
                  {t.vocab.weeklyGoalTitle}
                </span>
                {goalReached && (
                  <Badge size="small" variation="success">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" />
                      {t.vocab.weeklyGoalDone}
                    </span>
                  </Badge>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-vibe-sub">
                <span>
                  <strong className="font-mono font-tabular text-vibe-ink">
                    {reviews7d}/{reviewGoal}
                  </strong>{" "}
                  {t.vocab.reviewUnit}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-3 w-3 text-amber-500" />
                  <strong className="font-mono font-tabular text-vibe-ink">
                    {activeDays7d}/{daysGoal}
                  </strong>{" "}
                  {t.vocab.activeDaysUnit}
                </span>
              </div>
            </div>
          </div>

          {editable && !editing && (
            <button
              type="button"
              onClick={() => {
                setDraftReviews(String(reviewGoal));
                setDraftDays(String(daysGoal));
                setSaveError(null);
                setReviewError(null);
                setEditing(true);
              }}
              className="vibe-btn-secondary vibe-btn-sm"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t.vocab.editGoal}
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1 flex justify-between text-[11px] text-vibe-dim">
              <span>{t.vocab.weeklyReviewsLabel}</span>
              <span className="font-mono font-tabular font-bold text-vibe-ink">{reviewPct}%</span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-vibe-muted"
              role="progressbar"
              aria-valuenow={reviewPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t.vocab.weeklyReviewsLabel}
            >
              <div
                className="h-full rounded-full bg-vibe-primary transition-all"
                style={{ width: `${reviewPct}%` }}
              />
            </div>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[11px] text-vibe-dim">
              <span>{t.vocab.weeklyDaysLabel}</span>
              <span className="font-mono font-tabular font-bold text-vibe-ink">{daysPct}%</span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-vibe-muted"
              role="progressbar"
              aria-valuenow={daysPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t.vocab.weeklyDaysLabel}
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${daysPct}%` }}
              />
            </div>
          </div>
        </div>

        {saveError && (
          <div id="weekly-goal-save-error" className="mt-3">
            <Alert variation="error" isDismissible onDismiss={() => setSaveError(null)}>
              {saveError}
            </Alert>
          </div>
        )}

        {editing && (
          <form
            noValidate
            onSubmit={handleSave}
            className="mt-4 flex flex-wrap items-end gap-3 border-t border-vibe-border pt-3.5"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="weekly-goal-reviews-input"
                className="text-xs font-semibold text-vibe-sub"
              >
                {t.vocab.weeklyReviewsTarget}
              </label>
              <input
                id="weekly-goal-reviews-input"
                type="number"
                inputMode="numeric"
                min={5}
                max={1000}
                step={5}
                aria-invalid={Boolean(reviewError || saveError)}
                aria-describedby={
                  reviewError
                    ? "weekly-goal-reviews-error"
                    : saveError
                      ? "weekly-goal-save-error"
                      : undefined
                }
                value={draftReviews}
                onChange={(e) => {
                  setDraftReviews(e.target.value);
                  if (reviewError) setReviewError(null);
                }}
                className={`vibe-input vibe-input-sm w-28 font-mono font-tabular ${
                  reviewError ? "border-red-500 dark:border-red-500" : ""
                }`}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <label
                htmlFor="weekly-goal-days-select"
                className="text-xs font-semibold text-vibe-sub"
              >
                {t.vocab.weeklyDaysTarget}
              </label>
              <select
                id="weekly-goal-days-select"
                value={draftDays}
                onChange={(e) => setDraftDays(e.target.value)}
                className="vibe-select vibe-select-sm w-24 font-mono font-tabular"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={String(d)}>
                    {d} / 7
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="small"
                onClick={() => {
                  setSaveError(null);
                  setReviewError(null);
                  setEditing(false);
                }}
              >
                {t.common.cancel}
              </Button>
              <Button size="small" type="submit" variation="primary" isLoading={busy}>
                {t.common.save}
              </Button>
            </div>
            {reviewError && (
              <p
                id="weekly-goal-reviews-error"
                role="alert"
                className="w-full text-xs font-medium text-red-600 dark:text-red-400"
              >
                {reviewError}
              </p>
            )}
          </form>
        )}
      </div>
    </Card>
  );
}
