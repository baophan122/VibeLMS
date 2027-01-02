import type { Messages } from "@/lib/i18n/messages";

export type AuthErrorCode =
  | "RATE_LIMITED"
  | "INVALID_BODY"
  | "INVALID_CREDENTIALS"
  | "EMAIL_NOT_VERIFIED"
  | "LOGIN_SERVER_ERROR"
  | "SETUP_REQUIRED"
  | "SELF_REGISTRATION_DISABLED"
  | "INVALID_REGISTER_DETAILS"
  | "EMAIL_ALREADY_EXISTS"
  | "INVALID_INVITE_CODE"
  | "CLASSROOM_JOIN_DISABLED"
  | "REGISTER_SERVER_ERROR"
  | "SMTP_NOT_CONFIGURED"
  | "INVALID_EMAIL"
  | "FORGOT_SERVER_ERROR"
  | "INVALID_RESET_DETAILS"
  | "RESET_TOKEN_INVALID"
  | "RESET_TOKEN_USED"
  | "RESET_SERVER_ERROR"
  | "SETUP_ALREADY_COMPLETED"
  | "INVALID_SETUP_DETAILS"
  | "SETUP_SERVER_ERROR"
  | "VERIFY_INVALID_REQUEST"
  | "VERIFY_LINK_INVALID"
  | "VERIFY_CODE_FORMAT"
  | "VERIFY_CODE_INVALID"
  | "VERIFY_MISSING_INPUT"
  | "ACCOUNT_INACTIVE"
  | "VERIFY_CODE_USED"
  | "VERIFY_SERVER_ERROR"
  | "RESEND_COOLDOWN"
  | "MAIL_DELIVERY_FAILED"
  | "RESEND_SERVER_ERROR";

export function resolveAuthErrorMessage(
  data: { code?: string; error?: string; retryAfterSec?: number } | null | undefined,
  t: Messages,
  fallback: string,
): string {
  const code = data?.code as AuthErrorCode | undefined;
  const map = t.auth.errors;
  if (code && code in map) {
    const template = map[code];
    if (code === "RESEND_COOLDOWN") {
      const secs = typeof data?.retryAfterSec === "number" ? data.retryAfterSec : 60;
      return template.replace("{seconds}", String(secs));
    }
    return template;
  }
  return data?.error || fallback;
}
