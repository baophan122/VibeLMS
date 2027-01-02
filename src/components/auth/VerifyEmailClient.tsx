"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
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
import { ArrowLeft, CheckCircle2, Loader2, LogOut, Mail } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { BrandMark } from "@/components/ui";
import { LocaleToggle } from "@/components/ui/LocaleToggle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import { getVersionLabel } from "@/lib/version";
import {
  broadcastEmailVerified,
  doesVerifiedEmailMatch,
  subscribeEmailVerified,
} from "@/lib/auth/verify-sync";

export function VerifyEmailClient({
  brandName = "VibeLMS",
  logoFileId = null,
  signedInEmail = null,
  alreadyVerified = false,
}: {
  brandName?: string;
  logoFileId?: string | null;
  signedInEmail?: string | null;
  alreadyVerified?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLocale();
  const urlToken = searchParams.get("token") ?? "";
  const explicitUrlEmail = searchParams.get("email") ?? "";
  const initialEmail = explicitUrlEmail || (urlToken ? "" : (signedInEmail ?? ""));
  const emailDeliveryDelayed = searchParams.get("delayed") === "1";
  const effectiveAlreadyVerified = alreadyVerified && !urlToken;
  const suppressSessionSync = Boolean(urlToken) && alreadyVerified;

  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "verifying" | "verified" | "error">(
    effectiveAlreadyVerified ? "verified" : urlToken ? "verifying" : "idle",
  );
  const [canEnterDashboard, setCanEnterDashboard] = useState<boolean>(
    effectiveAlreadyVerified,
  );
  const [error, setError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const autoTriedRef = useRef(false);
  const redirectTimerRef = useRef<number | null>(null);
  const emailRef = useRef(email);
  useEffect(() => {
    emailRef.current = email;
  }, [email]);

  const scheduleDashboardRedirect = useCallback(
    (delayMs = 1000) => {
      if (redirectTimerRef.current !== null) return;
      redirectTimerRef.current = window.setTimeout(() => {
        router.push("/dashboard");
        router.refresh();
      }, delayMs);
    },
    [router],
  );

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (effectiveAlreadyVerified) {
      broadcastEmailVerified(signedInEmail);
      scheduleDashboardRedirect(1200);
    }
  }, [effectiveAlreadyVerified, signedInEmail, scheduleDashboardRedirect]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const checkSessionVerified = useCallback(async (): Promise<boolean> => {
    if (suppressSessionSync) return false;
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => ({}))) as {
        user?: { email?: string | null; emailVerifiedAt?: string | null } | null;
      };
      const u = data.user;
      if (u?.emailVerifiedAt && doesVerifiedEmailMatch(emailRef.current, u.email)) {
        setCanEnterDashboard(true);
        setError(null);
        setStatus("verified");
        scheduleDashboardRedirect(900);
        return true;
      }
    } catch {
      // Ignore transient network errors while polling
    }
    return false;
  }, [suppressSessionSync, scheduleDashboardRedirect]);

  // Auto-verify when opened via ?token=... email link
  useEffect(() => {
    if (effectiveAlreadyVerified || !urlToken || autoTriedRef.current) return;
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
          if (!signedInEmail && (await checkSessionVerified())) return;
          setStatus("error");
          setError(resolveAuthErrorMessage(data, t, t.auth.verifyInvalidError));
          return;
        }
        const isSignedIn = data.signedIn === true;
        setCanEnterDashboard(isSignedIn);
        setStatus("verified");
        broadcastEmailVerified(data.email ?? emailRef.current ?? signedInEmail);
        if (isSignedIn) {
          scheduleDashboardRedirect(1200);
        }
      } catch {
        if (!signedInEmail && (await checkSessionVerified())) return;
        setStatus("error");
        setError(t.auth.verifyInvalidError);
      }
    })();
  }, [
    effectiveAlreadyVerified,
    urlToken,
    signedInEmail,
    checkSessionVerified,
    scheduleDashboardRedirect,
    t,
  ]);

  // Sync verification automatically if the user verifies in another tab/window
  useEffect(() => {
    if (status === "verified" || suppressSessionSync) return;
    let cancelled = false;
    let retryTimer: number | null = null;

    const unsubscribe = subscribeEmailVerified((ev) => {
      if (cancelled || !doesVerifiedEmailMatch(emailRef.current, ev.email)) return;
      void (async () => {
        if (await checkSessionVerified()) return;
        // Brief retry in case the other tab's session cookie is still committing
        retryTimer = window.setTimeout(async () => {
          if (cancelled) return;
          if (await checkSessionVerified()) return;
          setCanEnterDashboard(false);
          setError(null);
          setStatus("verified");
        }, 350);
      })();
    });

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkSessionVerified();
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    // Gentle polling while tab is visible so verification in another window/device confirms automatically
    const pollTimer =
      status === "idle"
        ? window.setInterval(() => {
            if (document.visibilityState === "visible") {
              void checkSessionVerified();
            }
          }, 4000)
        : null;

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [status, suppressSessionSync, checkSessionVerified]);

  async function handleVerifyCode(e: FormEvent) {
    e.preventDefault();
    const digits = code.replace(/\D/g, "").slice(0, 6);
    if (digits.length !== 6) {
      setCodeError(t.auth.enterSixDigitCode);
      setError(t.auth.enterSixDigitCode);
      return;
    }
    setCodeError(null);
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
        if (!suppressSessionSync && (await checkSessionVerified())) return;
        const msg = resolveAuthErrorMessage(data, t, t.auth.verifyInvalidError);
        setStatus("idle");
        setCodeError(msg);
        setError(msg);
        return;
      }
      const isSignedIn = data.signedIn === true;
      setCanEnterDashboard(isSignedIn);
      setStatus("verified");
      broadcastEmailVerified(data.email ?? email.trim() ?? signedInEmail);
      if (isSignedIn) {
        scheduleDashboardRedirect(1000);
      }
    } catch {
      setStatus("idle");
      setError(t.auth.verifyInvalidError);
    }
  }

  async function handleResend() {
    const trimmedEmail = email.trim();
    if (!signedInEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setCodeError(null);
      setResendMsg(null);
      setError(t.auth.errors.INVALID_EMAIL);
      return;
    }
    setResendBusy(true);
    setCodeError(null);
    setError(null);
    setResendMsg(null);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trimmedEmail ? { email: trimmedEmail } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data.retryAfterSec === "number") {
          setCooldown(data.retryAfterSec);
        }
        setError(resolveAuthErrorMessage(data, t, t.auth.resendError));
        return;
      }
      if (data.alreadyVerified) {
        broadcastEmailVerified(trimmedEmail || signedInEmail);
        const signedIn = await checkSessionVerified();
        if (!signedIn) {
          setCanEnterDashboard(false);
          setStatus("verified");
        }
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

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  }

  const showSignOut = Boolean(signedInEmail) && !alreadyVerified && status !== "verified";
  const showDashboardLink = alreadyVerified || (status === "verified" && canEnterDashboard);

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
              <Link href={canEnterDashboard ? "/dashboard" : "/login"} className="vibe-btn-primary w-full">
                {canEnterDashboard ? t.nav.dashboard : t.auth.backToSignIn}
              </Link>
            </Flex>
          ) : urlToken && status === "verifying" ? (
            <Flex direction="column" gap="0.75rem" alignItems="center" className="py-6 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-vibe-brand" />
              <Text variation="secondary" fontSize="0.875rem">
                {t.auth.verifyingEmail}
              </Text>
            </Flex>
          ) : (
            <form onSubmit={handleVerifyCode}>
              <Flex direction="column" gap="1rem">
                {emailDeliveryDelayed && !resendMsg && (
                  <Alert variation="warning">{t.auth.verificationEmailDelayed}</Alert>
                )}
                {error && <Alert variation="error">{error}</Alert>}
                {resendMsg && <Alert variation="success">{resendMsg}</Alert>}

                {!signedInEmail && !explicitUrlEmail && (
                  <TextField
                    label={t.auth.emailLabel}
                    type="email"
                    inputMode="email"
                    enterKeyHint="next"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                )}

                <TextField
                  label={t.auth.verificationCodeLabel}
                  placeholder="123456"
                  inputMode="numeric"
                  enterKeyHint="done"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  hasError={Boolean(codeError)}
                  errorMessage={codeError ?? undefined}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                    if (codeError) setCodeError(null);
                  }}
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
                    ? t.auth.resendCooldownShort
                        .replace("{label}", t.auth.resendVerificationBtn)
                        .replace("{sec}", String(cooldown))
                    : t.auth.resendVerificationBtn}
                </Button>
              </Flex>
            </form>
          )}

          <Divider marginBlock="1.25rem" />
          <div className="text-center">
            {showSignOut ? (
              <Button
                type="button"
                size="small"
                variation="link"
                isLoading={signingOut}
                isDisabled={signingOut}
                onClick={handleSignOut}
              >
                <LogOut className="mr-1.5 h-3.5 w-3.5" />
                {t.common.signOut}
              </Button>
            ) : (
              <Link
                href={showDashboardLink ? "/dashboard" : "/login"}
                className="vibe-link inline-flex min-h-[40px] items-center gap-1.5 text-sm sm:min-h-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {showDashboardLink ? t.nav.dashboard : t.auth.backToSignIn}
              </Link>
            )}
          </div>
        </Card>

        <div className="text-center font-mono text-[11px] text-vibe-dim" aria-label={t.common.deployedVersionLabel}>
          {getVersionLabel()}
        </div>
      </div>
    </View>
  );
}
