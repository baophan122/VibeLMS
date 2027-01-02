import { getServerMessages } from "@/lib/i18n/server";

export default async function ClassroomSubPageLoading() {
  const { t } = await getServerMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="vibe-card space-y-2.5 p-4">
            <div className="vibe-skeleton h-3 w-24" />
            <div className="vibe-skeleton h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="vibe-card space-y-3 p-5">
              <div className="vibe-skeleton h-5 w-48" />
              <div className="vibe-skeleton h-4 w-full" />
              <div className="vibe-skeleton h-4 w-4/5" />
            </div>
          ))}
        </div>
        <div className="vibe-card space-y-3 p-5">
          <div className="vibe-skeleton h-5 w-36" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="vibe-skeleton h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
