import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/lib/i18n/all-messages";
import { resolveMobileNavLabel } from "@/lib/i18n/messages";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import { QUICK_FEEDBACK_TEMPLATES, QUICK_FEEDBACK_TEMPLATES_VI } from "@/lib/ielts/rubrics";
import { parseCustomFlashcards, parseFlashcardsImport } from "@/lib/vocab/importer";

describe("UI & localization refinements (v4.7.3)", () => {
  it("resolves compact mobile grading label for default config while respecting custom admin labels", () => {
    expect(resolveMobileNavLabel("Grading Queue", "grading", "gradingShort", "vi")).toBe("Chấm bài");
    expect(resolveMobileNavLabel("Grading Queue", "grading", "gradingShort", "en")).toBe("Grading");
    expect(resolveMobileNavLabel("Custom Queue", "grading", "gradingShort", "vi")).toBe("Custom Queue");
  });

  it("maps structured auth error codes to localized EN and VI messages", () => {
    expect(
      resolveAuthErrorMessage(
        { code: "INVALID_CREDENTIALS", error: "Invalid email or password" },
        MESSAGES.vi,
        "Fallback",
      ),
    ).toBe(MESSAGES.vi.auth.errors.INVALID_CREDENTIALS);

    expect(
      resolveAuthErrorMessage(
        { code: "RESEND_COOLDOWN", retryAfterSec: 42 },
        MESSAGES.vi,
        "Fallback",
      ),
    ).toContain("42");

    expect(
      resolveAuthErrorMessage(
        { error: "Custom fallback error" },
        MESSAGES.en,
        "Default fallback",
      ),
    ).toBe("Custom fallback error");
  });

  it("provides Vietnamese hover glosses for every quick feedback template", () => {
    const allTemplates = Object.values(QUICK_FEEDBACK_TEMPLATES).flat();
    for (const tpl of allTemplates) {
      expect(QUICK_FEEDBACK_TEMPLATES_VI[tpl]).toBeTruthy();
    }
  });

  it("localizes flashcard import skip diagnostics when locale is vi while preserving EN defaults", () => {
    const enRes = parseCustomFlashcards("only-term-no-sep", {
      termSep: "\t",
      cardSep: "\n",
      columns: ["term", "definition"],
    });
    expect(enRes.errors[0]).toContain("Card 1:");

    const viRes = parseCustomFlashcards("only-term-no-sep", {
      termSep: "\t",
      cardSep: "\n",
      columns: ["term", "definition"],
      locale: "vi",
    });
    expect(viRes.errors[0]).toContain("Thẻ 1:");

    const viJsonRes = parseFlashcardsImport("{not-valid", "json", { locale: "vi" });
    expect(viJsonRes.errors[0]).toContain("JSON không hợp lệ");
  });
});
