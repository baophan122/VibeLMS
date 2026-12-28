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
import { GraduationCap, ChevronDown, ChevronUp } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { getVersionLabel } from "@/lib/version";

const DEMO_ACCOUNTS = [
  { label: "Teacher", email: "teacher@vibelms.local", pass: "Teacher123!", desc: "David Henderson · Classrooms & Grading" },
  { label: "Student 1", email: "minh@vibelms.local", pass: "Student123!", desc: "Minh Nguyen · Band 7.0 Report" },
  { label: "Student 2", email: "elena@vibelms.local", pass: "Student123!", desc: "Elena Morales · Pending Grading" },
  { label: "Admin", email: "admin@vibelms.local", pass: "Admin123!", desc: "Claire Bennett · System Console" },
];

export function LoginForm({
  brandName = "VibeLMS",
  logoFileId = null,
}: {
  brandName?: string;
  logoFileId?: string | null;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showDemo, setShowDemo] = useState(true);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Sign in failed");
        return;
      }
      router.push(nextPath.startsWith("/") ? nextPath : "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <View className="relative flex min-h-screen items-center justify-center bg-vibe-canvas px-4 py-12">
      <div className="fixed right-4 top-4 z-10">
        <LocaleToggle />
      </div>
      <div className="w-full max-w-md space-y-6">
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
              {error && (
                <Alert variation="error" isDismissible={false}>
                  {error}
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
              <PasswordField
                label={t.auth.passwordLabel}
                autoComplete="current-password"
                required
                placeholder={t.auth.passwordPlaceholder}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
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

          <Divider marginBlock="1.25rem" />

          <Text textAlign="center" fontSize="0.875rem" variation="secondary">
            {t.auth.newStudent}{" "}
            <Link href="/register" className="font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]">
              {t.auth.createAccount}
            </Link>
          </Text>
        </Card>

        <Card variation="outlined" padding="1rem">
          <button
            type="button"
            onClick={() => setShowDemo((v) => !v)}
            className="flex w-full items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-vibe-sub"
          >
            <span>{t.auth.demoAccounts}</span>
            {showDemo ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showDemo && (
            <div className="mt-3 grid gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword(acc.pass);
                    setError(null);
                  }}
                  className="flex items-center justify-between rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-2 text-left transition hover:border-[#1D4E89]"
                >
                  <div>
                    <div className="text-xs font-bold text-vibe-ink">
                      {acc.label}{" "}
                      <span className="font-mono font-normal text-vibe-sub">({acc.email})</span>
                    </div>
                    <div className="text-[11px] text-vibe-dim">{acc.desc}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#1D4E89] dark:text-[#60A5FA]">
                    {t.auth.fillDemo}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Card>
        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label="Deployed version">
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
