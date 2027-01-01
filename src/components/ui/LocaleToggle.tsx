"use client";

import { useLocale } from "@/components/providers/LocaleProvider";

export function LocaleToggle() {
  const { locale, setLocale, t } = useLocale();

  return (
    <div
      className="vibe-segmented shrink-0"
      role="group"
      aria-label={t.nav.languageLabel}
    >
      <button
        type="button"
        onClick={() => setLocale("en")}
        aria-pressed={locale === "en"}
        className={`vibe-segmented-btn min-w-[34px] px-2 text-[11px] font-bold ${
          locale === "en" ? "vibe-segmented-btn-active" : ""
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLocale("vi")}
        aria-pressed={locale === "vi"}
        className={`vibe-segmented-btn min-w-[34px] px-2 text-[11px] font-bold ${
          locale === "vi" ? "vibe-segmented-btn-active" : ""
        }`}
      >
        VI
      </button>
    </div>
  );
}
