"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, SwitchField, Text, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { Plus, Users, KeyRound, BookOpen, Award, QrCode } from "lucide-react";
import { EmptyState, ModalDialog, PageHeader } from "@/components/ui";
import { QrScannerPanel } from "./QrScannerModal";
import { useLocale } from "@/components/providers/LocaleProvider";

interface ClassroomCardItem {
  id: string;
  title: string;
  description: string;
  levelLabel: string;
  accentColor: string;
  joinCode: string;
  isIeltsClass?: boolean;
  isArchived: boolean;
  teacher: { name: string };
  _count: { members: number; assignments: number; ieltsAssignments: number };
}

const ACCENTS = ["#1D4E89", "#0E7490", "#6D28D9", "#047857", "#B45309", "#BE123C"];

export function ClassroomsClient({
  role,
  initialClassrooms,
}: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  initialClassrooms: ClassroomCardItem[];
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [classrooms, setClassrooms] = useState(initialClassrooms);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  // Create form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [levelLabel, setLevelLabel] = useState("B2 / General English");
  const [isIeltsClass, setIsIeltsClass] = useState(false);
  const [accentColor, setAccentColor] = useState("#1D4E89");
  const [joinCode, setJoinCode] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const canCreate = role === "TEACHER" || role === "ADMIN";

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/classrooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, levelLabel, accentColor, isIeltsClass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to create classroom");
        return;
      }
      setCreateOpen(false);
      setTitle("");
      setDescription("");
      setIsIeltsClass(false);
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/classrooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to join classroom");
        return;
      }
      setJoinOpen(false);
      setJoinCode("");
      // Refresh classroom list
      const listRes = await fetch("/api/classrooms");
      if (listRes.ok) {
        const listData = await listRes.json();
        setClassrooms(listData.classrooms);
      }
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={t.classrooms.eyebrow}
        title={t.classrooms.title}
        subtitle={t.classrooms.subtitle}
        actions={
          <>
            <Button
              variation={canCreate ? undefined : "primary"}
              onClick={() => {
                setError(null);
                setJoinOpen(true);
              }}
            >
              <KeyRound className="mr-1.5 h-4 w-4" />
              {t.classrooms.joinWithCode}
            </Button>
            {canCreate && (
              <Button
                variation="primary"
                onClick={() => {
                  setError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                {t.classrooms.newClassroom}
              </Button>
            )}
          </>
        }
      />

      {classrooms.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No classrooms yet"
          description={
            canCreate
              ? "Create your first classroom to generate a join code and enroll students."
              : "Ask your teacher for a join code (for the demo cohort, try IELTS7)."
          }
          action={
            <Button
              variation="primary"
              onClick={() => (canCreate ? setCreateOpen(true) : setJoinOpen(true))}
            >
              {canCreate ? "Create Classroom" : "Join with Code"}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {classrooms.map((c) => (
            <Link key={c.id} href={`/classrooms/${c.id}`} className="group">
              <Card variation="outlined" padding="0" className="overflow-hidden transition hover:shadow-md">
                <div className="h-2.5 w-full" style={{ backgroundColor: c.accentColor }} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge size="small" variation="info">
                        {c.levelLabel}
                      </Badge>
                      {c.isIeltsClass && (
                        <Badge size="small" variation="success">
                          {t.classrooms.ieltsClassBadge}
                        </Badge>
                      )}
                    </div>
                    {canCreate && (
                      <span className="rounded bg-vibe-muted px-2 py-0.5 font-mono text-[11px] font-bold text-vibe-sub">
                        {c.joinCode}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 text-base font-extrabold text-vibe-ink group-hover:text-[#1D4E89] dark:group-hover:text-[#60A5FA]">
                    {c.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-vibe-sub">
                    {c.description || "Structured English learning & IELTS prep cohort."}
                  </p>
                  <div className="mt-4 flex items-center gap-4 border-t border-vibe-border pt-3 text-xs text-vibe-sub">
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {c._count.members}
                    </span>
                    <span className="flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5" />
                      {c._count.assignments}
                    </span>
                    <span className="flex items-center gap-1">
                      <Award className="h-3.5 w-3.5" />
                      {c._count.ieltsAssignments}
                    </span>
                    <span className="ml-auto truncate text-[11px] text-vibe-dim">
                      {c.teacher.name}
                    </span>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <ModalDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Classroom"
        subtitle="A unique join code will be generated automatically."
      >
        <form onSubmit={handleCreate}>
          <Flex direction="column" gap="1rem">
            {error && <Alert variation="error">{error}</Alert>}
            <TextField
              label="Classroom title"
              required
              placeholder="IELTS Intensive — Spring Cohort"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <TextField
              label="Level / target band"
              value={levelLabel}
              onChange={(e) => setLevelLabel(e.target.value)}
            />
            <TextAreaField
              label="Description"
              rows={3}
              placeholder="Course goals, meeting schedule, and focus skills..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <SwitchField
              label={t.classrooms.ieltsClassToggle}
              isChecked={isIeltsClass}
              onChange={(e) => setIsIeltsClass(e.target.checked)}
            />
            <div>
              <Text fontSize="0.85rem" fontWeight="600" marginBottom="0.4rem" className="block">
                Theme accent
              </Text>
              <div className="flex gap-2">
                {ACCENTS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setAccentColor(hex)}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      accentColor === hex ? "scale-110 border-vibe-ink" : "border-transparent"
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select color ${hex}`}
                  />
                ))}
              </div>
            </div>
            <Flex justifyContent="flex-end" gap="0.625rem" marginTop="0.5rem">
              <Button onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                Create Classroom
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>

      <ModalDialog
        open={joinOpen}
        onClose={() => {
          setJoinOpen(false);
          setShowScanner(false);
        }}
        title="Join Classroom by Code or QR"
        subtitle="Enter a join code, scan with your camera, or upload a QR screenshot (demo code: IELTS7)."
      >
        <form onSubmit={handleJoin}>
          <Flex direction="column" gap="1rem">
            {error && <Alert variation="error">{error}</Alert>}
            <TextField
              label="Join code"
              required
              placeholder="ENG-4K9M"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            />
            <div className="flex items-center justify-between">
              <Button
                type="button"
                size="small"
                onClick={() => setShowScanner((v) => !v)}
              >
                <QrCode className="mr-1.5 h-3.5 w-3.5" />
                {showScanner ? "Hide QR Scanner" : "Scan QR Code"}
              </Button>
            </div>
            {showScanner && (
              <QrScannerPanel
                onDetected={async (code) => {
                  setJoinCode(code);
                  setShowScanner(false);
                  setError(null);
                  setBusy(true);
                  try {
                    const res = await fetch("/api/classrooms/join", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ joinCode: code }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      setError(data.error ?? "Unable to join classroom");
                      return;
                    }
                    setJoinOpen(false);
                    router.push(`/classrooms/${data.classroom.id}`);
                    router.refresh();
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            )}
            <Flex justifyContent="flex-end" gap="0.625rem">
              <Button
                onClick={() => {
                  setJoinOpen(false);
                  setShowScanner(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" variation="primary" isLoading={busy}>
                Join Classroom
              </Button>
            </Flex>
          </Flex>
        </form>
      </ModalDialog>
    </div>
  );
}
