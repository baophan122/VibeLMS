"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { loadLocaleMessages, type Locale, type Messages } from "@/lib/i18n/messages";

const STORAGE_KEY = "vibelms-locale";

interface LocaleContextValue {
  locale: Locale;
  t: Messages;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used within LocaleProvider");
  }
  return ctx;
}

export function LocaleProvider({
  initialLocale = "en",
  initialMessages,
  children,
}: {
  initialLocale?: Locale;
  initialMessages: Messages;
  children: ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [dicts, setDicts] = useState<Partial<Record<Locale, Messages>>>(() => ({
    [initialLocale]: initialMessages,
  }));
  const dictsRef = useRef(dicts);
  dictsRef.current = dicts;
  const switchSeqRef = useRef(0);

  useEffect(() => {
    setDicts((prev) =>
      prev[initialLocale] === initialMessages
        ? prev
        : { ...prev, [initialLocale]: initialMessages },
    );
  }, [initialLocale, initialMessages]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback(
    async (next: Locale) => {
      const seq = ++switchSeqRef.current;
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      document.cookie = `${STORAGE_KEY}=${next}; path=/; max-age=31536000; SameSite=Lax`;
      document.documentElement.lang = next;

      if (!dictsRef.current[next]) {
        try {
          const loaded = await loadLocaleMessages(next);
          if (switchSeqRef.current !== seq) return;
          setDicts((prev) => ({ ...prev, [next]: loaded }));
        } catch {
          // If dynamic chunk loading fails, router.refresh() reloads server messages
        }
      }

      if (switchSeqRef.current !== seq) return;
      setLocaleState(next);
      router.refresh();
    },
    [router],
  );

  const toggleLocale = useCallback(() => {
    void setLocale(locale === "en" ? "vi" : "en");
  }, [locale, setLocale]);

  const activeMessages = dicts[locale] ?? initialMessages;

  const contextValue = useMemo(
    () => ({ locale, t: activeMessages, setLocale, toggleLocale }),
    [locale, activeMessages, setLocale, toggleLocale],
  );

  return (
    <LocaleContext.Provider value={contextValue}>
      {children}
    </LocaleContext.Provider>
  );
}
