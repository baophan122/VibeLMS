"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export default function IeltsRunnerError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  const { t } = useLocale();

  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-vibe-canvas px-4 py-12 text-vibe-ink">
      <div className="vibe-card w-full max-w-md p-6 text-center sm:p-8" role="alert">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-extrabold tracking-tight text-vibe-ink">
          {t.common.errorTitle}
        </h1>
        <p className="mt-2 text-sm text-vibe-sub">{t.ielts.examErrorDesc}</p>
        {digest && (
          <p className="mt-2 text-[11px] text-vibe-dim">
            {t.common.errorRefPrefix}{" "}
            <code className="font-mono">{digest}</code>
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => (retry ?? reset)?.()}
            className="vibe-btn-primary"
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.common.tryAgain}
          </button>
          <Link href="/ielts" className="vibe-btn-secondary">
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t.ielts.backToIelts}
          </Link>
        </div>
      </div>
    </main>
  );
}
