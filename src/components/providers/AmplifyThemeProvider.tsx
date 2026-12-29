"use client";

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import { ThemeProvider, type ColorMode } from "@aws-amplify/ui-react";
import { vibeTheme } from "@/lib/theme/vibe-theme";

interface ColorModeContextValue {
  colorMode: "light" | "dark";
  setColorMode: (mode: "light" | "dark") => void;
  toggleColorMode: () => void;
}

const ColorModeContext = createContext<ColorModeContextValue>({
  colorMode: "light",
  setColorMode: () => {},
  toggleColorMode: () => {},
});

export function useVibeColorMode() {
  return useContext(ColorModeContext);
}

export function AmplifyThemeProvider({
  children,
  defaultColorMode = "light",
}: {
  children: ReactNode;
  defaultColorMode?: "light" | "dark" | "system";
}) {
  const [colorMode, setColorModeState] = useState<"light" | "dark">(() => {
    if (typeof document !== "undefined") {
      const attr = document.documentElement.getAttribute("data-amplify-color-mode");
      if (attr === "dark" || attr === "light") return attr;
    }
    return defaultColorMode === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    const saved = window.localStorage.getItem("vibelms-color-mode");
    if (saved === "dark" || saved === "light") {
      setColorModeState(saved);
      document.documentElement.setAttribute("data-amplify-color-mode", saved);
      return;
    }
    if (defaultColorMode === "dark" || defaultColorMode === "light") {
      setColorModeState(defaultColorMode);
      document.documentElement.setAttribute("data-amplify-color-mode", defaultColorMode);
      return;
    }
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const applySystem = (isDark: boolean) => {
      const next = isDark ? "dark" : "light";
      setColorModeState(next);
      document.documentElement.setAttribute("data-amplify-color-mode", next);
    };
    applySystem(Boolean(mq?.matches));
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => {
      if (!window.localStorage.getItem("vibelms-color-mode")) {
        applySystem(e.matches);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [defaultColorMode]);

  const setColorMode = useCallback((mode: "light" | "dark") => {
    setColorModeState(mode);
    window.localStorage.setItem("vibelms-color-mode", mode);
    document.documentElement.setAttribute("data-amplify-color-mode", mode);
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorMode(colorMode === "light" ? "dark" : "light");
  }, [colorMode, setColorMode]);

  return (
    <ColorModeContext.Provider value={{ colorMode, setColorMode, toggleColorMode }}>
      <ThemeProvider theme={vibeTheme} colorMode={colorMode as ColorMode}>
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}
