"use client";

import { useLocale } from "@/components/providers/LocaleProvider";

export default function IeltsRunnerLoading() {
  const { t } = useLocale();

  return (
    <div
      className="flex min-h-screen flex-col bg-vibe-canvas text-vibe-ink"
      aria-busy="true"
      aria-label={t.ielts.loadingExam}
    >
      <span className="sr-only" role="status" aria-live="polite">
        {t.ielts.loadingExam}
      </span>
      <header className="flex h-16 items-center justify-between gap-4 border-b border-vibe-border bg-vibe-surface px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="vibe-skeleton h-8 w-8 rounded-lg" />
          <div className="space-y-1.5">
            <div className="vibe-skeleton h-4 w-44" />
            <div className="vibe-skeleton h-3 w-28" />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="vibe-skeleton h-9 w-24 rounded-lg" />
          <div className="vibe-skeleton h-9 w-28 rounded-lg" />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-7xl flex-1 gap-5 p-4 sm:p-6 lg:grid-cols-2">
        <div className="vibe-card space-y-3 p-5">
          <div className="vibe-skeleton h-5 w-48" />
          <div className="vibe-skeleton h-4 w-full" />
          <div className="vibe-skeleton h-4 w-11/12" />
          <div className="vibe-skeleton h-4 w-10/12" />
          <div className="vibe-skeleton h-40 w-full" />
        </div>
        <div className="vibe-card space-y-4 p-5">
          <div className="vibe-skeleton h-5 w-40" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="vibe-skeleton h-20 w-full" />
          ))}
        </div>
      </main>
    </div>
  );
}
