import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  generateRawToken,
  generateSixDigitCode,
  hashAuthSecret,
  normalizeSixDigitCode,
} from "@/lib/auth/tokens";
import {
  getSmtpConfig,
  getSmtpStatusSummary,
  isSmtpConfigured,
} from "@/lib/email/mailer";
import {
  buildPasswordResetMessage,
  buildTestEmailMessage,
  buildVerifyEmailMessage,
} from "@/lib/email/templates";
import {
  DEFAULT_EMAIL_TEMPLATES,
  interpolateEmailVars,
  isValidEmailTemplatesJson,
  resolveEmailTemplates,
} from "@/lib/email/template-overrides";
import {
  doesVerifiedEmailMatch,
  normalizeVerifyEmail,
} from "@/lib/auth/verify-sync";

const SAVED_ENV = {
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_SECURE: process.env.SMTP_SECURE,
  SMTP_USER: process.env.SMTP_USER,
  SMTP_PASS: process.env.SMTP_PASS,
  EMAIL_FROM: process.env.EMAIL_FROM,
};

afterEach(() => {
  for (const [k, v] of Object.entries(SAVED_ENV)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("Auth token helpers", () => {
  it("generates cryptographically distinct 64-hex tokens and stable SHA-256 hashes", () => {
    const a = generateRawToken();
    const b = generateRawToken();
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(b).toMatch(/^[a-f0-9]{64}$/);
    expect(a).not.toBe(b);
    expect(hashAuthSecret(a)).toBe(hashAuthSecret(a));
    expect(hashAuthSecret(a)).not.toBe(hashAuthSecret(b));
  });

  it("generates and normalizes 6-digit verification codes", () => {
    for (let i = 0; i < 20; i++) {
      expect(generateSixDigitCode()).toMatch(/^\d{6}$/);
    }
    expect(normalizeSixDigitCode("123-456")).toBe("123456");
    expect(normalizeSixDigitCode(" 004 918 extra ")).toBe("004918");
  });
});

describe("SMTP configuration parsing", () => {
  it("returns null when required env vars are missing", () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    expect(getSmtpConfig()).toBeNull();
    expect(isSmtpConfigured()).toBe(false);
    expect(getSmtpStatusSummary()).toEqual({
      configured: false,
      host: null,
      port: null,
      from: null,
    });
  });

  it("infers secure TLS for port 465 and STARTTLS for port 587", () => {
    process.env.SMTP_HOST = "pro12.emailserver.vn";
    process.env.SMTP_PORT = "465";
    delete process.env.SMTP_SECURE;
    process.env.SMTP_USER = "noreply@baophan.id.vn";
    process.env.SMTP_PASS = "secret-pass";
    process.env.EMAIL_FROM = "BaoLMS <noreply@baophan.id.vn>";

    const cfg465 = getSmtpConfig();
    expect(cfg465).toMatchObject({
      host: "pro12.emailserver.vn",
      port: 465,
      secure: true,
      user: "noreply@baophan.id.vn",
      from: "BaoLMS <noreply@baophan.id.vn>",
    });
    expect(isSmtpConfigured()).toBe(true);
    expect(getSmtpStatusSummary()).toEqual({
      configured: true,
      host: "pro12.emailserver.vn",
      port: 465,
      from: "BaoLMS <noreply@baophan.id.vn>",
    });

    process.env.SMTP_PORT = "587";
    expect(getSmtpConfig()?.secure).toBe(false);
  });
});

describe("Branded EN/VI email templates", () => {
  it("renders verification email with escaped HTML, link, and 6-digit code", () => {
    const msg = buildVerifyEmailMessage({
      brandName: "BaoLMS <Pro>",
      primaryColor: "#1D4E89",
      locale: "vi",
      recipientName: "An <Nguyen>",
      verifyUrl: "https://lms.baophan.id.vn/verify-email?token=abc",
      code: "042918",
    });
    expect(msg.subject).toContain("BaoLMS <Pro>");
    expect(msg.html).toContain("BaoLMS &lt;Pro&gt;");
    expect(msg.html).toContain("An &lt;Nguyen&gt;");
    expect(msg.html).toContain("042918");
    expect(msg.text).toContain("042918");
    expect(msg.text).toContain("https://lms.baophan.id.vn/verify-email?token=abc");
  });

  it("renders password reset and test emails cleanly", () => {
    const reset = buildPasswordResetMessage({
      brandName: "BaoLMS",
      primaryColor: "#1D4E89",
      locale: "en",
      recipientName: "Minh",
      resetUrl: "https://lms.baophan.id.vn/reset-password?token=xyz",
    });
    expect(reset.subject).toContain("Reset your password");
    expect(reset.html).toContain("https://lms.baophan.id.vn/reset-password?token=xyz");

    const test = buildTestEmailMessage({
      brandName: "BaoLMS & Co <Pro>",
      primaryColor: "#1D4E89",
      locale: "en",
      recipientEmail: "admin@baophan.id.vn",
    });
    expect(test.text).toContain("admin@baophan.id.vn");
    expect(test.text).toContain("BaoLMS & Co <Pro>");
    expect(test.text).not.toContain("&lt;");
    expect(test.html).toContain("BaoLMS &amp; Co &lt;Pro&gt;");
  });

  it("applies admin custom template overrides with variable interpolation and HTML escaping", () => {
    const customJson = JSON.stringify({
      verify: {
        en: {
          subject: "Welcome to {{brandName}}, {{name}}!",
          title: "Confirm your inbox",
          intro: "Hello {{name}} <script>alert(1)</script>\n\nCode: {{code}}",
          buttonLabel: "Confirm Now",
          expiryNote: "Valid for 1 day.",
          footer: "Sent by {{brandName}}",
        },
      },
    });
    expect(isValidEmailTemplatesJson(customJson)).toBe(true);
    expect(isValidEmailTemplatesJson("{not-json")).toBe(false);

    const msg = buildVerifyEmailMessage({
      brandName: "BaoLMS",
      primaryColor: "#1D4E89",
      locale: "en",
      recipientName: "Lan",
      verifyUrl: "https://lms.baophan.id.vn/verify-email?token=tok",
      code: "778899",
      customTemplatesJson: customJson,
    });
    expect(msg.subject).toBe("Welcome to BaoLMS, Lan!");
    expect(msg.html).toContain("Confirm your inbox");
    expect(msg.html).toContain("Confirm Now");
    expect(msg.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(msg.html).not.toContain("<script>");
    expect(msg.html).toContain("Sent by BaoLMS");

    // Unspecified locale falls back to defaults cleanly
    const resolved = resolveEmailTemplates(customJson);
    expect(resolved.verify.vi.buttonLabel).toBe("Xác nhận email");
  });

  it("performs single-pass variable interpolation without $& or chained {{link}} expansion", () => {
    const out = interpolateEmailVars("Hi {{name}}, welcome to {{brandName}} ({{code}} / {{link}})", {
      name: "Alice $& $$ $' {{link}} {{code}}",
      brandName: "Vibe$$LMS {{name}}",
      code: "123456",
      link: "https://lms.example.com/secret-token",
    });
    expect(out).toBe(
      "Hi Alice $& $$ $' {{link}} {{code}}, welcome to Vibe$$LMS {{name}} (123456 / https://lms.example.com/secret-token)",
    );
  });

  it("strips CR/LF characters from email subjects and states 24h link / 30m code expiry accurately", () => {
    const verify = buildVerifyEmailMessage({
      brandName: "BaoLMS\r\nBcc: attacker@evil.test",
      primaryColor: "#1D4E89",
      locale: "en",
      recipientName: "Minh\r\nInjected",
      verifyUrl: "https://lms.baophan.id.vn/verify-email?token=abc",
      code: "654321",
    });
    expect(verify.subject).not.toMatch(/[\r\n]/);

    const reset = buildPasswordResetMessage({
      brandName: "BaoLMS\nHeader: bad",
      primaryColor: "#1D4E89",
      locale: "en",
      recipientName: "Minh",
      resetUrl: "https://lms.baophan.id.vn/reset-password?token=xyz",
    });
    expect(reset.subject).not.toMatch(/[\r\n]/);

    const test = buildTestEmailMessage({
      brandName: "BaoLMS\r\nX-Injected: 1",
      primaryColor: "#1D4E89",
      locale: "vi",
      recipientEmail: "admin@baophan.id.vn",
    });
    expect(test.subject).not.toMatch(/[\r\n]/);

    expect(DEFAULT_EMAIL_TEMPLATES.verify.en.expiryNote).toContain("24 hours");
    expect(DEFAULT_EMAIL_TEMPLATES.verify.en.expiryNote).toContain("30 minutes");
    expect(DEFAULT_EMAIL_TEMPLATES.verify.vi.expiryNote).toContain("24 giờ");
    expect(DEFAULT_EMAIL_TEMPLATES.verify.vi.expiryNote).toContain("30 phút");
  });
});

describe("Cross-tab verification sync helpers", () => {
  it("normalizes emails and matches verified broadcasts accurately", () => {
    expect(normalizeVerifyEmail("  Student@Example.COM ")).toBe("student@example.com");
    expect(normalizeVerifyEmail("   ")).toBeNull();
    expect(normalizeVerifyEmail(undefined)).toBeNull();

    expect(doesVerifiedEmailMatch("Student@Example.com", "student@example.com")).toBe(true);
    expect(doesVerifiedEmailMatch("a@example.com", "b@example.com")).toBe(false);
    expect(doesVerifiedEmailMatch(null, "student@example.com")).toBe(true);
    expect(doesVerifiedEmailMatch("student@example.com", null)).toBe(true);
  });
});
