"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Card,
  Heading,
  SwitchField,
  TextField,
} from "@aws-amplify/ui-react";
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  HelpCircle,
  Link2,
  RefreshCw,
  Save,
  Unlink,
  XCircle,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { DriveStatusSummary } from "@/lib/storage/gdrive-config";
import { formatBytes } from "@/lib/utils";

interface DriveTestResult {
  ok: boolean;
  accountEmail: string;
  usedBytes: number;
  limitBytes: number;
  videosFolder: { ok: boolean; name?: string; error?: string };
  documentsFolder: { ok: boolean; name?: string; error?: string };
}

export function GoogleDriveSettingsCard({
  initialDrive,
  callbackUrl,
  initialNotice = null,
}: {
  initialDrive: DriveStatusSummary;
  callbackUrl: string;
  initialNotice?: { kind: "success" | "error"; text: string } | null;
}) {
  const router = useRouter();
  const { t } = useLocale();

  const [drive, setDrive] = useState<DriveStatusSummary>(initialDrive);
  const [enabled, setEnabled] = useState(initialDrive.enabled);
  const [clientId, setClientId] = useState(initialDrive.clientId);
  const [clientSecret, setClientSecret] = useState("");
  const [videosFolderId, setVideosFolderId] = useState(initialDrive.videosFolderId);
  const [documentsFolderId, setDocumentsFolderId] = useState(initialDrive.documentsFolderId);
  const [thresholdMbInput, setThresholdMbInput] = useState(String(initialDrive.thresholdMb));
  const [maxUploadSizeMbInput, setMaxUploadSizeMbInput] = useState(
    String(initialDrive.maxUploadSizeMb),
  );

  useEffect(() => {
    setDrive(initialDrive);
    setThresholdMbInput(String(initialDrive.thresholdMb));
    setMaxUploadSizeMbInput(String(initialDrive.maxUploadSizeMb));
  }, [initialDrive]);

  function clampDriveInt(raw: string, min: number, max: number, fallback: number): number {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
  }

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(!initialDrive.connected);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(
    initialNotice,
  );
  const [testResult, setTestResult] = useState<DriveTestResult | null>(null);

  async function saveDriveConfig(silentSuccess = false): Promise<DriveStatusSummary | null> {
    if (saving) return null;
    setSaving(true);
    if (!silentSuccess) setNotice(null);
    const clampedThreshold = clampDriveInt(thresholdMbInput, 1, 200, drive.thresholdMb);
    const clampedMaxSize = clampDriveInt(maxUploadSizeMbInput, 10, 500, drive.maxUploadSizeMb);
    setThresholdMbInput(String(clampedThreshold));
    setMaxUploadSizeMbInput(String(clampedMaxSize));
    try {
      const res = await fetch("/api/admin/gdrive/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driveEnabled: enabled,
          driveClientId: clientId.trim(),
          ...(clientSecret.trim() ? { driveClientSecret: clientSecret.trim() } : {}),
          driveVideosFolderId: videosFolderId.trim(),
          driveDocumentsFolderId: documentsFolderId.trim(),
          driveThresholdMb: clampedThreshold,
          driveMaxUploadSizeMb: clampedMaxSize,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.drive) {
        setNotice({ kind: "error", text: data.error ?? t.admin.saveSettingsFailed });
        return null;
      }
      setDrive(data.drive);
      setClientId(data.drive.clientId);
      setClientSecret("");
      setVideosFolderId(data.drive.videosFolderId);
      setDocumentsFolderId(data.drive.documentsFolderId);
      setThresholdMbInput(String(data.drive.thresholdMb));
      setMaxUploadSizeMbInput(String(data.drive.maxUploadSizeMb));
      setEnabled(data.drive.enabled);
      if (!silentSuccess) {
        setNotice({ kind: "success", text: t.admin.driveSavedMsg });
      }
      router.refresh();
      return data.drive as DriveStatusSummary;
    } catch {
      setNotice({ kind: "error", text: t.admin.networkSaveError });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleConnect() {
    setNotice(null);
    const saved = await saveDriveConfig(true);
    if (!saved) return;
    if (!saved.configured) {
      setNotice({ kind: "error", text: t.admin.driveSaveCredsFirst });
      return;
    }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- intentional full-page navigation to OAuth 302 Route Handler
    window.location.href = "/api/admin/gdrive/auth";
  }

  async function handleTest() {
    if (testing || saving) return;
    setTesting(true);
    setNotice(null);
    setTestResult(null);
    try {
      const res = await fetch("/api/admin/gdrive/test", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.result) {
        setNotice({ kind: "error", text: data.error ?? t.admin.driveTestFailed });
        return;
      }
      setTestResult(data.result);
      setNotice({
        kind: data.result.ok ? "success" : "error",
        text: data.result.ok ? t.admin.driveTestSuccessMsg : t.admin.driveTestPartialMsg,
      });
      if (data.result.accountEmail) {
        setDrive((prev) => ({ ...prev, accountEmail: data.result.accountEmail }));
      }
    } catch {
      setNotice({ kind: "error", text: t.admin.driveTestFailed });
    } finally {
      setTesting(false);
    }
  }

  async function confirmDisconnect() {
    if (disconnecting) return;
    setDisconnecting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/gdrive/disconnect", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.drive) {
        setDrive(data.drive);
        setEnabled(false);
        setTestResult(null);
        setDisconnectOpen(false);
        setNotice({ kind: "success", text: t.admin.driveDisconnectedMsg });
        router.refresh();
      } else {
        setNotice({ kind: "error", text: data?.error ?? t.admin.saveSettingsFailed });
      }
    } catch {
      setNotice({ kind: "error", text: t.admin.saveSettingsFailed });
    } finally {
      setDisconnecting(false);
    }
  }

  function copyCallbackUrl() {
    navigator.clipboard?.writeText(callbackUrl).then(() => {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }).catch(() => {});
  }

  const badgeVariation = drive.connected
    ? enabled
      ? "success"
      : "info"
    : "warning";
  const badgeText = drive.connected
    ? enabled
      ? t.admin.driveConnectedBadge
      : t.admin.drivePausedBadge
    : t.admin.driveNotConnectedBadge;

  return (
    <Card variation="outlined" padding="1.5rem">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cloud className="h-4 w-4 text-vibe-brand" />
          <Heading level={5} className="font-bold">
            {t.admin.driveSectionTitle}
          </Heading>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge size="small" variation={badgeVariation} className="shrink-0 whitespace-nowrap">
            {badgeText}
          </Badge>
          {drive.envManaged && (
            <Badge size="small" variation="info" className="shrink-0 whitespace-nowrap">
              {t.admin.driveEnvManagedBadge}
            </Badge>
          )}
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            {t.admin.driveSetupGuideTitle}
          </button>
        </div>
      </div>

      <p className="mb-4 text-xs text-vibe-sub">{t.admin.driveSectionSub}</p>

      {notice && (
        <div className="mb-4">
          <Alert
            variation={notice.kind}
            isDismissible
            onDismiss={() => setNotice(null)}
          >
            {notice.text}
          </Alert>
        </div>
      )}

      {guideOpen && (
        <div className="mb-4 rounded-xl border border-vibe-border bg-vibe-canvas p-3.5 text-xs text-vibe-sub">
          <ol className="list-decimal space-y-1.5 pl-4">
            <li>{t.admin.driveSetupStep1}</li>
            <li>{t.admin.driveSetupStep2}</li>
            <li>{t.admin.driveSetupStep3}</li>
            <li>{t.admin.driveSetupStep4}</li>
          </ol>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
          <SwitchField
            label={t.admin.driveEnabledLabel}
            labelPosition="end"
            isChecked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          {drive.connected && drive.accountEmail && (
            <span className="text-xs font-semibold text-vibe-sub">
              {t.admin.driveConnectedAccount}:{" "}
              <strong className="text-vibe-ink">{drive.accountEmail}</strong>
            </span>
          )}
        </div>

        <div className="rounded-xl border border-vibe-border bg-vibe-canvas p-3">
          <div className="mb-1 text-xs font-semibold text-vibe-sub">
            {t.admin.driveCallbackUrlLabel}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-lg border border-vibe-border bg-vibe-surface px-2.5 py-1.5 font-mono text-xs text-vibe-ink">
              {callbackUrl}
            </code>
            <Button type="button" size="small" onClick={copyCallbackUrl}>
              {copiedUrl ? (
                <>
                  <Check className="mr-1 h-3.5 w-3.5" /> {t.admin.driveCopiedUrl}
                </>
              ) : (
                <>
                  <Copy className="mr-1 h-3.5 w-3.5" /> {t.admin.driveCopyUrl}
                </>
              )}
            </Button>
          </div>
          <p className="mt-1 text-[11px] text-vibe-dim">{t.admin.driveCallbackUrlHint}</p>
        </div>

        <div className="grid items-end gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <TextField
            label={t.admin.driveClientIdLabel}
            placeholder="xxxx.apps.googleusercontent.com"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          />
          <TextField
            label={t.admin.driveClientSecretLabel}
            type="password"
            placeholder={
              drive.hasClientSecret
                ? t.admin.driveClientSecretSavedPlaceholder
                : t.admin.driveClientSecretPlaceholder
            }
            value={clientSecret}
            onChange={(e) => setClientSecret(e.target.value)}
          />
        </div>

        <div className="grid items-end gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <TextField
            label={t.admin.driveVideosFolderLabel}
            descriptiveText={t.admin.driveVideosFolderHint}
            placeholder="https://drive.google.com/drive/folders/..."
            value={videosFolderId}
            onChange={(e) => setVideosFolderId(e.target.value)}
          />
          <TextField
            label={t.admin.driveDocumentsFolderLabel}
            descriptiveText={t.admin.driveDocumentsFolderHint}
            placeholder="https://drive.google.com/drive/folders/..."
            value={documentsFolderId}
            onChange={(e) => setDocumentsFolderId(e.target.value)}
          />
        </div>

        <div className="grid items-end gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <TextField
            label={t.admin.driveThresholdLabel}
            descriptiveText={t.admin.driveThresholdHint}
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            value={thresholdMbInput}
            onChange={(e) => setThresholdMbInput(e.target.value)}
            onBlur={() =>
              setThresholdMbInput(String(clampDriveInt(thresholdMbInput, 1, 200, drive.thresholdMb)))
            }
          />
          <TextField
            label={t.admin.driveMaxSizeLabel}
            descriptiveText={t.admin.driveMaxSizeHint}
            type="number"
            inputMode="numeric"
            min={10}
            max={500}
            value={maxUploadSizeMbInput}
            onChange={(e) => setMaxUploadSizeMbInput(e.target.value)}
            onBlur={() =>
              setMaxUploadSizeMbInput(
                String(clampDriveInt(maxUploadSizeMbInput, 10, 500, drive.maxUploadSizeMb)),
              )
            }
          />
        </div>

        {testResult && (
          <div className="grid gap-2.5 rounded-xl border border-vibe-border bg-vibe-canvas p-3 text-xs sm:grid-cols-3">
            <div>
              <div className="font-bold text-vibe-sub">{t.admin.driveQuotaLabel}</div>
              <div className="mt-1 font-mono font-semibold text-vibe-ink">
                {formatBytes(testResult.usedBytes)}
                {testResult.limitBytes > 0 ? ` / ${formatBytes(testResult.limitBytes)}` : ""}
              </div>
            </div>
            <div>
              <div className="font-bold text-vibe-sub">{t.admin.driveVideosFolderStatus}</div>
              <div className="mt-1 flex items-center gap-1 font-semibold">
                {testResult.videosFolder.ok ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate text-emerald-700 dark:text-emerald-400">
                      {testResult.videosFolder.name || t.admin.driveFolderOk}
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                    <span className="truncate text-red-600 dark:text-red-400">
                      {testResult.videosFolder.error}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div>
              <div className="font-bold text-vibe-sub">{t.admin.driveDocumentsFolderStatus}</div>
              <div className="mt-1 flex items-center gap-1 font-semibold">
                {testResult.documentsFolder.ok ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate text-emerald-700 dark:text-emerald-400">
                      {testResult.documentsFolder.name || t.admin.driveFolderOk}
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                    <span className="truncate text-red-600 dark:text-red-400">
                      {testResult.documentsFolder.error}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-vibe-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="small"
              variation="primary"
              isLoading={saving}
              onClick={() => void saveDriveConfig(false)}
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {t.admin.driveSaveBtn}
            </Button>
            <Button
              type="button"
              size="small"
              isDisabled={saving}
              onClick={() => void handleConnect()}
            >
              <Link2 className="mr-1.5 h-3.5 w-3.5" />
              {drive.connected ? t.admin.driveReconnectBtn : t.admin.driveConnectBtn}
            </Button>
            <Button
              type="button"
              size="small"
              isLoading={testing}
              isDisabled={!drive.connected || saving}
              onClick={() => void handleTest()}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {t.admin.driveTestBtn}
            </Button>
          </div>
          {drive.connected && (
            <Button
              type="button"
              size="small"
              variation="destructive"
              onClick={() => setDisconnectOpen(true)}
            >
              <Unlink className="mr-1.5 h-3.5 w-3.5" />
              {t.admin.driveDisconnectBtn}
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        onConfirm={confirmDisconnect}
        title={t.admin.driveDisconnectConfirmTitle}
        subtitle={drive.accountEmail}
        body={t.admin.driveDisconnectConfirmBody}
        confirmLabel={t.admin.driveDisconnectBtn}
        busy={disconnecting}
      />
    </Card>
  );
}
