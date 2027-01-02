import { getServerMessages } from "@/lib/i18n/server";

export default async function AdminLoading() {
  const { t } = await getServerMessages();
  return (
    <div className="space-y-6" aria-busy="true" aria-label={t.common.loadingPageLabel}>
      <div className="space-y-2">
        <div className="vibe-skeleton h-3 w-28" />
        <div className="vibe-skeleton h-8 w-56" />
        <div className="vibe-skeleton h-4 w-80 max-w-full" />
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="vibe-skeleton h-10 w-24 rounded-lg" />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="vibe-card space-y-2.5 p-5">
            <div className="vibe-skeleton h-3 w-24" />
            <div className="vibe-skeleton h-8 w-20" />
            <div className="vibe-skeleton h-3 w-36" />
          </div>
        ))}
      </div>
      <div className="vibe-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-vibe-border px-4 py-3">
          <div className="vibe-skeleton h-9 w-64 max-w-full rounded-lg" />
          <div className="vibe-skeleton h-9 w-28 rounded-lg" />
        </div>
        <div className="divide-y divide-vibe-border p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-3">
              <div className="vibe-skeleton h-4 w-48" />
              <div className="vibe-skeleton h-4 w-24" />
              <div className="vibe-skeleton h-7 w-20 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
