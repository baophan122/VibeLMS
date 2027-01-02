import { getServerMessages } from "@/lib/i18n/server";

export default async function GradingLoading() {
  const { t } = await getServerMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="space-y-2">
        <div className="vibe-skeleton h-3 w-28" />
        <div className="vibe-skeleton h-8 w-52" />
        <div className="vibe-skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="vibe-card flex flex-wrap items-center gap-3 p-3.5">
        <div className="vibe-skeleton h-9 w-64 max-w-full rounded-lg" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="vibe-skeleton h-8 w-24 rounded-full" />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="vibe-card flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="vibe-skeleton h-5 w-64 max-w-full" />
              <div className="vibe-skeleton h-3.5 w-48 max-w-full" />
            </div>
            <div className="flex items-center gap-2">
              <div className="vibe-skeleton h-6 w-20 rounded-full" />
              <div className="vibe-skeleton h-8 w-24 rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
