"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { CheckCircle2, Users, ArrowRight, GraduationCap } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";

export function QrJoinLandingClient({
  joinCode,
  classroom,
  alreadyMember,
}: {
  joinCode: string;
  classroom: {
    id: string;
    title: string;
    description: string;
    levelLabel: string;
    accentColor: string;
    teacherName: string;
    memberCount: number;
    joinEnabled: boolean;
  } | null;
  alreadyMember: boolean;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingMsg, setPendingMsg] = useState<string | null>(null);

  function resolveJoinError(code?: string): string {
    switch (code) {
      case "INVALID_CODE":
        return t.classrooms.joinErrorInvalidCode;
      case "CODE_NOT_FOUND":
        return t.classrooms.joinErrorCodeNotFound;
      case "ALREADY_IN_CLASSROOM":
        return t.classrooms.joinErrorAlreadyInClassroom;
      case "ALREADY_ASSIGNED_OTHER_TEACHER":
        return t.classrooms.joinErrorAlreadyAssignedOtherTeacher;
      case "CLASSROOM_ARCHIVED":
        return t.classrooms.joinErrorClassroomArchived;
      case "CLASSROOM_LOCKED":
        return t.classrooms.joinErrorClassroomLocked;
      case "REQUEST_ALREADY_PENDING":
        return t.classrooms.joinErrorRequestAlreadyPending;
      case "JOIN_FAILED":
      default:
        return t.classrooms.unableJoinError;
    }
  }

  async function confirmJoin() {
    setBusy(true);
    setError(null);
    setPendingMsg(null);
    try {
      const res = await fetch("/api/classrooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolveJoinError(data.code));
        return;
      }
      if (res.status === 202 || data.pendingApproval) {
        setPendingMsg(
          data.kind === "CLASS_SWITCH"
            ? t.classrooms.switchPendingNotice
            : t.classrooms.ieltsJoinPendingNotice,
        );
        return;
      }
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } catch {
      setError(t.classrooms.unableJoinError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[75vh] items-center justify-center px-3 sm:px-4">
      <Card variation="outlined" padding="0" className="w-full max-w-md overflow-hidden shadow-lg">
        <div
          className="h-3 w-full"
          style={{ backgroundColor: classroom?.accentColor ?? "var(--vibe-primary, #1D4E89)" }}
        />
        <div className="space-y-4 p-5 text-center sm:p-6">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-white"
            style={{ backgroundColor: classroom?.accentColor ?? "var(--vibe-primary, #1D4E89)" }}
          >
            <GraduationCap className="h-6 w-6" />
          </div>

          {!classroom ? (
            <>
              <Heading level={4} className="font-bold">
                {t.classrooms.joinNotFoundTitle}
              </Heading>
              <Text variation="secondary" fontSize="0.875rem">
                {t.classrooms.joinNotFoundBody}{" "}
                <strong className="font-mono">{joinCode || "—"}</strong>.
              </Text>
              <Link
                href="/classrooms"
                className="vibe-btn-primary"
              >
                {t.classrooms.goToClassrooms}
              </Link>
            </>
          ) : (
            <>
              <Badge size="small" variation="info">
                {classroom.levelLabel}
              </Badge>
              <Heading level={3} className="break-words font-extrabold">
                {classroom.title}
              </Heading>
              {classroom.description && (
                <Text variation="secondary" fontSize="0.85rem">
                  {classroom.description}
                </Text>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-vibe-sub">
                <span>{t.classrooms.instructorLabel}: {classroom.teacherName}</span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {classroom.memberCount} {t.common.students}
                </span>
              </div>

              {error && <Alert variation="error">{error}</Alert>}

              {pendingMsg ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="info">{pendingMsg}</Alert>
                  <Link
                    href="/classrooms"
                    className="vibe-btn-primary vibe-btn-lg w-full"
                  >
                    {t.classrooms.goToClassrooms} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : alreadyMember ? (
                <div className="space-y-3 pt-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {t.classrooms.alreadyEnrolled}
                  </div>
                  <Link
                    href={`/classrooms/${classroom.id}`}
                    className="vibe-btn-primary vibe-btn-lg w-full"
                  >
                    {t.classrooms.openClassroom} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : !classroom.joinEnabled ? (
                <Alert variation="warning">
                  {t.classrooms.joinDisabledAlert}
                </Alert>
              ) : (
                <Button variation="primary" isFullWidth isLoading={busy} onClick={confirmJoin}>
                  {t.classrooms.joinClassroomBtn} ({joinCode})
                </Button>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
