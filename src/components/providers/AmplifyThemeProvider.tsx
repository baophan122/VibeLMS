"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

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

function writeStoredColorMode(mode: "light" | "dark"): void {
  try {
    window.localStorage.setItem("vibelms-color-mode", mode);
  } catch {
    // Storage unavailable
  }
}

function readStoredColorMode(): "light" | "dark" | null {
  try {
    const saved = window.localStorage.getItem("vibelms-color-mode");
    return saved === "dark" || saved === "light" ? saved : null;
  } catch {
    return null;
  }
}

export function AmplifyThemeProvider({
  children,
  defaultColorMode = "light",
}: {
  children: ReactNode;
  defaultColorMode?: "light" | "dark" | "system";
}) {
  // Always match SSR initial state on first render; localStorage / system preference
  // is synced immediately on mount in useEffect below (while the <head> script keeps
  // data-amplify-color-mode on <html> accurate pre-hydration).
  const [colorMode, setColorModeState] = useState<"light" | "dark">(
    defaultColorMode === "dark" ? "dark" : "light",
  );

  useEffect(() => {
    const saved = readStoredColorMode();
    if (saved) {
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
      if (!readStoredColorMode()) {
        applySystem(e.matches);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [defaultColorMode]);

  const setColorMode = useCallback((mode: "light" | "dark") => {
    setColorModeState(mode);
    writeStoredColorMode(mode);
    document.documentElement.setAttribute("data-amplify-color-mode", mode);
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorModeState((prev) => {
      const next = prev === "light" ? "dark" : "light";
      writeStoredColorMode(next);
      document.documentElement.setAttribute("data-amplify-color-mode", next);
      return next;
    });
  }, []);

  const contextValue = useMemo(
    () => ({ colorMode, setColorMode, toggleColorMode }),
    [colorMode, setColorMode, toggleColorMode],
  );

  return (
    <ColorModeContext.Provider value={contextValue}>
      {children}
    </ColorModeContext.Provider>
  );
}
