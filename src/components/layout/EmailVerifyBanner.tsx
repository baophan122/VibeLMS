"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Flex, TextField } from "@aws-amplify/ui-react";
import { Mail } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { resolveAuthErrorMessage } from "@/lib/auth/error-messages";
import {
  broadcastEmailVerified,
  doesVerifiedEmailMatch,
  subscribeEmailVerified,
} from "@/lib/auth/verify-sync";

const VERIFY_POLL_MODAL_OPEN_MS = 15_000;
const VERIFY_POLL_BACKGROUND_MS = 120_000;
const VERIFY_VISIBILITY_COOLDOWN_MS = 15_000;

export function EmailVerifyBanner({ email }: { email: string }) {
  const router = useRouter();
  const { t } = useLocale();
  const [verified, setVerified] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [code, setCode] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [statusMsg, setStatusMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const lastCheckAtRef = useRef(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const markVerifiedHere = useCallback(() => {
    setModalOpen(false);
    setVerified(true);
    router.refresh();
  }, [router]);

  // Instant cross-tab sync when verified in the same browser
  useEffect(() => {
    if (verified) return;
    return subscribeEmailVerified((ev) => {
      if (doesVerifiedEmailMatch(email, ev.email)) {
        markVerifiedHere();
      }
    });
  }, [verified, email, markVerifiedHere]);

  // Dismiss banner automatically if verified on another device (15s while modal open, 120s otherwise)
  useEffect(() => {
    if (verified) return;
    let cancelled = false;

    const checkSession = async () => {
      lastCheckAtRef.current = Date.now();
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json().catch(() => ({}))) as {
          user?: { email?: string | null; emailVerifiedAt?: string | null } | null;
        };
        if (
          !cancelled &&
          data.user?.emailVerifiedAt &&
          doesVerifiedEmailMatch(email, data.user.email)
        ) {
          markVerifiedHere();
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastCheckAtRef.current < VERIFY_VISIBILITY_COOLDOWN_MS) return;
      void checkSession();
    };

    document.addEventListener("visibilitychange", onVisibility);
    const pollIntervalMs = modalOpen ? VERIFY_POLL_MODAL_OPEN_MS : VERIFY_POLL_BACKGROUND_MS;
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkSession();
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(poll);
    };
  }, [verified, email, modalOpen, markVerifiedHere]);

  if (verified) return null;

  async function handleResend() {
    setResendBusy(true);
    setCodeError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (typeof data.retryAfterSec === "number") setCooldown(data.retryAfterSec);
        setStatusMsg({ tone: "error", text: resolveAuthErrorMessage(data, t, t.auth.resendError) });
        return;
      }
      if (data.alreadyVerified) {
        broadcastEmailVerified(email);
        markVerifiedHere();
        return;
      }
      setCooldown(60);
      setStatusMsg({ tone: "success", text: t.auth.verificationResentMsg });
    } catch {
      setStatusMsg({ tone: "error", text: t.auth.resendError });
    } finally {
      setResendBusy(false);
    }
  }

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    const digits = code.replace(/\D/g, "").slice(0, 6);
    if (digits.length !== 6) {
      setCodeError(t.auth.enterSixDigitCode);
      setStatusMsg({ tone: "error", text: t.auth.enterSixDigitCode });
      return;
    }
    setCodeError(null);
    setVerifyBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: digits }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = resolveAuthErrorMessage(data, t, t.auth.verifyInvalidError);
        setCodeError(msg);
        setStatusMsg({ tone: "error", text: msg });
        return;
      }
      broadcastEmailVerified(email);
      markVerifiedHere();
    } catch {
      setStatusMsg({ tone: "error", text: t.auth.verifyInvalidError });
    } finally {
      setVerifyBusy(false);
    }
  }

  return (
    <>
      <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/70 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 font-semibold">
          <Mail className="h-3.5 w-3.5 shrink-0" />
          <span className="break-words">
            {t.auth.verifyBannerText.replace("{email}", email)}
            <span role={statusMsg?.tone === "error" ? "alert" : "status"} aria-live="polite">
              {statusMsg && !modalOpen ? ` · ${statusMsg.text}` : ""}
            </span>
          </span>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setStatusMsg(null);
              setCodeError(null);
              setModalOpen(true);
            }}
            className="vibe-btn-primary vibe-btn-sm"
          >
            {t.auth.enterCodeBtn}
          </button>
          <button
            type="button"
            disabled={resendBusy || cooldown > 0}
            onClick={handleResend}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            {cooldown > 0
              ? t.auth.resendCooldownShort
                  .replace("{label}", t.auth.resendShort)
                  .replace("{sec}", String(cooldown))
              : t.auth.resendShort}
          </button>
        </div>
      </div>

      <ModalDialog
        open={modalOpen}
        onClose={() => !verifyBusy && setModalOpen(false)}
        title={t.auth.verifyEmailTitle}
        subtitle={email}
      >
        <form onSubmit={handleVerify}>
          <Flex direction="column" gap="1rem">
            {statusMsg && <Alert variation={statusMsg.tone}>{statusMsg.text}</Alert>}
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
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-4">
              <Button
                type="button"
                isLoading={resendBusy}
                isDisabled={cooldown > 0}
                onClick={handleResend}
              >
                {cooldown > 0
                  ? t.auth.resendCooldownShort
                      .replace("{label}", t.auth.resendVerificationBtn)
                      .replace("{sec}", String(cooldown))
                  : t.auth.resendVerificationBtn}
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" isDisabled={verifyBusy} onClick={() => setModalOpen(false)}>
                  {t.common.cancel}
                </Button>
                <Button type="submit" variation="primary" isLoading={verifyBusy}>
                  {t.auth.verifyEmailBtn}
                </Button>
              </div>
            </div>
          </Flex>
        </form>
      </ModalDialog>
    </>
  );
}
