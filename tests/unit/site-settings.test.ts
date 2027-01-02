import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  buildThemeStyleCss,
  DEFAULT_SITE_SETTINGS,
  pickShellSiteSettings,
  SiteSettingsUpdateSchema,
} from "@/lib/settings/schema";
import {
  getSiteSettings,
  invalidateSiteSettingsCache,
  pickShellSiteSettings as pickShellFromSiteSettings,
} from "@/lib/settings/site-settings";
import { prisma } from "@/lib/db";
import { ClassroomCreateSchema, ExerciseInputSchema } from "@/lib/schemas";
import {
  SAMPLE_IMPORT_CSV as SAMPLES_CSV,
  SAMPLE_IMPORT_JSON as SAMPLES_JSON,
} from "@/lib/importers/question-samples";
import {
  SAMPLE_IMPORT_CSV,
  SAMPLE_IMPORT_JSON,
} from "@/lib/importers/question-importer";

describe("site settings validation and theme CSS builder", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    invalidateSiteSettingsCache();
  });

  it("accepts valid styling and policy updates", () => {
    const parsed = SiteSettingsUpdateSchema.safeParse({
      brandName: "Oxford Studio",
      primaryColor: "#14532D",
      secondaryColor: "#0F766E",
      accentColor: "#CA8A04",
      borderRadius: "pill",
      fontScale: "comfortable",
      defaultColorMode: "dark",
      navVocabLabel: "Word Bank",
      maxUploadSizeMb: 50,
      defaultNewCardsPerDay: 25,
      defaultVoiceAccent: "us",
      timezone: "America/New_York",
      enableVocabSection: false,
    });
    expect(parsed.success).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.timezone).toBe("Asia/Ho_Chi_Minh");
  });

  it("rejects invalid hex colors, invalid IANA timezones, and out-of-range limits", () => {
    expect(
      SiteSettingsUpdateSchema.safeParse({ primaryColor: "red;background:url(x)" }).success,
    ).toBe(false);
    expect(SiteSettingsUpdateSchema.safeParse({ timezone: "Mars/Olympus" }).success).toBe(false);
    expect(SiteSettingsUpdateSchema.safeParse({ timezone: "" }).success).toBe(false);
    expect(SiteSettingsUpdateSchema.safeParse({ maxUploadSizeMb: 999 }).success).toBe(false);
    expect(SiteSettingsUpdateSchema.safeParse({ defaultNewCardsPerDay: 0 }).success).toBe(false);
  });

  it("builds safe CSS variable overrides for theme presets", () => {
    const css = buildThemeStyleCss({
      ...DEFAULT_SITE_SETTINGS,
      primaryColor: "#312E81",
      secondaryColor: "#0369A1",
      accentColor: "#DB2777",
      borderRadius: "sharp",
      fontScale: "compact",
    });
    expect(css).toContain("--vibe-primary:#312E81");
    expect(css).toContain("--vibe-secondary:#0369A1");
    expect(css).toContain("--vibe-accent:#DB2777");
    expect(css).toContain("--vibe-radius:0.25rem");
    expect(css).toContain("--vibe-font-size:15px");
  });

  it("keeps default classroom and exercise levels free of IELTS band labels", () => {
    const cls = ClassroomCreateSchema.parse({ title: "General English A2" });
    expect(cls.levelLabel.toLowerCase()).not.toContain("band");
    expect(cls.levelLabel.toLowerCase()).not.toContain("ielts");

    const ex = ExerciseInputSchema.parse({
      title: "Present Perfect Practice",
      groups: [
        {
          questions: [{ type: "SHORT_ANSWER", prompt: "Fill in the verb" }],
        },
      ],
    });
    expect(ex.level.toLowerCase()).not.toContain("band");
    expect(ex.level.toLowerCase()).not.toContain("ielts");
    expect(DEFAULT_SITE_SETTINGS.maxUploadSizeMb).toBe(30);
  });

  it("projects only the 16 shell fields in pickShellSiteSettings and strips sensitive/large fields", () => {
    const shell = pickShellSiteSettings({
      ...DEFAULT_SITE_SETTINGS,
      brandName: "Acme Academy",
      emailTemplatesJson: JSON.stringify({ verify: { en: { subject: "huge template" } } }),
      maxUploadSizeMb: 120,
      driveEnabled: true,
    });

    expect(pickShellFromSiteSettings).toBe(pickShellSiteSettings);
    expect(Object.keys(shell).sort()).toEqual([
      "announcementBanner",
      "announcementTone",
      "brandName",
      "brandTagline",
      "enableVocabSection",
      "logoFileId",
      "maintenanceMessage",
      "navAdminLabel",
      "navClassroomsLabel",
      "navDashboardLabel",
      "navExercisesLabel",
      "navGradingLabel",
      "navIeltsLabel",
      "navMaterialsLabel",
      "navScheduleLabel",
      "navVocabLabel",
    ]);
    expect(shell.brandName).toBe("Acme Academy");
    expect("emailTemplatesJson" in shell).toBe(false);
    expect("maxUploadSizeMb" in shell).toBe(false);
    expect("driveEnabled" in shell).toBe(false);
  });

  it("excludes encrypted Drive credential and folder columns in loadSiteSettingsUncached select", async () => {
    invalidateSiteSettingsCache();
    const findSpy = vi
      .spyOn(prisma.siteSetting, "findUnique")
      .mockResolvedValue({ ...DEFAULT_SITE_SETTINGS } as never);

    const loaded = await getSiteSettings();
    expect(loaded.brandName).toBe(DEFAULT_SITE_SETTINGS.brandName);
    expect(findSpy).toHaveBeenCalledTimes(1);
    const args = findSpy.mock.calls[0]?.[0] as { select?: Record<string, boolean> };
    expect(args.select).toBeDefined();
    expect(args.select?.brandName).toBe(true);
    expect(args.select?.timezone).toBe(true);
    expect(args.select?.driveClientId).toBeUndefined();
    expect(args.select?.driveClientSecretEnc).toBeUndefined();
    expect(args.select?.driveRefreshTokenEnc).toBeUndefined();
    expect(args.select?.driveVideosFolderId).toBeUndefined();
    expect(args.select?.driveDocumentsFolderId).toBeUndefined();
  });

  it("keeps client-imported defaults and question samples strictly free of zod", () => {
    const defaultsSrc = fs.readFileSync(
      path.join(process.cwd(), "src/lib/settings/defaults.ts"),
      "utf8",
    );
    const samplesSrc = fs.readFileSync(
      path.join(process.cwd(), "src/lib/importers/question-samples.ts"),
      "utf8",
    );
    expect(defaultsSrc).not.toMatch(/from\s+["']zod["']/);
    expect(defaultsSrc).not.toContain("template-overrides");
    expect(samplesSrc).not.toMatch(/from\s+["']zod["']/);
    expect(SAMPLE_IMPORT_CSV).toBe(SAMPLES_CSV);
    expect(SAMPLE_IMPORT_JSON).toBe(SAMPLES_JSON);
  });
});
