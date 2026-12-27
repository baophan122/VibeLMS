import { describe, expect, it } from "vitest";
import {
  buildThemeStyleCss,
  DEFAULT_SITE_SETTINGS,
  SiteSettingsUpdateSchema,
} from "@/lib/settings/schema";

describe("site settings validation and theme CSS builder", () => {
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
      enableVocabSection: false,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid hex colors and out-of-range limits", () => {
    expect(
      SiteSettingsUpdateSchema.safeParse({ primaryColor: "red;background:url(x)" }).success,
    ).toBe(false);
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
});
