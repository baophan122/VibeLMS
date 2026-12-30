import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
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

    const body = await request.json().catch(() => ({}));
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
      const detail =
        smtpErr instanceof Error ? smtpErr.message : "SMTP connection failed";
      return NextResponse.json(
        { error: `Failed to send test email: ${detail}` },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true, to: recipient });
  } catch (error) {
    return handleApiError(error);
  }
}
