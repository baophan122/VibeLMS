import { z } from "zod";
import { isValidEmailTemplatesJson } from "@/lib/email/template-overrides";
import { isValidIanaTimeZone } from "@/lib/time/timezone";
import { HEX_COLOR_RE } from "./defaults";

export * from "./defaults";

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
  navAdminLabel: z.string().trim().min(1).max(32).optional(),
  allowSelfRegistration: z.boolean().optional(),
  defaultJoinEnabled: z.boolean().optional(),
  defaultNewCardsPerDay: z.number().int().min(1).max(200).optional(),
  defaultVoiceAccent: z.enum(["gb", "us"]).optional(),
  timezone: z.string().trim().min(1).max(64).refine(isValidIanaTimeZone, "Invalid IANA timezone").optional(),
  enableVocabSection: z.boolean().optional(),
  enableIeltsPracticeMode: z.boolean().optional(),
  enableExamNotes: z.boolean().optional(),
  enableAudioTranscription: z.boolean().optional(),
  enableSpeakerDiarization: z.boolean().optional(),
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
