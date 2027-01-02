import type { Locale } from "@/lib/i18n/messages";
import {
  interpolateEmailVars,
  resolveEmailTemplates,
} from "@/lib/email/template-overrides";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeEmailSubject(subject: string): string {
  return subject.replace(/[\r\n]+/g, " ").trim();
}

function formatParagraphsHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        `<p style="margin:0 0 14px 0;">${escapeHtml(block).replace(/\n/g, "<br />")}</p>`,
    )
    .join("\n");
}

function wrapBrandedEmail(params: {
  brandName: string;
  primaryColor: string;
  title: string;
  bodyHtml: string;
  footerText: string;
}): string {
  const safeBrand = escapeHtml(params.brandName);
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.primaryColor)
    ? params.primaryColor
    : "#1D4E89";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(params.title)}</title>
  </head>
  <body style="margin:0;padding:24px 12px;background:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="background:${safeColor};padding:20px 24px;color:#ffffff;">
          <div style="font-size:18px;font-weight:800;letter-spacing:-0.01em;">${safeBrand}</div>
        </td>
      </tr>
      <tr>
        <td style="padding:26px 24px;font-size:14px;line-height:1.6;color:#1e293b;">
          <h1 style="margin:0 0 12px 0;font-size:19px;line-height:1.3;color:#0f172a;">${escapeHtml(params.title)}</h1>
          ${params.bodyHtml}
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:12px;color:#64748b;">
          ${escapeHtml(params.footerText)}
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildVerifyEmailMessage(params: {
  brandName: string;
  primaryColor: string;
  locale: Locale;
  recipientName: string;
  verifyUrl: string;
  code: string;
  customTemplatesJson?: string | null;
}): { subject: string; html: string; text: string } {
  const isVi = params.locale === "vi";
  const resolved = resolveEmailTemplates(params.customTemplatesJson).verify[params.locale];
  const vars = {
    name: params.recipientName,
    brandName: params.brandName,
    code: params.code,
    link: params.verifyUrl,
  };

  const subject = sanitizeEmailSubject(interpolateEmailVars(resolved.subject, vars));
  const title = interpolateEmailVars(resolved.title, vars);
  const intro = interpolateEmailVars(resolved.intro, vars);
  const buttonLabel = interpolateEmailVars(resolved.buttonLabel, vars);
  const expiry = interpolateEmailVars(resolved.expiryNote, vars);
  const footer = interpolateEmailVars(resolved.footer, vars);

  const safeUrl = escapeHtml(params.verifyUrl);
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.primaryColor)
    ? params.primaryColor
    : "#1D4E89";
  const codeLabel = isVi ? "Hoặc nhập mã xác nhận:" : "Or enter this verification code:";

  const bodyHtml = `
    ${formatParagraphsHtml(intro)}
    <p style="margin:4px 0 20px 0;">
      <a href="${safeUrl}" style="display:inline-block;padding:11px 22px;background:${safeColor};color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">${escapeHtml(buttonLabel)}</a>
    </p>
    <div style="margin:0 0 18px 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;text-align:center;">
      <div style="font-size:12px;color:#64748b;margin-bottom:6px;">${codeLabel}</div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:800;letter-spacing:0.25em;color:#0f172a;">${escapeHtml(params.code)}</div>
    </div>
    <p style="margin:0;font-size:12px;color:#64748b;">${escapeHtml(expiry)}</p>
  `;

  const text = `${intro}\n\n${buttonLabel}: ${params.verifyUrl}\n\n${codeLabel} ${params.code}\n\n${expiry}\n\n${footer}`;

  return {
    subject,
    html: wrapBrandedEmail({
      brandName: params.brandName,
      primaryColor: params.primaryColor,
      title,
      bodyHtml,
      footerText: footer,
    }),
    text,
  };
}

export function buildPasswordResetMessage(params: {
  brandName: string;
  primaryColor: string;
  locale: Locale;
  recipientName: string;
  resetUrl: string;
  customTemplatesJson?: string | null;
}): { subject: string; html: string; text: string } {
  const resolved = resolveEmailTemplates(params.customTemplatesJson).reset[params.locale];
  const vars = {
    name: params.recipientName,
    brandName: params.brandName,
    link: params.resetUrl,
  };

  const subject = sanitizeEmailSubject(interpolateEmailVars(resolved.subject, vars));
  const title = interpolateEmailVars(resolved.title, vars);
  const intro = interpolateEmailVars(resolved.intro, vars);
  const buttonLabel = interpolateEmailVars(resolved.buttonLabel, vars);
  const expiry = interpolateEmailVars(resolved.expiryNote, vars);
  const footer = interpolateEmailVars(resolved.footer, vars);

  const safeUrl = escapeHtml(params.resetUrl);
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.primaryColor)
    ? params.primaryColor
    : "#1D4E89";

  const bodyHtml = `
    ${formatParagraphsHtml(intro)}
    <p style="margin:4px 0 20px 0;">
      <a href="${safeUrl}" style="display:inline-block;padding:11px 22px;background:${safeColor};color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">${escapeHtml(buttonLabel)}</a>
    </p>
    <p style="margin:0;font-size:12px;color:#64748b;">${escapeHtml(expiry)}</p>
  `;

  const text = `${intro}\n\n${buttonLabel}: ${params.resetUrl}\n\n${expiry}\n\n${footer}`;

  return {
    subject,
    html: wrapBrandedEmail({
      brandName: params.brandName,
      primaryColor: params.primaryColor,
      title,
      bodyHtml,
      footerText: footer,
    }),
    text,
  };
}

export function buildTestEmailMessage(params: {
  brandName: string;
  primaryColor: string;
  locale: Locale;
  recipientEmail: string;
}): { subject: string; html: string; text: string } {
  const isVi = params.locale === "vi";
  const subject = sanitizeEmailSubject(
    isVi
      ? `[${params.brandName}] Email kiểm tra kết nối thành công`
      : `[${params.brandName}] Test email delivered`,
  );
  const title = isVi ? "Kết nối email hoạt động tốt" : "Email delivery is working";
  const bodyText = isVi
    ? `Email kiểm tra này được gửi từ ${params.brandName} tới ${params.recipientEmail}. Hệ thống xác nhận email và khôi phục mật khẩu đã sẵn sàng hoạt động.`
    : `This test email was sent from ${params.brandName} to ${params.recipientEmail}. Email verification and password recovery are ready to use.`;
  const bodyHtmlText = isVi
    ? `Email kiểm tra này được gửi từ ${escapeHtml(params.brandName)} tới ${escapeHtml(params.recipientEmail)}. Hệ thống xác nhận email và khôi phục mật khẩu đã sẵn sàng hoạt động.`
    : `This test email was sent from ${escapeHtml(params.brandName)} to ${escapeHtml(params.recipientEmail)}. Email verification and password recovery are ready to use.`;
  const footer = isVi
    ? "Email kiểm tra từ Bảng quản trị."
    : "Test message sent from the Admin Console.";

  return {
    subject,
    html: wrapBrandedEmail({
      brandName: params.brandName,
      primaryColor: params.primaryColor,
      title,
      bodyHtml: `<p style="margin:0;">${bodyHtmlText}</p>`,
      footerText: footer,
    }),
    text: `${title}\n\n${bodyText}`,
  };
}
