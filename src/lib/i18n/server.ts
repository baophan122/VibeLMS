import { cache } from "react";
import { cookies } from "next/headers";
import type { Locale, Messages } from "./types";

export const LOCALE_COOKIE_NAME = "vibelms-locale";

export const getServerLocale = cache(async (): Promise<Locale> => {
  try {
    const store = await cookies();
    const raw = store.get(LOCALE_COOKIE_NAME)?.value;
    return raw === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
});

export async function getServerMessages(): Promise<{ locale: Locale; t: Messages }> {
  const locale = await getServerLocale();
  const t =
    locale === "vi"
      ? (await import("./vi")).VI_MESSAGES
      : (await import("./en")).EN_MESSAGES;
  return { locale, t };
}
