"use client";

import { useLocale } from "@/components/providers/LocaleProvider";

export default function AppLoading() {
  const { t } = useLocale();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="space-y-2">
        <div className="vibe-skeleton h-3 w-32" />
        <div className="vibe-skeleton h-8 w-64" />
        <div className="vibe-skeleton h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="vibe-skeleton h-28 w-full" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="vibe-skeleton h-64 w-full lg:col-span-2" />
        <div className="vibe-skeleton h-64 w-full" />
      </div>
    </div>
  );
}
