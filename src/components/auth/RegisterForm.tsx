"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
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
import { ArrowLeft } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { BrandMark } from "@/components/ui";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import { getVersionLabel } from "@/lib/version";

export function RegisterForm({
  allowSelfRegistration = true,
  brandName = "VibeLMS",
  logoFileId = null,
}: {
  allowSelfRegistration?: boolean;
  brandName?: string;
  logoFileId?: string | null;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, inviteCode: inviteCode.trim().toUpperCase() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolveAuthErrorMessage(data, t, t.auth.unableCreateAccount));
        return;
      }
      if (data.requiresEmailVerification) {
        const delayedParam = data.verificationEmailSent === false ? "&delayed=1" : "";
        router.push(`/verify-email?email=${encodeURIComponent(email.trim())}${delayedParam}`);
        router.refresh();
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(t.auth.networkRegisterError);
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
            {t.auth.registerTitle}
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            {t.auth.registerSubtitle}
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          {!allowSelfRegistration ? (
            <Flex direction="column" gap="1rem">
              <Alert variation="warning">
                {t.auth.registrationDisabled}
              </Alert>
              <Link href="/login" className="vibe-btn-primary w-full">
                <ArrowLeft className="h-4 w-4" /> {t.auth.backToSignIn}
              </Link>
            </Flex>
          ) : (
            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="1rem">
                {error && <Alert variation="error">{error}</Alert>}
                <Text fontSize="0.75rem" variation="tertiary">
                  <span className="font-semibold text-red-500" aria-hidden="true">*</span>{" "}
                  {t.auth.requiredNote}
                </Text>
                <TextField
                  label={
                    <span>
                      {t.auth.fullName}{" "}
                      <span className="text-red-500" aria-hidden="true">*</span>
                    </span>
                  }
                  autoComplete="name"
                  enterKeyHint="next"
                  required
                  placeholder={t.auth.fullNamePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <TextField
                  label={
                    <span>
                      {t.auth.emailLabel}{" "}
                      <span className="text-red-500" aria-hidden="true">*</span>
                    </span>
                  }
                  type="email"
                  inputMode="email"
                  enterKeyHint="next"
                  autoComplete="email"
                  required
                  descriptiveText={t.auth.emailLoginHint}
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <TextField
                  label={
                    <span>
                      {t.auth.inviteCodeLabel}{" "}
                      <span className="text-red-500" aria-hidden="true">*</span>
                    </span>
                  }
                  enterKeyHint="next"
                  required
                  descriptiveText={t.auth.inviteCodeHint}
                  placeholder={t.auth.inviteCodePlaceholder}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                />
                <PasswordField
                  label={
                    <span>
                      {t.auth.passwordLabel}{" "}
                      <span className="text-red-500" aria-hidden="true">*</span>
                    </span>
                  }
                  autoComplete="new-password"
                  enterKeyHint="done"
                  required
                  descriptiveText={t.auth.passwordRule}
                  placeholder={t.auth.createPasswordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <Button
                  type="submit"
                  variation="primary"
                  isFullWidth
                  isLoading={loading}
                  loadingText={t.auth.creatingAccount}
                >
                  {t.auth.createAccount}
                </Button>
              </Flex>
            </form>
          )}
          <Divider marginBlock="1.25rem" />
          <Text textAlign="center" fontSize="0.875rem" variation="secondary">
            {t.auth.alreadyHaveAccount}{" "}
            <Link
              href="/login"
              className="vibe-link inline-flex min-h-[40px] items-center sm:min-h-0"
            >
              {t.common.signIn}
            </Link>
          </Text>
        </Card>

        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label={t.common.deployedVersionLabel}>
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
