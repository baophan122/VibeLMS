export default function AppLoading() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <div className="vibe-skeleton h-3.5 w-28" />
        <div className="vibe-skeleton h-8 w-64" />
        <div className="vibe-skeleton h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="vibe-skeleton h-28 w-full" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="vibe-skeleton h-72 w-full lg:col-span-2" />
        <div className="vibe-skeleton h-72 w-full" />
      </div>
    </div>
  );
}
