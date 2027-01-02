import { getServerMessages } from "@/lib/i18n/server";

export default async function IeltsLoading() {
  const { t } = await getServerMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="vibe-skeleton h-3 w-28" />
          <div className="vibe-skeleton h-8 w-56" />
          <div className="vibe-skeleton h-4 w-96 max-w-full" />
        </div>
        <div className="vibe-skeleton h-10 w-36 rounded-lg" />
      </div>
      <div className="vibe-card flex flex-wrap items-center gap-3 p-3.5">
        <div className="vibe-skeleton h-9 w-64 max-w-full rounded-lg" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="vibe-skeleton h-8 w-20 rounded-full" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="vibe-card space-y-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="vibe-skeleton h-5 w-20 rounded-full" />
              <div className="vibe-skeleton h-4 w-16" />
            </div>
            <div className="vibe-skeleton h-5 w-4/5" />
            <div className="vibe-skeleton h-4 w-full" />
            <div className="flex items-center justify-between border-t border-vibe-border pt-3">
              <div className="vibe-skeleton h-8 w-24 rounded-lg" />
              <div className="vibe-skeleton h-8 w-20 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
