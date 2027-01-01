"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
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

  // Dismiss banner automatically if verified in another tab/window or device
  useEffect(() => {
    if (verified) return;
    let cancelled = false;

    const checkSession = async () => {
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

    const unsubscribe = subscribeEmailVerified((ev) => {
      if (!cancelled && doesVerifiedEmailMatch(email, ev.email)) {
        markVerifiedHere();
      }
    });

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void checkSession();
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkSession();
      }
    }, 15_000);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.clearInterval(poll);
    };
  }, [verified, email, markVerifiedHere]);

  if (verified) return null;

  async function handleResend() {
    setResendBusy(true);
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
      setStatusMsg({ tone: "error", text: t.auth.enterSixDigitCode });
      return;
    }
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
        setStatusMsg({ tone: "error", text: resolveAuthErrorMessage(data, t, t.auth.verifyInvalidError) });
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
            {statusMsg && !modalOpen ? ` · ${statusMsg.text}` : ""}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setStatusMsg(null);
              setModalOpen(true);
            }}
            className="rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
          >
            {t.auth.enterCodeBtn}
          </button>
          <button
            type="button"
            disabled={resendBusy || cooldown > 0}
            onClick={handleResend}
            className="rounded-md border border-amber-400/70 bg-white/80 px-2.5 py-1 text-[11px] font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
          >
            {cooldown > 0 ? `${t.auth.resendShort} (${cooldown}s)` : t.auth.resendShort}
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
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
            <Flex justifyContent="space-between" alignItems="center" wrap="wrap" gap="0.5rem">
              <Button
                type="button"
                size="small"
                isLoading={resendBusy}
                isDisabled={cooldown > 0}
                onClick={handleResend}
              >
                {cooldown > 0
                  ? `${t.auth.resendVerificationBtn} (${cooldown}s)`
                  : t.auth.resendVerificationBtn}
              </Button>
              <div className="flex items-center gap-2">
                <Button size="small" type="button" isDisabled={verifyBusy} onClick={() => setModalOpen(false)}>
                  {t.common.cancel}
                </Button>
                <Button size="small" type="submit" variation="primary" isLoading={verifyBusy}>
                  {t.auth.verifyEmailBtn}
                </Button>
              </div>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </>
  );
}
