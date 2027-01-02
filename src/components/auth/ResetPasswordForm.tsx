"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
  Divider,
  Flex,
  Heading,
  PasswordField,
  Text,
  View,
} from "@aws-amplify/ui-react";
import { ArrowLeft } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { BrandMark } from "@/components/ui";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import { getVersionLabel } from "@/lib/version";

export function ResetPasswordForm({
  brandName = "VibeLMS",
  logoFileId = null,
}: {
  brandName?: string;
  logoFileId?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLocale();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const effectiveConfirmError =
    confirmPassword.length > 0 && password !== confirmPassword
      ? t.profile.passwordMismatch
      : confirmError;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPasswordError(null);
    setConfirmError(null);
    if (password.length < 8) {
      setPasswordError(t.auth.passwordRule);
      setError(t.auth.passwordRule);
      return;
    }
    if (password !== confirmPassword) {
      setConfirmError(t.profile.passwordMismatch);
      setError(t.profile.passwordMismatch);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolveAuthErrorMessage(data, t, t.auth.resetInvalidError));
        return;
      }
      router.push("/login?reset=1");
      router.refresh();
    } catch {
      setError(t.auth.resetInvalidError);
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
            <BrandMark brandName={brandName} logoFileId={logoFileId} size="lg" />
            <span className="text-xl font-extrabold tracking-tight text-vibe-ink">{brandName}</span>
          </Link>
          <Heading level={1} className="text-xl font-bold">
            {t.auth.resetTitle}
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            {t.auth.resetSubtitle}
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          {!token ? (
            <Flex direction="column" gap="1rem">
              <Alert variation="error">{t.auth.resetInvalidError}</Alert>
              <Link href="/forgot-password" className="vibe-btn-primary w-full">
                {t.auth.requestNewResetLink}
              </Link>
            </Flex>
          ) : (
            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="1rem">
                {error && <Alert variation="error">{error}</Alert>}
                <PasswordField
                  label={t.profile.newPasswordLabel}
                  autoComplete="new-password"
                  enterKeyHint="next"
                  required
                  descriptiveText={t.auth.passwordRule}
                  hasError={Boolean(passwordError)}
                  errorMessage={passwordError ?? undefined}
                  value={password}
                  onChange={(e) => {
                    const next = e.target.value;
                    setPassword(next);
                    if (passwordError && next.length >= 8) setPasswordError(null);
                    if (confirmError && next === confirmPassword) setConfirmError(null);
                  }}
                />
                <PasswordField
                  label={t.profile.confirmPasswordLabel}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  hasError={Boolean(effectiveConfirmError)}
                  errorMessage={effectiveConfirmError ?? undefined}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (confirmError) setConfirmError(null);
                  }}
                />
                <Button
                  type="submit"
                  variation="primary"
                  isFullWidth
                  isLoading={loading}
                >
                  {t.profile.updatePasswordBtn}
                </Button>
              </Flex>
            </form>
          )}

          <Divider marginBlock="1.25rem" />
          <div className="text-center">
            <Link
              href="/login"
              className="vibe-link inline-flex min-h-[40px] items-center gap-1.5 text-sm sm:min-h-0"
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
