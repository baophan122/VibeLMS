"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex min-h-screen items-center justify-center bg-vibe-canvas px-4 py-12 text-vibe-ink">
      <div className="vibe-card w-full max-w-md p-6 text-center sm:p-8">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-extrabold tracking-tight">{t.common.errorTitle}</h2>
        <p className="mt-2 text-sm text-vibe-sub">{t.common.errorDesc}</p>
        {error.digest && (
          <p className="mt-2 font-mono text-[11px] text-vibe-dim">
            {t.common.errorRefPrefix} {error.digest}
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="vibe-btn-primary shrink-0 whitespace-nowrap px-4 py-2 text-sm"
          >
            <RotateCcw className="h-4 w-4 shrink-0" /> {t.common.tryAgain}
          </button>
          <Link href="/dashboard" className="vibe-btn-secondary shrink-0 whitespace-nowrap">
            {t.common.goDashboard}
          </Link>
        </div>
      </div>
    </div>
  );
}
