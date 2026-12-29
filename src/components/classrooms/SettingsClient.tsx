"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Flex, SwitchField, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { RefreshCw } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function ClassroomSettingsClient({
  classroom,
}: {
  classroom: {
    id: string;
    title: string;
    description: string;
    levelLabel: string;
    joinCode: string;
    joinEnabled: boolean;
    isIeltsClass?: boolean;
    isArchived: boolean;
  };
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [title, setTitle] = useState(classroom.title);
  const [description, setDescription] = useState(classroom.description);
  const [levelLabel, setLevelLabel] = useState(classroom.levelLabel);
  const [joinEnabled, setJoinEnabled] = useState(classroom.joinEnabled);
  const [isIeltsClass, setIsIeltsClass] = useState(Boolean(classroom.isIeltsClass));
  const [joinCode, setJoinCode] = useState(classroom.joinCode);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, levelLabel, joinEnabled, isIeltsClass }),
      });
      if (res.ok) {
        setSaved(true);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? t.admin.saveSettingsFailed);
      }
    } catch {
      setError(t.admin.networkSaveError);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    setRegenBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateJoinCode: true }),
      });
      if (res.ok) {
        const data = await res.json();
        setJoinCode(data.classroom.joinCode);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? t.profile.regenerateCodeError);
      }
    } catch {
      setError(t.admin.networkSaveError);
    } finally {
      setRegenBusy(false);
    }
  }

  return (
    <Card variation="outlined" padding="1.5rem" className="max-w-2xl">
      <form onSubmit={save}>
        <Flex direction="column" gap="1rem">
          {saved && <Alert variation="success">{t.classrooms.settingsUpdated}</Alert>}
          {error && <Alert variation="error">{error}</Alert>}
          <TextField label={t.classrooms.titleField} value={title} onChange={(e) => setTitle(e.target.value)} required />
          <TextField label={t.classrooms.targetLevelField} value={levelLabel} onChange={(e) => setLevelLabel(e.target.value)} />
          <TextAreaField label={t.classrooms.descriptionField} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-vibe-border bg-vibe-canvas p-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">{t.classrooms.joinCodeHeading}</div>
              <div className="font-mono text-xl font-extrabold text-[var(--vibe-primary,#1D4E89)] dark:text-[#60A5FA]">
                {joinCode}
              </div>
            </div>
            <Button type="button" size="small" isLoading={regenBusy} onClick={regenerate}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {t.classrooms.regenerateCode}
            </Button>
          </div>
          <SwitchField
            label={t.classrooms.allowJoinWithCode}
            isChecked={joinEnabled}
            onChange={(e) => setJoinEnabled(e.target.checked)}
          />
          <SwitchField
            label={t.classrooms.ieltsClassToggle}
            isChecked={isIeltsClass}
            onChange={(e) => setIsIeltsClass(e.target.checked)}
          />
          <div className="flex justify-end">
            <Button type="submit" variation="primary" isLoading={busy}>
              {t.classrooms.saveSettings}
            </Button>
          </div>
        </Flex>
      </form>
    </Card>
  );
}
