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
        "vibe-icon-btn vibe-icon-btn-sm dark:text-amber-300",
        className,
      )}
      aria-label={t.nav.toggleColorModeLabel}
      title={colorMode === "light" ? t.nav.switchToDark : t.nav.switchToLight}
    >
      {colorMode === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
    </button>
  );
}
