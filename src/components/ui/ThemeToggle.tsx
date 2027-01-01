"use client";

import { Moon, Sun } from "lucide-react";
import { useVibeColorMode } from "@/components/providers/AmplifyThemeProvider";
import { useLocale } from "@/components/providers/LocaleProvider";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { colorMode, toggleColorMode } = useVibeColorMode();
  const { t } = useLocale();

  return (
    <button
      type="button"
      onClick={toggleColorMode}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:bg-slate-700 sm:h-9 sm:w-9",
        className,
      )}
      aria-label={t.nav.toggleColorModeLabel}
      title={colorMode === "light" ? t.nav.switchToDark : t.nav.switchToLight}
    >
      {colorMode === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
}
