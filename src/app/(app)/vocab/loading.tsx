import { getServerMessages } from "@/lib/i18n/server";

export default async function VocabLoading() {
  const { t } = await getServerMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="vibe-skeleton h-3 w-28" />
          <div className="vibe-skeleton h-8 w-52" />
          <div className="vibe-skeleton h-4 w-80 max-w-full" />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="vibe-skeleton h-10 w-32 rounded-lg" />
          <div className="vibe-skeleton h-10 w-28 rounded-lg" />
        </div>
      </div>
      <div className="vibe-card space-y-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="vibe-skeleton h-5 w-44" />
          <div className="vibe-skeleton h-5 w-28" />
        </div>
        <div className="vibe-skeleton h-28 w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="vibe-card space-y-3 p-5">
            <div className="vibe-skeleton h-5 w-3/4" />
            <div className="vibe-skeleton h-4 w-full" />
            <div className="vibe-skeleton h-2 w-full rounded-full" />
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
