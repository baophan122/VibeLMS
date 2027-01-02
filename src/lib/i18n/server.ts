import { cache } from "react";
import { cookies } from "next/headers";
import { MESSAGES, type Locale, type Messages } from "./messages";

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
  return { locale, t: MESSAGES[locale] };
}
