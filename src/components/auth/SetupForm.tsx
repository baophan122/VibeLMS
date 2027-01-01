"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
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

export function SetupForm({
  brandName = "VibeLMS",
  logoFileId = null,
}: {
  brandName?: string;
  logoFileId?: string | null;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(resolveAuthErrorMessage(data, t, t.auth.unableCompleteSetup));
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError(t.auth.networkSetupError);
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
            {t.auth.setupTitle}
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            {t.auth.setupSubtitle}
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          <form onSubmit={handleSubmit}>
            <Flex direction="column" gap="1rem">
              {error && (
                <Alert variation="error" isDismissible={false}>
                  {error}
                </Alert>
              )}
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
                autoComplete="email"
                required
                descriptiveText={t.auth.emailLoginHint}
                placeholder="admin@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <PasswordField
                label={
                  <span>
                    {t.auth.passwordLabel}{" "}
                    <span className="text-red-500" aria-hidden="true">*</span>
                  </span>
                }
                autoComplete="new-password"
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
                loadingText={t.auth.creatingAdmin}
                marginTop="0.25rem"
              >
                {t.auth.setupButton}
              </Button>
            </Flex>
          </form>
        </Card>

        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label={t.common.deployedVersionLabel}>
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
