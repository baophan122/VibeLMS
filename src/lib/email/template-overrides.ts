import { z } from "zod";
import type { Locale } from "@/lib/i18n/messages";

export type EmailTemplateKey = "verify" | "reset";

export interface EmailTemplateCopy {
  subject: string;
  title: string;
  intro: string;
  buttonLabel: string;
  expiryNote: string;
  footer: string;
}

export interface EmailTemplatesConfig {
  verify: Record<Locale, EmailTemplateCopy>;
  reset: Record<Locale, EmailTemplateCopy>;
}

const EmailTemplateCopyPartialSchema = z.object({
  subject: z.string().trim().max(160).optional(),
  title: z.string().trim().max(120).optional(),
  intro: z.string().trim().max(1200).optional(),
  buttonLabel: z.string().trim().max(60).optional(),
  expiryNote: z.string().trim().max(240).optional(),
  footer: z.string().trim().max(300).optional(),
});

export const EmailTemplatesOverrideSchema = z.object({
  verify: z
    .object({
      en: EmailTemplateCopyPartialSchema.optional(),
      vi: EmailTemplateCopyPartialSchema.optional(),
    })
    .optional(),
  reset: z
    .object({
      en: EmailTemplateCopyPartialSchema.optional(),
      vi: EmailTemplateCopyPartialSchema.optional(),
    })
    .optional(),
});

export type EmailTemplatesOverride = z.infer<typeof EmailTemplatesOverrideSchema>;

export const DEFAULT_EMAIL_TEMPLATES: EmailTemplatesConfig = {
  verify: {
    en: {
      subject: "[{{brandName}}] Verify your email address",
      title: "Verify your email address",
      intro:
        "Hi {{name}},\n\nThanks for signing up for {{brandName}}. Click the button below or enter the 6-digit code to verify your email:",
      buttonLabel: "Verify Email",
      expiryNote:
        "This verification link expires in 24 hours, and the 6-digit code expires in 30 minutes.",
      footer: "If you did not create this account, you can safely ignore this email.",
    },
    vi: {
      subject: "[{{brandName}}] Xác nhận địa chỉ email của bạn",
      title: "Xác nhận địa chỉ email",
      intro:
        "Xin chào {{name}},\n\nCảm ơn bạn đã đăng ký tài khoản tại {{brandName}}. Nhấn vào nút bên dưới hoặc nhập mã 6 chữ số để xác nhận email của bạn:",
      buttonLabel: "Xác nhận email",
      expiryNote:
        "Liên kết xác nhận có hiệu lực trong 24 giờ và mã 6 chữ số có hiệu lực trong 30 phút.",
      footer: "Nếu bạn không tạo tài khoản này, vui lòng bỏ qua email này.",
    },
  },
  reset: {
    en: {
      subject: "[{{brandName}}] Reset your password",
      title: "Reset your password",
      intro:
        "Hi {{name}},\n\nWe received a request to reset the password for your {{brandName}} account. Click the button below to choose a new password:",
      buttonLabel: "Reset Password",
      expiryNote: "This link expires in 30 minutes and can only be used once.",
      footer:
        "If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.",
    },
    vi: {
      subject: "[{{brandName}}] Đặt lại mật khẩu",
      title: "Đặt lại mật khẩu",
      intro:
        "Xin chào {{name}},\n\nChúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản {{brandName}} của bạn. Nhấn vào nút bên dưới để tạo mật khẩu mới:",
      buttonLabel: "Đặt lại mật khẩu",
      expiryNote: "Liên kết này có hiệu lực trong 30 phút và chỉ sử dụng được một lần.",
      footer:
        "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này — mật khẩu hiện tại của bạn vẫn an toàn.",
    },
  },
};

function mergeCopy(
  base: EmailTemplateCopy,
  override?: Partial<EmailTemplateCopy>,
): EmailTemplateCopy {
  if (!override) return { ...base };
  return {
    subject: override.subject?.trim() || base.subject,
    title: override.title?.trim() || base.title,
    intro: override.intro?.trim() || base.intro,
    buttonLabel: override.buttonLabel?.trim() || base.buttonLabel,
    expiryNote: override.expiryNote?.trim() || base.expiryNote,
    footer: override.footer?.trim() || base.footer,
  };
}

export function resolveEmailTemplates(rawJson?: string | null): EmailTemplatesConfig {
  if (!rawJson || !rawJson.trim()) {
    return {
      verify: {
        en: { ...DEFAULT_EMAIL_TEMPLATES.verify.en },
        vi: { ...DEFAULT_EMAIL_TEMPLATES.verify.vi },
      },
      reset: {
        en: { ...DEFAULT_EMAIL_TEMPLATES.reset.en },
        vi: { ...DEFAULT_EMAIL_TEMPLATES.reset.vi },
      },
    };
  }
  try {
    const parsedJson = JSON.parse(rawJson);
    const parsed = EmailTemplatesOverrideSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return resolveEmailTemplates("");
    }
    const ov = parsed.data;
    return {
      verify: {
        en: mergeCopy(DEFAULT_EMAIL_TEMPLATES.verify.en, ov.verify?.en),
        vi: mergeCopy(DEFAULT_EMAIL_TEMPLATES.verify.vi, ov.verify?.vi),
      },
      reset: {
        en: mergeCopy(DEFAULT_EMAIL_TEMPLATES.reset.en, ov.reset?.en),
        vi: mergeCopy(DEFAULT_EMAIL_TEMPLATES.reset.vi, ov.reset?.vi),
      },
    };
  } catch {
    return resolveEmailTemplates("");
  }
}

export function interpolateEmailVars(
  template: string,
  vars: {
    name?: string;
    brandName?: string;
    code?: string;
    link?: string;
  },
): string {
  const lookup: Record<string, string> = {
    name: vars.name ?? "",
    brandname: vars.brandName ?? "",
    code: vars.code ?? "",
    link: vars.link ?? "",
  };
  return template.replace(
    /\{\{\s*(name|brandName|code|link)\s*\}\}/gi,
    (_match, key: string) => lookup[key.toLowerCase()] ?? "",
  );
}

export function isValidEmailTemplatesJson(raw: string): boolean {
  if (!raw.trim()) return true;
  if (raw.length > 16_000) return false;
  try {
    const parsed = JSON.parse(raw);
    return EmailTemplatesOverrideSchema.safeParse(parsed).success;
  } catch {
    return false;
  }
}
