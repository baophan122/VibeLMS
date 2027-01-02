"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Flex, Heading, SwitchField, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { RefreshCw, Trash2 } from "lucide-react";
import { ClassroomDeleteModal, type ClassroomResourceCounts } from "./ClassroomDeleteModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { ClassroomDeleteResourcePolicy } from "@/lib/classrooms/delete-classroom";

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
  const [isArchived, setIsArchived] = useState(Boolean(classroom.isArchived));
  const [joinCode, setJoinCode] = useState(classroom.joinCode);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteCounts, setDeleteCounts] = useState<ClassroomResourceCounts | null>(null);
  const [deleteCountsLoading, setDeleteCountsLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const anyBusy = busy || regenBusy || deleting;

  useEffect(() => {
    if (!deleteOpen) return;
    const controller = new AbortController();
    setDeleteCountsLoading(true);
    fetch(`/api/classrooms/${classroom.id}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (controller.signal.aborted) return;
        const c = data?.classroom?._count;
        if (c && typeof c === "object") {
          setDeleteCounts({
            materials: Number(c.materials ?? 0),
            vocabDecks: Number(c.vocabDecks ?? 0),
            audienceExercises: Number(c.audienceExercises ?? 0),
            audienceIeltsTests: Number(c.audienceIeltsTests ?? 0),
          });
        } else {
          setDeleteCounts(null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDeleteCounts(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDeleteCountsLoading(false);
        }
      });
    return () => controller.abort();
  }, [deleteOpen, classroom.id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || regenBusy || deleting) return;
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3) {
      setSaved(false);
      setError(t.classrooms.titleMinLengthError);
      return;
    }
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: trimmedTitle,
          description,
          levelLabel,
          joinEnabled,
          isIeltsClass,
          isArchived,
        }),
      });
      if (res.ok) {
        setTitle(trimmedTitle);
        setSaved(true);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(typeof data?.error === "string" ? data.error : t.admin.saveSettingsFailed);
      }
    } catch {
      setError(t.admin.networkSaveError);
    } finally {
      setBusy(false);
    }
  }

  async function regenerate() {
    if (busy || regenBusy || deleting) return;
    setRegenBusy(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerateJoinCode: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data?.classroom?.joinCode === "string") {
        setJoinCode(data.classroom.joinCode);
        router.refresh();
      } else {
        setError(
          typeof data?.error === "string"
            ? data.error
            : t.classrooms.regenerateCodeError,
        );
      }
    } catch {
      setError(t.admin.networkSaveError);
    } finally {
      setRegenBusy(false);
    }
  }

  async function deleteClassroom(resourcePolicy: ClassroomDeleteResourcePolicy) {
    if (busy || regenBusy || deleting) return;
    setDeleting(true);
    setSaved(false);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroom.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resourcePolicy }),
      });
      if (res.ok) {
        setDeleteOpen(false);
        router.push("/classrooms");
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(
          typeof data?.error === "string" ? data.error : t.classrooms.deleteClassroomError,
        );
        setDeleteOpen(false);
      }
    } catch {
      setError(t.classrooms.deleteClassroomError);
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
    <Card variation="outlined" padding="1.5rem">
      <form onSubmit={save}>
        <Flex direction="column" gap="1rem">
          {saved && <Alert variation="success">{t.classrooms.settingsUpdated}</Alert>}
          {error && <Alert variation="error">{error}</Alert>}
          <TextField
            label={t.classrooms.titleField}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSaved(false);
              setError(null);
            }}
            required
          />
          <TextField
            label={t.classrooms.targetLevelField}
            value={levelLabel}
            onChange={(e) => {
              setLevelLabel(e.target.value);
              setSaved(false);
            }}
          />
          <TextAreaField
            label={t.classrooms.descriptionField}
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setSaved(false);
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-vibe-border bg-vibe-canvas p-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-vibe-sub">{t.classrooms.joinCodeHeading}</div>
              <div className="font-mono font-tabular text-xl font-extrabold text-vibe-brand">
                {joinCode}
              </div>
            </div>
            <Button
              type="button"
              size="small"
              isLoading={regenBusy}
              isDisabled={busy || deleting}
              onClick={regenerate}
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {t.classrooms.regenerateCode}
            </Button>
          </div>
          <SwitchField
            label={t.classrooms.allowJoinWithCode}
            isChecked={joinEnabled}
            onChange={(e) => {
              setJoinEnabled(e.target.checked);
              setSaved(false);
            }}
          />
          <SwitchField
            label={t.classrooms.ieltsClassToggle}
            isChecked={isIeltsClass}
            onChange={(e) => {
              setIsIeltsClass(e.target.checked);
              setSaved(false);
            }}
          />
          <SwitchField
            label={t.classrooms.archivedToggle}
            isChecked={isArchived}
            onChange={(e) => {
              setIsArchived(e.target.checked);
              setSaved(false);
            }}
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              variation="primary"
              isLoading={busy}
              isDisabled={regenBusy || deleting}
            >
              {t.classrooms.saveSettings}
            </Button>
          </div>
        </Flex>
      </form>
    </Card>

    <Card variation="outlined" padding="1.5rem" className="border-red-200 dark:border-red-900/60">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Heading level={5} className="font-bold text-red-700 dark:text-red-400">
            {t.classrooms.dangerZoneTitle}
          </Heading>
          <p className="mt-1 text-xs text-vibe-sub">{t.classrooms.deleteClassroomSub}</p>
        </div>
        <Button
          type="button"
          variation="destructive"
          size="small"
          isDisabled={anyBusy}
          onClick={() => {
            setSaved(false);
            setDeleteOpen(true);
          }}
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
          {t.classrooms.deleteClassroom}
        </Button>
      </div>
    </Card>

    <ClassroomDeleteModal
      open={deleteOpen}
      onClose={() => {
        if (!deleting) setDeleteOpen(false);
      }}
      onConfirm={(policy) => void deleteClassroom(policy)}
      classroomTitle={classroom.title}
      counts={deleteCounts}
      countsLoading={deleteCountsLoading}
      busy={deleting}
    />
    </div>
  );
}
