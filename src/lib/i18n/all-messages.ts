import type { Locale, Messages } from "./types";
import { EN_MESSAGES } from "./en";
import { VI_MESSAGES } from "./vi";

export const MESSAGES: Record<Locale, Messages> = {
  en: EN_MESSAGES,
  vi: VI_MESSAGES,
};
