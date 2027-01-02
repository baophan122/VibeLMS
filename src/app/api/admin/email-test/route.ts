import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoleApi, readOptionalJsonBody, handleApiError } from "@/lib/auth/guards";
import { isSmtpConfigured, sendMail } from "@/lib/email/mailer";
import { buildTestEmailMessage } from "@/lib/email/templates";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";

const TestEmailSchema = z.object({
  to: z.string().trim().email("Enter a valid email address").optional(),
});

export async function POST(request: Request) {
  try {
    const admin = await requireRoleApi(["ADMIN"]);
    if (!isSmtpConfigured()) {
      return NextResponse.json(
        {
          error:
            "SMTP is not configured. Add SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS to your environment file and restart the server.",
        },
        { status: 400 },
      );
    }

    const body = await readOptionalJsonBody(request);
    const parsed = TestEmailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid recipient email" },
        { status: 400 },
      );
    }

    const recipient = parsed.data.to || admin.email;
    const [settings, { locale }] = await Promise.all([getSiteSettings(), getServerMessages()]);
    const msg = buildTestEmailMessage({
      brandName: settings.brandName,
      primaryColor: settings.primaryColor,
      locale,
      recipientEmail: recipient,
    });

    try {
      await sendMail({ to: recipient, ...msg });
    } catch (smtpErr) {
      console.error("[Admin Email Test Error]", smtpErr);
      const rawCode =
        smtpErr &&
        typeof smtpErr === "object" &&
        "code" in smtpErr &&
        typeof (smtpErr as { code?: unknown }).code === "string"
          ? (smtpErr as { code: string }).code
          : null;
      const sanitizedError =
        rawCode === "EAUTH"
          ? "SMTP authentication failed. Check your SMTP username and password."
          : rawCode === "ECONNECTION" || rawCode === "ETIMEDOUT" || rawCode === "ESOCKET"
            ? "Could not connect to the SMTP server. Check SMTP host, port, and TLS settings."
            : "Failed to send test email. Check your SMTP configuration and server logs.";
      return NextResponse.json(
        { error: sanitizedError, ...(rawCode ? { code: rawCode } : {}) },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true, to: recipient });
  } catch (error) {
    return handleApiError(error);
  }
}
