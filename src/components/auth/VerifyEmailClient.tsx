"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
import { ArrowLeft, CheckCircle2, GraduationCap, Loader2, Mail } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { getVersionLabel } from "@/lib/version";

export function VerifyEmailClient({
  brandName = "VibeLMS",
  logoFileId = null,
  signedInEmail = null,
}: {
  brandName?: string;
  logoFileId?: string | null;
  signedInEmail?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLocale();
  const urlToken = searchParams.get("token") ?? "";
  const urlEmail = searchParams.get("email") ?? signedInEmail ?? "";

  const [email, setEmail] = useState(urlEmail);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    urlToken ? "verifying" : "idle",
  );
  const [error, setError] = useState<string | null>(null);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const autoTriedRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!urlToken || autoTriedRef.current) return;
    autoTriedRef.current = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: urlToken }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setStatus("error");
          setError(data.error ?? t.auth.verifyInvalidError);
          return;
        }
        setStatus("verified");
        window.setTimeout(() => {
          router.push("/dashboard");
          router.refresh();
        }, 1200);
      } catch {
        setStatus("error");
        setError(t.auth.verifyInvalidError);
      }
    })();
  }, [urlToken, router, t.auth.verifyInvalidError]);

  async function handleVerifyCode(e: FormEvent) {
    e.preventDefault();
    const digits = code.replace(/\D/g, "").slice(0, 6);
    if (digits.length !== 6) {
      setError(t.auth.enterSixDigitCode);
      return;
    }
    setError(null);
    setStatus("verifying");
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: digits,
          ...(email.trim() ? { email: email.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus("idle");
        setError(data.error ?? t.auth.verifyInvalidError);
        return;
      }
      setStatus("verified");
      window.setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, 1000);
    } catch {
      setStatus("idle");
      setError(t.auth.verifyInvalidError);
    }
  }

  async function handleResend() {
    setResendBusy(true);
    setError(null);
    setResendMsg(null);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(email.trim() ? { email: email.trim() } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data.retryAfterSec === "number") {
          setCooldown(data.retryAfterSec);
        }
        setError(data.error ?? t.auth.resendError);
        return;
      }
      setCooldown(60);
      setResendMsg(t.auth.verificationResentMsg);
    } catch {
      setError(t.auth.resendError);
    } finally {
      setResendBusy(false);
    }
  }

  return (
    <View className="relative flex min-h-screen flex-col items-center justify-center bg-vibe-canvas px-4 py-6 sm:py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-end sm:fixed sm:right-4 sm:top-4 sm:z-10">
          <LocaleToggle />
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
            {t.auth.verifyEmailTitle}
          </Heading>
          <Text variation="tertiary" fontSize="0.875rem" marginTop="0.25rem">
            {email ? t.auth.verifyEmailSentTo.replace("{email}", email) : t.auth.verifyEmailSubtitle}
          </Text>
        </div>

        <Card variation="outlined" padding="1.75rem">
          {status === "verified" ? (
            <Flex direction="column" gap="1rem" alignItems="center" className="text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <Heading level={5} className="font-bold">
                {t.auth.emailVerifiedTitle}
              </Heading>
              <Text variation="secondary" fontSize="0.875rem">
                {t.auth.emailVerifiedBody}
              </Text>
              <Link href="/dashboard" className="vibe-btn-primary w-full">
                {t.nav.dashboard}
              </Link>
            </Flex>
          ) : urlToken && status === "verifying" ? (
            <Flex direction="column" gap="0.75rem" alignItems="center" className="py-6 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[var(--vibe-primary,#1D4E89)]" />
              <Text variation="secondary" fontSize="0.875rem">
                {t.auth.verifyingEmail}
              </Text>
            </Flex>
          ) : (
            <form onSubmit={handleVerifyCode}>
              <Flex direction="column" gap="1rem">
                {error && <Alert variation="error">{error}</Alert>}
                {resendMsg && <Alert variation="success">{resendMsg}</Alert>}

                {!signedInEmail && !urlEmail && (
                  <TextField
                    label={t.auth.emailLabel}
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                )}

                <TextField
                  label={t.auth.verificationCodeLabel}
                  placeholder="123456"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />

                <Button
                  type="submit"
                  variation="primary"
                  isFullWidth
                  isLoading={status === "verifying"}
                >
                  {t.auth.verifyEmailBtn}
                </Button>

                <Button
                  type="button"
                  isFullWidth
                  isLoading={resendBusy}
                  isDisabled={cooldown > 0}
                  onClick={handleResend}
                >
                  <Mail className="mr-1.5 h-4 w-4" />
                  {cooldown > 0
                    ? `${t.auth.resendVerificationBtn} (${cooldown}s)`
                    : t.auth.resendVerificationBtn}
                </Button>
              </Flex>
            </form>
          )}

          <Divider marginBlock="1.25rem" />
          <div className="text-center">
            <Link
              href={signedInEmail ? "/dashboard" : "/login"}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4E89] hover:underline dark:text-[#60A5FA]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {signedInEmail ? t.nav.dashboard : t.auth.backToSignIn}
            </Link>
          </div>
        </Card>

        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label="Deployed version">
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
