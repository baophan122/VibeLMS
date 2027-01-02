"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, PasswordField } from "@aws-amplify/ui-react";
import { KeyRound } from "lucide-react";
import { ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";

export function ChangePasswordCard({
  onSuccess,
}: {
  onSuccess?: (message: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const effectiveConfirmError =
    confirmPassword.length > 0 && newPassword !== confirmPassword
      ? t.profile.passwordMismatch
      : confirmError;

  function closeModal() {
    if (busy) return;
    setOpen(false);
    setError(null);
    setNewPasswordError(null);
    setConfirmError(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  function resolvePasswordError(code?: string, status?: number): string {
    switch (code) {
      case "CURRENT_PASSWORD_INCORRECT":
        return t.auth.currentPasswordIncorrect;
      case "PASSWORD_SAME_AS_CURRENT":
        return t.auth.passwordSameAsCurrent;
      case "INVALID_PASSWORD":
        return t.auth.errors.INVALID_RESET_DETAILS;
      case "RATE_LIMITED":
        return t.auth.errors.RATE_LIMITED;
      case "ACCOUNT_NOT_FOUND":
      default:
        if (status === 429) return t.auth.errors.RATE_LIMITED;
        return t.auth.passwordUpdateFailed;
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNewPasswordError(null);
    setConfirmError(null);
    if (newPassword.length < 8) {
      setNewPasswordError(t.auth.passwordRule);
      setError(t.auth.passwordRule);
      return;
    }
    if (newPassword !== confirmPassword) {
      setConfirmError(t.profile.passwordMismatch);
      setError(t.profile.passwordMismatch);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          signOutOthers,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolvePasswordError(data?.code, res.status));
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setOpen(false);
      onSuccess?.(t.profile.passwordChanged);
    } catch {
      setError(t.auth.passwordUpdateFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        onClick={() => {
          setError(null);
          setNewPasswordError(null);
          setConfirmError(null);
          setOpen(true);
        }}
      >
        <KeyRound className="mr-1.5 h-4 w-4" />
        {t.profile.changePasswordBtn}
      </Button>

      <ModalDialog
        open={open}
        onClose={closeModal}
        title={t.profile.changePasswordBtn}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Alert variation="error">{error}</Alert>}
          <PasswordField
            label={t.profile.currentPasswordLabel}
            required
            autoComplete="current-password"
            enterKeyHint="next"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <div className="space-y-1.5">
            <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <PasswordField
                label={t.profile.newPasswordLabel}
                required
                autoComplete="new-password"
                enterKeyHint="next"
                hasError={Boolean(newPasswordError)}
                errorMessage={newPasswordError ?? undefined}
                value={newPassword}
                onChange={(e) => {
                  const next = e.target.value;
                  setNewPassword(next);
                  if (newPasswordError && next.length >= 8) setNewPasswordError(null);
                  if (confirmError && next === confirmPassword) setConfirmError(null);
                }}
              />
              <PasswordField
                label={t.profile.confirmPasswordLabel}
                required
                autoComplete="new-password"
                enterKeyHint="done"
                hasError={Boolean(effectiveConfirmError)}
                errorMessage={effectiveConfirmError ?? undefined}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (confirmError) setConfirmError(null);
                }}
              />
            </div>
            <p className="text-xs text-vibe-dim">{t.auth.passwordRule}</p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-vibe-sub">
            <input
              type="checkbox"
              checked={signOutOthers}
              onChange={(e) => setSignOutOthers(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--vibe-primary,#1D4E89)]"
            />
            <span>{t.profile.signOutOtherDevices}</span>
          </label>

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
            <Button type="button" isDisabled={busy} onClick={closeModal}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variation="primary" isLoading={busy}>
              {t.profile.updatePasswordBtn}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
