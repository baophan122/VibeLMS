import { getServerMessages } from "@/lib/i18n/server";

export default async function ProfileLoading() {
  const { t } = await getServerMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="vibe-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <div className="vibe-skeleton h-20 w-20 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="vibe-skeleton h-6 w-48" />
          <div className="vibe-skeleton h-4 w-72 max-w-full" />
          <div className="flex flex-wrap gap-2">
            <div className="vibe-skeleton h-6 w-24 rounded-full" />
            <div className="vibe-skeleton h-6 w-28 rounded-full" />
          </div>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="vibe-card space-y-2.5 p-5">
            <div className="vibe-skeleton h-3 w-24" />
            <div className="vibe-skeleton h-8 w-20" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="vibe-card space-y-3 p-5">
          <div className="vibe-skeleton h-5 w-40" />
          <div className="vibe-skeleton h-56 w-full" />
        </div>
        <div className="vibe-card space-y-3 p-5">
          <div className="vibe-skeleton h-5 w-44" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="vibe-skeleton h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
