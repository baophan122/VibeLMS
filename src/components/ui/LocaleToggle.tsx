"use client";

import { useLocale } from "@/components/providers/LocaleProvider";

export function LocaleToggle() {
  const { locale, setLocale, t } = useLocale();

  return (
    <div
      className="inline-flex h-10 shrink-0 items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold dark:border-slate-600 dark:bg-slate-800 sm:h-9"
      role="group"
      aria-label={t.nav.languageLabel}
    >
      <button
        type="button"
        onClick={() => setLocale("en")}
        aria-pressed={locale === "en"}
        className={`h-full min-w-[38px] rounded-md px-2 transition sm:min-w-[32px] ${
          locale === "en"
            ? "vibe-brand-bg"
            : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLocale("vi")}
        aria-pressed={locale === "vi"}
        className={`h-full min-w-[38px] rounded-md px-2 transition sm:min-w-[32px] ${
          locale === "vi"
            ? "vibe-brand-bg"
            : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        }`}
      >
        VI
      </button>
    </div>
  );
}
