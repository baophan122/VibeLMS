"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import type { Locale } from "@/lib/i18n/types";
import "./globals.css";

const GLOBAL_ERROR_COPY: Record<
  Locale,
  {
    errorTitle: string;
    errorDesc: string;
    errorRefPrefix: string;
    tryAgain: string;
    goDashboard: string;
  }
> = {
  en: {
    errorTitle: "Something went wrong",
    errorDesc: "An unexpected error interrupted this page. Your saved progress is safe.",
    errorRefPrefix: "Ref:",
    tryAgain: "Try again",
    goDashboard: "Dashboard",
  },
  vi: {
    errorTitle: "Đã xảy ra lỗi",
    errorDesc: "Một lỗi ngoài ý muốn đã làm gián đoạn trang này. Tiến độ đã lưu của bạn vẫn an toàn.",
    errorRefPrefix: "Mã lỗi:",
    tryAgain: "Thử lại",
    goDashboard: "Trang chủ",
  },
};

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
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  const [locale, setLocale] = useState<Locale>("en");
  const [colorMode, setColorMode] = useState<"light" | "dark">("light");

  useEffect(() => {
    setLocale(readClientLocale());
    setColorMode(readClientColorMode());
  }, []);

  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : undefined;

  const copy = GLOBAL_ERROR_COPY[locale];

  return (
    <html lang={locale} data-amplify-theme="vibelms-theme" data-amplify-color-mode={colorMode}>
      <head>
        <title>{copy.errorTitle}</title>
      </head>
      <body className="min-h-screen bg-vibe-canvas text-vibe-ink antialiased">
        <main className="flex min-h-screen items-center justify-center px-4 py-12">
          <div className="vibe-card w-full max-w-md p-6 text-center sm:p-8" role="alert">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-vibe-ink">
              {copy.errorTitle}
            </h1>
            <p className="mt-2 text-sm text-vibe-sub">{copy.errorDesc}</p>
            {digest && (
              <p className="mt-2 text-[11px] text-vibe-dim">
                {copy.errorRefPrefix}{" "}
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
                {copy.tryAgain}
              </button>
              <a href="/dashboard" className="vibe-btn-secondary">
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
                {copy.goDashboard}
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
