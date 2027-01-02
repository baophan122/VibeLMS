import type { Locale, Messages } from "./types";

export const DEFAULT_ENGLISH_NAV_LABELS: Record<string, keyof Messages["nav"]> = {
  Dashboard: "dashboard",
  Schedule: "schedule",
  Classrooms: "classrooms",
  Exercises: "exercises",
  "Grading Queue": "grading",
  "IELTS Practice": "ielts",
  Vocabulary: "vocab",
  Materials: "materials",
  "My Progress": "progress",
  "Admin Console": "admin",
};

const EN_NAV_LABELS: Record<
  | "dashboard"
  | "schedule"
  | "classrooms"
  | "exercises"
  | "grading"
  | "gradingShort"
  | "ielts"
  | "vocab"
  | "materials"
  | "progress"
  | "admin",
  string
> = {
  dashboard: "Dashboard",
  schedule: "Schedule",
  classrooms: "Classrooms",
  exercises: "Exercises",
  grading: "Grading Queue",
  gradingShort: "Grading",
  ielts: "IELTS Practice",
  vocab: "Vocabulary",
  materials: "Materials",
  progress: "My Progress",
  admin: "Admin Console",
};

export const VI_NAV_LABELS: Record<keyof typeof EN_NAV_LABELS, string> = {
  dashboard: "Trang chủ",
  schedule: "Lịch học",
  classrooms: "Lớp học",
  exercises: "Bài tập",
  grading: "Hàng chờ chấm",
  gradingShort: "Chấm bài",
  ielts: "Luyện thi IELTS",
  vocab: "Từ vựng",
  materials: "Tài liệu",
  progress: "Tiến độ",
  admin: "Quản trị",
};

function isNavLabelKey(key: keyof Messages["nav"]): key is keyof typeof EN_NAV_LABELS {
  return Object.prototype.hasOwnProperty.call(EN_NAV_LABELS, key);
}

/**
 * Translates sidebar nav labels when still at their default English text,
 * while respecting custom names explicitly set by the Admin Console.
 */
export function resolveNavLabel(
  configuredLabel: string,
  fallbackKey: keyof Messages["nav"],
  locale: Locale,
): string {
  if (locale === "en") return configuredLabel;
  const matchedKey = DEFAULT_ENGLISH_NAV_LABELS[configuredLabel];
  if (matchedKey && isNavLabelKey(matchedKey)) {
    return VI_NAV_LABELS[matchedKey];
  }
  return configuredLabel || (isNavLabelKey(fallbackKey) ? VI_NAV_LABELS[fallbackKey] : "");
}

/**
 * Resolves compact labels for narrow mobile bottom navigation tabs when the
 * admin has not customized the default label.
 */
export function resolveMobileNavLabel(
  configuredLabel: string,
  fallbackKey: keyof Messages["nav"],
  shortKey: keyof Messages["nav"],
  locale: Locale,
): string {
  const isDefault =
    !configuredLabel.trim() || DEFAULT_ENGLISH_NAV_LABELS[configuredLabel] === fallbackKey;
  if (isDefault && isNavLabelKey(shortKey)) {
    return locale === "vi" ? VI_NAV_LABELS[shortKey] : EN_NAV_LABELS[shortKey];
  }
  return resolveNavLabel(configuredLabel, fallbackKey, locale);
}
