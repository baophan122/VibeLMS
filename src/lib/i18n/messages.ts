import type { Locale, Messages } from "./types";

export type { Locale, Messages } from "./types";
export { resolveNavLabel, resolveMobileNavLabel } from "./nav-labels";

export async function loadLocaleMessages(locale: Locale): Promise<Messages> {
  if (locale === "vi") {
    const mod = await import("./vi");
    return mod.VI_MESSAGES;
  }
  const mod = await import("./en");
  return mod.EN_MESSAGES;
}
