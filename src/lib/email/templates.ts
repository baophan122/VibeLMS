import type { Locale } from "@/lib/i18n/messages";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
}): { subject: string; html: string; text: string } {
  const isVi = params.locale === "vi";
  const safeName = escapeHtml(params.recipientName);
  const safeUrl = escapeHtml(params.verifyUrl);
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.primaryColor)
    ? params.primaryColor
    : "#1D4E89";

  const subject = isVi
    ? `[${params.brandName}] Xác nhận địa chỉ email của bạn`
    : `[${params.brandName}] Verify your email address`;

  const title = isVi ? "Xác nhận địa chỉ email" : "Verify your email address";
  const greeting = isVi ? `Xin chào ${safeName},` : `Hi ${safeName},`;
  const intro = isVi
    ? `Cảm ơn bạn đã đăng ký tài khoản tại ${escapeHtml(params.brandName)}. Nhấn vào nút bên dưới hoặc nhập mã 6 chữ số để xác nhận email của bạn:`
    : `Thanks for signing up for ${escapeHtml(params.brandName)}. Click the button below or enter the 6-digit code to verify your email:`;
  const buttonLabel = isVi ? "Xác nhận email" : "Verify Email";
  const codeLabel = isVi ? "Hoặc nhập mã xác nhận:" : "Or enter this verification code:";
  const expiry = isVi
    ? "Liên kết và mã xác nhận có hiệu lực trong 24 giờ."
    : "This link and code will expire in 24 hours.";
  const footer = isVi
    ? "Nếu bạn không tạo tài khoản này, vui lòng bỏ qua email này."
    : "If you did not create this account, you can safely ignore this email.";

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">${greeting}</p>
    <p style="margin:0 0 18px 0;">${intro}</p>
    <p style="margin:0 0 20px 0;">
      <a href="${safeUrl}" style="display:inline-block;padding:11px 22px;background:${safeColor};color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">${buttonLabel}</a>
    </p>
    <div style="margin:0 0 18px 0;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;text-align:center;">
      <div style="font-size:12px;color:#64748b;margin-bottom:6px;">${codeLabel}</div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:800;letter-spacing:0.25em;color:#0f172a;">${escapeHtml(params.code)}</div>
    </div>
    <p style="margin:0;font-size:12px;color:#64748b;">${expiry}</p>
  `;

  const text = isVi
    ? `Xin chào ${params.recipientName},\n\nXác nhận email tài khoản ${params.brandName} của bạn tại liên kết:\n${params.verifyUrl}\n\nHoặc nhập mã xác nhận: ${params.code}\n\nLiên kết và mã có hiệu lực trong 24 giờ.`
    : `Hi ${params.recipientName},\n\nVerify your ${params.brandName} email address here:\n${params.verifyUrl}\n\nOr enter this verification code: ${params.code}\n\nThis link and code expire in 24 hours.`;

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
}): { subject: string; html: string; text: string } {
  const isVi = params.locale === "vi";
  const safeName = escapeHtml(params.recipientName);
  const safeUrl = escapeHtml(params.resetUrl);
  const safeColor = /^#[0-9A-Fa-f]{6}$/.test(params.primaryColor)
    ? params.primaryColor
    : "#1D4E89";

  const subject = isVi
    ? `[${params.brandName}] Đặt lại mật khẩu`
    : `[${params.brandName}] Reset your password`;

  const title = isVi ? "Đặt lại mật khẩu" : "Reset your password";
  const greeting = isVi ? `Xin chào ${safeName},` : `Hi ${safeName},`;
  const intro = isVi
    ? `Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản ${escapeHtml(params.brandName)} của bạn. Nhấn vào nút bên dưới để tạo mật khẩu mới:`
    : `We received a request to reset the password for your ${escapeHtml(params.brandName)} account. Click the button below to choose a new password:`;
  const buttonLabel = isVi ? "Đặt lại mật khẩu" : "Reset Password";
  const expiry = isVi
    ? "Liên kết này có hiệu lực trong 30 phút và chỉ sử dụng được một lần."
    : "This link expires in 30 minutes and can only be used once.";
  const footer = isVi
    ? "Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này — mật khẩu hiện tại của bạn vẫn an toàn."
    : "If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.";

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">${greeting}</p>
    <p style="margin:0 0 18px 0;">${intro}</p>
    <p style="margin:0 0 20px 0;">
      <a href="${safeUrl}" style="display:inline-block;padding:11px 22px;background:${safeColor};color:#ffffff;text-decoration:none;font-weight:700;border-radius:8px;font-size:14px;">${buttonLabel}</a>
    </p>
    <p style="margin:0;font-size:12px;color:#64748b;">${expiry}</p>
  `;

  const text = isVi
    ? `Xin chào ${params.recipientName},\n\nĐặt lại mật khẩu ${params.brandName} của bạn tại liên kết:\n${params.resetUrl}\n\nLiên kết có hiệu lực trong 30 phút.`
    : `Hi ${params.recipientName},\n\nReset your ${params.brandName} password here:\n${params.resetUrl}\n\nThis link expires in 30 minutes.`;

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
  const subject = isVi
    ? `[${params.brandName}] Email kiểm tra kết nối thành công`
    : `[${params.brandName}] Test email delivered`;
  const title = isVi ? "Kết nối email hoạt động tốt" : "Email delivery is working";
  const body = isVi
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
      bodyHtml: `<p style="margin:0;">${body}</p>`,
      footerText: footer,
    }),
    text: `${title}\n\n${body}`,
  };
}
