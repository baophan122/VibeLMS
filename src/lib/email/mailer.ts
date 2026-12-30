import nodemailer from "nodemailer";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface SmtpStatusSummary {
  configured: boolean;
  host: string | null;
  port: number | null;
  from: string | null;
}

export function getSmtpConfig(): SmtpConfig | null {
  const host = (process.env.SMTP_HOST ?? "").trim();
  const user = (process.env.SMTP_USER ?? "").trim();
  const pass = (process.env.SMTP_PASS ?? "").trim();
  if (!host || !user || !pass) return null;

  const portRaw = Number.parseInt(process.env.SMTP_PORT ?? "465", 10);
  const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 465;
  const secureEnv = (process.env.SMTP_SECURE ?? "").trim().toLowerCase();
  const secure =
    secureEnv === "true" || secureEnv === "1"
      ? true
      : secureEnv === "false" || secureEnv === "0"
        ? false
        : port === 465;

  const from = (process.env.EMAIL_FROM ?? "").trim() || user;

  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  return getSmtpConfig() !== null;
}

export function getSmtpStatusSummary(): SmtpStatusSummary {
  const cfg = getSmtpConfig();
  if (!cfg) {
    return { configured: false, host: null, port: null, from: null };
  }
  return {
    configured: true,
    host: cfg.host,
    port: cfg.port,
    from: cfg.from,
  };
}

export function getAppBaseUrl(request?: Request): string {
  const configured = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (request) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      new URL(request.url).protocol.replace(/:$/, "");
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.trim();
    if (host) {
      return `${proto}://${host}`;
    }
  }
  return "http://localhost:3000";
}

export async function sendMail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; mode: "smtp" | "console" }> {
  const cfg = getSmtpConfig();
  if (!cfg) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[Mailer:console] SMTP not configured. Would send email to=${params.to} subject="${params.subject}"\n${params.text}`,
      );
    }
    return { delivered: false, mode: "console" };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  await transporter.sendMail({
    from: cfg.from,
    to: params.to,
    subject: params.subject,
    html: params.html,
    text: params.text,
  });

  return { delivered: true, mode: "smtp" };
}
