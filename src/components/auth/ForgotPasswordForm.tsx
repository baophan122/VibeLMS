"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
  Divider,
  Flex,
  Heading,
  Text,
  TextField,
  View,
} from "@aws-amplify/ui-react";
import { ArrowLeft, GraduationCap, MailCheck } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import { getVersionLabel } from "@/lib/version";

export function ForgotPasswordForm({
  brandName = "VibeLMS",
  logoFileId = null,
  smtpConfigured = false,
}: {
  brandName?: string;
  logoFileId?: string | null;
  smtpConfigured?: boolean;
}) {
  const { t } = useLocale();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolveAuthErrorMessage(data, t, t.auth.forgotError));
        return;
      }
      setSent(true);
    } catch {
      setError(t.auth.forgotError);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View className="relative flex min-h-screen flex-col items-center justify-center bg-vibe-canvas px-4 py-6 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-end gap-2 sm:fixed sm:right-4 sm:top-4 sm:z-10">
          <LocaleToggle />
          <ThemeToggle />
        </div>
        <div className="flex flex-col items-center text-center">
          <Link href="/" className="mb-4 flex items-center gap-2.5">
            {logoFileId ? (
              <img
                src={`/api/files/${logoFileId}`}
                alt={brandName}
                className="h-10 w-10 rounded-xl border border-vibe-border bg-white object-contain p-0.5 shadow-sm"
              />
            ) : (
              <div className="vibe-brand-bg flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm">
                <GraduationCap className="h-6 w-6" />
              </div>
            )}
            <span className="text-xl font-extrabold tracking-tight text-vibe-ink">{brandName}</span>
          </Link>
          <Heading level={3} className="font-bold">
            {t.auth.forgotTitle}
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            {t.auth.forgotSubtitle}
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          {!smtpConfigured && process.env.NODE_ENV === "production" ? (
            <Flex direction="column" gap="1rem">
              <Alert variation="info">{t.auth.smtpUnavailableHelp}</Alert>
              <Link href="/login" className="vibe-btn-primary w-full">
                <ArrowLeft className="h-4 w-4" /> {t.auth.backToSignIn}
              </Link>
            </Flex>
          ) : sent ? (
            <Flex direction="column" gap="1rem" alignItems="center" className="text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <MailCheck className="h-6 w-6" />
              </div>
              <Heading level={5} className="font-bold">
                {t.auth.resetEmailSentTitle}
              </Heading>
              <Text variation="secondary" fontSize="0.875rem">
                {t.auth.resetEmailSentBody}
              </Text>
              <Link href="/login" className="vibe-btn-primary mt-1 w-full">
                {t.auth.backToSignIn}
              </Link>
            </Flex>
          ) : (
            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="1rem">
                {error && <Alert variation="error">{error}</Alert>}
                <TextField
                  label={t.auth.emailLabel}
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button
                  type="submit"
                  variation="primary"
                  isFullWidth
                  isLoading={loading}
                >
                  {t.auth.sendResetLinkBtn}
                </Button>
              </Flex>
            </form>
          )}

          <Divider marginBlock="1.25rem" />
          <div className="text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {t.auth.backToSignIn}
            </Link>
          </div>
        </Card>

        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label={t.common.deployedVersionLabel}>
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
