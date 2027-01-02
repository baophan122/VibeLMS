export type AnnouncementTone = "info" | "warning" | "success";
export type BorderRadiusPreset = "sharp" | "rounded" | "pill";
export type FontScalePreset = "compact" | "default" | "comfortable";
export type DefaultColorMode = "light" | "dark" | "system";
export type DefaultVoiceAccent = "gb" | "us";
export type EmailVerificationMode = "off" | "soft" | "strict";

export interface SiteSettings {
  id: string;
  brandName: string;
  brandTagline: string;
  logoFileId: string | null;
  faviconFileId: string | null;
  announcementBanner: string;
  announcementTone: AnnouncementTone;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  borderRadius: BorderRadiusPreset;
  fontScale: FontScalePreset;
  defaultColorMode: DefaultColorMode;
  navDashboardLabel: string;
  navScheduleLabel: string;
  navClassroomsLabel: string;
  navExercisesLabel: string;
  navGradingLabel: string;
  navIeltsLabel: string;
  navVocabLabel: string;
  navMaterialsLabel: string;
  navAdminLabel: string;
  allowSelfRegistration: boolean;
  defaultJoinEnabled: boolean;
  defaultNewCardsPerDay: number;
  defaultVoiceAccent: DefaultVoiceAccent;
  timezone: string;
  enableVocabSection: boolean;
  enableIeltsPracticeMode: boolean;
  enableExamNotes: boolean;
  enableAudioTranscription: boolean;
  enableSpeakerDiarization: boolean;
  maxUploadSizeMb: number;
  driveEnabled: boolean;
  driveThresholdMb: number;
  driveMaxUploadSizeMb: number;
  emailVerificationMode: EmailVerificationMode;
  emailTemplatesJson: string;
  maintenanceMessage: string;
}

export type ShellSiteSettings = Pick<
  SiteSettings,
  | "brandName"
  | "brandTagline"
  | "logoFileId"
  | "announcementBanner"
  | "announcementTone"
  | "maintenanceMessage"
  | "enableVocabSection"
  | "navDashboardLabel"
  | "navScheduleLabel"
  | "navClassroomsLabel"
  | "navExercisesLabel"
  | "navGradingLabel"
  | "navIeltsLabel"
  | "navVocabLabel"
  | "navMaterialsLabel"
  | "navAdminLabel"
>;

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: "default",
  brandName: "VibeLMS",
  brandTagline: "English Learning",
  logoFileId: null,
  faviconFileId: null,
  announcementBanner: "",
  announcementTone: "info",
  primaryColor: "#1D4E89",
  secondaryColor: "#0E7490",
  accentColor: "#7C3AED",
  borderRadius: "rounded",
  fontScale: "default",
  defaultColorMode: "light",
  navDashboardLabel: "Dashboard",
  navScheduleLabel: "Schedule",
  navClassroomsLabel: "Classrooms",
  navExercisesLabel: "Exercises",
  navGradingLabel: "Grading Queue",
  navIeltsLabel: "IELTS Practice",
  navVocabLabel: "Vocabulary",
  navMaterialsLabel: "Materials",
  navAdminLabel: "Admin Console",
  allowSelfRegistration: true,
  defaultJoinEnabled: true,
  defaultNewCardsPerDay: 15,
  defaultVoiceAccent: "gb",
  timezone: "Asia/Ho_Chi_Minh",
  enableVocabSection: true,
  enableIeltsPracticeMode: true,
  enableExamNotes: true,
  enableAudioTranscription: true,
  enableSpeakerDiarization: true,
  maxUploadSizeMb: 30,
  driveEnabled: false,
  driveThresholdMb: 30,
  driveMaxUploadSizeMb: 300,
  emailVerificationMode: "soft",
  emailTemplatesJson: "",
  maintenanceMessage: "",
};

export function pickShellSiteSettings(settings: SiteSettings): ShellSiteSettings {
  return {
    brandName: settings.brandName,
    brandTagline: settings.brandTagline,
    logoFileId: settings.logoFileId,
    announcementBanner: settings.announcementBanner,
    announcementTone: settings.announcementTone,
    maintenanceMessage: settings.maintenanceMessage,
    enableVocabSection: settings.enableVocabSection,
    navDashboardLabel: settings.navDashboardLabel,
    navScheduleLabel: settings.navScheduleLabel,
    navClassroomsLabel: settings.navClassroomsLabel,
    navExercisesLabel: settings.navExercisesLabel,
    navGradingLabel: settings.navGradingLabel,
    navIeltsLabel: settings.navIeltsLabel,
    navVocabLabel: settings.navVocabLabel,
    navMaterialsLabel: settings.navMaterialsLabel,
    navAdminLabel: settings.navAdminLabel,
  };
}

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const RADIUS_PRESET_MAP: Record<BorderRadiusPreset, string> = {
  sharp: "0.25rem",
  rounded: "0.875rem",
  pill: "1.25rem",
};

export const FONT_SCALE_MAP: Record<FontScalePreset, string> = {
  compact: "15px",
  default: "16px",
  comfortable: "17px",
};

export function sanitizeHex(value: string, fallback: string): string {
  return HEX_COLOR_RE.test(value) ? value : fallback;
}

export function buildThemeStyleCss(settings: SiteSettings): string {
  const primary = sanitizeHex(settings.primaryColor, DEFAULT_SITE_SETTINGS.primaryColor);
  const secondary = sanitizeHex(settings.secondaryColor, DEFAULT_SITE_SETTINGS.secondaryColor);
  const accent = sanitizeHex(settings.accentColor, DEFAULT_SITE_SETTINGS.accentColor);
  const radius = RADIUS_PRESET_MAP[settings.borderRadius] ?? RADIUS_PRESET_MAP.rounded;
  const fontSize = FONT_SCALE_MAP[settings.fontScale] ?? FONT_SCALE_MAP.default;

  return `:root{--vibe-primary:${primary};--vibe-primary-hover:color-mix(in srgb,${primary} 85%,#000000);--vibe-primary-soft:color-mix(in srgb,${primary} 12%,transparent);--vibe-secondary:${secondary};--vibe-accent:${accent};--vibe-radius:${radius};--vibe-font-size:${fontSize};}`;
}
