import { z } from "zod";
import { isValidEmailTemplatesJson } from "@/lib/email/template-overrides";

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
  navProgressLabel: string;
  navAdminLabel: string;
  allowSelfRegistration: boolean;
  defaultJoinEnabled: boolean;
  defaultNewCardsPerDay: number;
  defaultVoiceAccent: DefaultVoiceAccent;
  enableVocabSection: boolean;
  enableIeltsPracticeMode: boolean;
  enableExamNotes: boolean;
  maxUploadSizeMb: number;
  driveEnabled: boolean;
  driveThresholdMb: number;
  driveMaxUploadSizeMb: number;
  emailVerificationMode: EmailVerificationMode;
  emailTemplatesJson: string;
  maintenanceMessage: string;
}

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
  navProgressLabel: "My Progress",
  navAdminLabel: "Admin Console",
  allowSelfRegistration: true,
  defaultJoinEnabled: true,
  defaultNewCardsPerDay: 15,
  defaultVoiceAccent: "gb",
  enableVocabSection: true,
  enableIeltsPracticeMode: true,
  enableExamNotes: true,
  maxUploadSizeMb: 30,
  driveEnabled: false,
  driveThresholdMb: 30,
  driveMaxUploadSizeMb: 300,
  emailVerificationMode: "soft",
  emailTemplatesJson: "",
  maintenanceMessage: "",
};

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const SiteSettingsUpdateSchema = z.object({
  brandName: z.string().trim().min(1).max(40).optional(),
  brandTagline: z.string().trim().min(1).max(60).optional(),
  logoFileId: z.string().trim().max(80).nullable().optional(),
  faviconFileId: z.string().trim().max(80).nullable().optional(),
  announcementBanner: z.string().trim().max(300).optional(),
  announcementTone: z.enum(["info", "warning", "success"]).optional(),
  primaryColor: z.string().regex(HEX_COLOR_RE, "Use a valid 6-digit hex color").optional(),
  secondaryColor: z.string().regex(HEX_COLOR_RE, "Use a valid 6-digit hex color").optional(),
  accentColor: z.string().regex(HEX_COLOR_RE, "Use a valid 6-digit hex color").optional(),
  borderRadius: z.enum(["sharp", "rounded", "pill"]).optional(),
  fontScale: z.enum(["compact", "default", "comfortable"]).optional(),
  defaultColorMode: z.enum(["light", "dark", "system"]).optional(),
  navDashboardLabel: z.string().trim().min(1).max(32).optional(),
  navScheduleLabel: z.string().trim().min(1).max(32).optional(),
  navClassroomsLabel: z.string().trim().min(1).max(32).optional(),
  navExercisesLabel: z.string().trim().min(1).max(32).optional(),
  navGradingLabel: z.string().trim().min(1).max(32).optional(),
  navIeltsLabel: z.string().trim().min(1).max(32).optional(),
  navVocabLabel: z.string().trim().min(1).max(32).optional(),
  navMaterialsLabel: z.string().trim().min(1).max(32).optional(),
  navProgressLabel: z.string().trim().min(1).max(32).optional(),
  navAdminLabel: z.string().trim().min(1).max(32).optional(),
  allowSelfRegistration: z.boolean().optional(),
  defaultJoinEnabled: z.boolean().optional(),
  defaultNewCardsPerDay: z.number().int().min(1).max(200).optional(),
  defaultVoiceAccent: z.enum(["gb", "us"]).optional(),
  enableVocabSection: z.boolean().optional(),
  enableIeltsPracticeMode: z.boolean().optional(),
  enableExamNotes: z.boolean().optional(),
  maxUploadSizeMb: z.number().int().min(1).max(200).optional(),
  driveEnabled: z.boolean().optional(),
  driveThresholdMb: z.number().int().min(1).max(200).optional(),
  driveMaxUploadSizeMb: z.number().int().min(10).max(500).optional(),
  emailVerificationMode: z.enum(["off", "soft", "strict"]).optional(),
  emailTemplatesJson: z
    .string()
    .max(16_000)
    .refine(isValidEmailTemplatesJson, "Invalid email templates configuration")
    .optional(),
  maintenanceMessage: z.string().trim().max(400).optional(),
});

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
