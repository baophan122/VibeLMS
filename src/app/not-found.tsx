import Link from "next/link";
import { Compass, Home, LayoutDashboard } from "lucide-react";
import { getServerMessages } from "@/lib/i18n/server";

export default async function NotFoundPage() {
  const { t } = await getServerMessages();

  return (
    <main className="flex min-h-screen items-center justify-center bg-vibe-canvas px-4 py-12 text-vibe-ink">
      <div className="vibe-card w-full max-w-md p-6 text-center sm:p-8">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-vibe-muted text-vibe-brand">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <p className="font-tabular text-xs font-bold uppercase tracking-wider text-vibe-secondary">
          {t.notFound.eyebrow}
        </p>
        <h1 className="mt-1.5 text-xl font-extrabold tracking-tight text-vibe-ink">
          {t.notFound.title}
        </h1>
        <p className="mt-2 text-sm text-vibe-sub">{t.notFound.desc}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link href="/dashboard" className="vibe-btn-primary">
            <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.common.goDashboard}
          </Link>
          <Link href="/" className="vibe-btn-secondary">
            <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.notFound.goHome}
          </Link>
        </div>
      </div>
    </main>
  );
}
