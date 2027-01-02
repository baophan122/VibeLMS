"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import { MESSAGES, type Locale } from "@/lib/i18n/messages";
import "./globals.css";

function readClientLocale(): Locale {
  try {
    const stored = window.localStorage.getItem("vibelms-locale");
    if (stored === "vi" || stored === "en") return stored;
  } catch {
    // Storage unavailable
  }
  const match = document.cookie.match(/(?:^|; )vibelms-locale=(en|vi)/);
  return match?.[1] === "vi" ? "vi" : "en";
}

function readClientColorMode(): "light" | "dark" {
  try {
    const stored = window.localStorage.getItem("vibelms-color-mode");
    if (stored === "dark" || stored === "light") return stored;
  } catch {
    // Storage unavailable
  }
  if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export default function GlobalRootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [locale, setLocale] = useState<Locale>("en");
  const [colorMode, setColorMode] = useState<"light" | "dark">("light");

  useEffect(() => {
    setLocale(readClientLocale());
    setColorMode(readClientColorMode());
  }, []);

  const t = MESSAGES[locale];

  return (
    <html lang={locale} data-amplify-color-mode={colorMode}>
      <body className="min-h-screen bg-vibe-canvas text-vibe-ink antialiased">
        <main className="flex min-h-screen items-center justify-center px-4 py-12">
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
              <a href="/dashboard" className="vibe-btn-secondary">
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.common.goDashboard}
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
