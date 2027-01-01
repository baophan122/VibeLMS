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
  TextField,
  View,
} from "@aws-amplify/ui-react";
import { GraduationCap } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import { getVersionLabel } from "@/lib/version";

export function LoginForm({
  brandName = "VibeLMS",
  logoFileId = null,
  allowSelfRegistration = true,
}: {
  brandName?: string;
  logoFileId?: string | null;
  allowSelfRegistration?: boolean;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/dashboard";
  const passwordResetSuccess = searchParams.get("reset") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(data.email ?? email);
        }
        setError(resolveAuthErrorMessage(data, t, t.auth.signInFailed));
        return;
      }
      const safeNext =
        /^\/(?![/\\])/.test(nextPath) && !/[\x00-\x1f\x7f\\]/.test(nextPath)
          ? nextPath
          : "/dashboard";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError(t.auth.networkSignInError);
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
            {t.auth.welcomeBack}
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            {t.auth.signInSubtitle}
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          <form onSubmit={handleSubmit}>
            <Flex direction="column" gap="1rem">
              {passwordResetSuccess && !error && (
                <Alert variation="success" isDismissible={false}>
                  {t.auth.passwordResetSuccessMsg}
                </Alert>
              )}
              {error && (
                <Alert variation="error" isDismissible={false}>
                  <div>{error}</div>
                  {unverifiedEmail && (
                    <div className="mt-2">
                      <Link
                        href={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`}
                        className="font-bold underline"
                      >
                        {t.auth.goToVerifyEmail} →
                      </Link>
                    </div>
                  )}
                </Alert>
              )}
              <TextField
                label={t.auth.emailLabel}
                type="email"
                autoComplete="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <div>
                <PasswordField
                  label={t.auth.passwordLabel}
                  autoComplete="current-password"
                  required
                  placeholder={t.auth.passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <div className="mt-1.5 flex justify-end">
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
                  >
                    {t.auth.forgotPasswordLink}
                  </Link>
                </div>
              </div>
              <Button
                type="submit"
                variation="primary"
                isFullWidth
                isLoading={loading}
                loadingText={t.auth.signingIn}
                marginTop="0.25rem"
              >
                {t.common.signIn}
              </Button>
            </Flex>
          </form>

          {allowSelfRegistration && (
            <>
              <Divider marginBlock="1.25rem" />

              <Text textAlign="center" fontSize="0.875rem" variation="secondary">
                {t.auth.newStudent}{" "}
                <Link href="/register" className="font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]">
                  {t.auth.createAccount}
                </Link>
              </Text>
            </>
          )}
        </Card>

        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label={t.common.deployedVersionLabel}>
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
