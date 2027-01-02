"use client";

import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export default function AppSectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLocale();

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-12 text-vibe-ink">
      <div className="vibe-card w-full max-w-md p-6 text-center sm:p-8" role="alert">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-extrabold tracking-tight text-vibe-ink">
          {t.common.errorTitle}
        </h1>
        <p className="mt-2 text-sm text-vibe-sub">{t.common.errorDesc}</p>
        {error.digest && (
          <p className="mt-2 text-[11px] text-vibe-dim">
            {t.common.errorRefPrefix}{" "}
            <code className="font-mono">{error.digest}</code>
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button type="button" onClick={reset} className="vibe-btn-primary">
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.common.tryAgain}
          </button>
          <Link href="/dashboard" className="vibe-btn-secondary">
            <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.common.goDashboard}
          </Link>
        </div>
      </div>
    </div>
  );
}
