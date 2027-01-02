"use client";

import { useState, type FormEvent } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { CheckCircle2, Users, ArrowRight, GraduationCap, QrCode } from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";

const QrScannerPanel = dynamic(
  () => import("./QrScannerModal").then((m) => m.QrScannerPanel),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-20 w-full rounded-xl" aria-hidden="true" />,
  },
);

export function QrJoinLandingClient({
  joinCode,
  classroom,
  teacher = null,
  alreadyMember,
  viewerRole = "STUDENT",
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
  teacher?: {
    id: string;
    name: string;
  } | null;
  alreadyMember: boolean;
  viewerRole?: "ADMIN" | "TEACHER" | "STUDENT";
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [busy, setBusy] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingMsg, setPendingMsg] = useState<string | null>(null);
  const [connectedMsg, setConnectedMsg] = useState<string | null>(null);

  function resolveJoinError(
    code?: string,
    status?: number,
    serverError?: unknown,
  ): string {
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
      case "RATE_LIMITED":
        return t.classrooms.joinErrorRateLimited;
      case "STUDENT_ONLY":
        return t.classrooms.joinStudentOnlyNotice;
      case "JOIN_FAILED":
      default:
        if (status === 429) return t.classrooms.joinErrorRateLimited;
        if (
          status === 403 &&
          typeof serverError === "string" &&
          /only student/i.test(serverError)
        ) {
          return t.classrooms.joinStudentOnlyNotice;
        }
        if (typeof serverError === "string" && serverError.trim().length > 0) {
          return serverError;
        }
        return t.classrooms.unableJoinError;
    }
  }

  async function submitJoinCode(rawCode: string) {
    const normalized = rawCode.trim().toUpperCase();
    if (busy || !normalized) return;
    setBusy(true);
    setError(null);
    setPendingMsg(null);
    setConnectedMsg(null);
    try {
      const res = await fetch("/api/classrooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode: normalized }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(resolveJoinError(data?.code, res.status, data?.error));
        return;
      }
      if (data?.kind === "TEACHER_1ON1") {
        const teacherName =
          typeof data?.teacher?.name === "string"
            ? data.teacher.name
            : (teacher?.name ?? "");
        setConnectedMsg(
          (data.alreadyAssigned
            ? t.classrooms.teacherCodeAlreadyConnectedNotice
            : t.classrooms.teacherCodeConnectedNotice
          ).replace("{name}", teacherName),
        );
        router.refresh();
        return;
      }
      if (res.status === 202 || data?.pendingApproval) {
        setPendingMsg(
          data?.kind === "CLASS_SWITCH"
            ? t.classrooms.switchPendingNotice
            : t.classrooms.ieltsJoinPendingNotice,
        );
        return;
      }
      const targetClassroomId =
        typeof data?.classroom?.id === "string" ? data.classroom.id : classroom?.id;
      if (!targetClassroomId) {
        setError(t.classrooms.unableJoinError);
        return;
      }
      router.push(`/classrooms/${targetClassroomId}`);
      router.refresh();
    } catch {
      setError(t.classrooms.unableJoinError);
    } finally {
      setBusy(false);
    }
  }

  async function confirmJoin() {
    await submitJoinCode(joinCode);
  }

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    await submitJoinCode(manualCode);
  }

  const hasCodeParam = joinCode.trim().length > 0;
  const isNonStudentTeacher = viewerRole === "TEACHER" && !alreadyMember;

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

          {!hasCodeParam ? (
            <>
              <Heading level={1} className="text-xl font-extrabold text-vibe-ink">
                {t.classrooms.joinWithCode}
              </Heading>
              <Text variation="secondary" fontSize="0.85rem">
                {t.classrooms.joinModalSub}
              </Text>

              {viewerRole === "TEACHER" && (
                <Alert variation="info">{t.classrooms.joinStudentOnlyNotice}</Alert>
              )}
              {error && <Alert variation="error">{error}</Alert>}

              {connectedMsg ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="success">{connectedMsg}</Alert>
                  <Link href="/classrooms" className="vibe-btn-primary vibe-btn-lg w-full">
                    {t.classrooms.goToClassrooms} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : pendingMsg ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="info">{pendingMsg}</Alert>
                  <Link href="/classrooms" className="vibe-btn-primary vibe-btn-lg w-full">
                    {t.classrooms.goToClassrooms} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleManualSubmit} className="space-y-3 text-left">
                  <input
                    type="text"
                    className="vibe-input font-mono uppercase"
                    aria-label={t.classrooms.joinCodeInputLabel}
                    placeholder={t.classrooms.joinCodePlaceholder}
                    enterKeyHint="go"
                    autoComplete="off"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                    required
                  />
                  <button
                    type="submit"
                    disabled={busy || !manualCode.trim()}
                    className="vibe-btn-primary w-full"
                  >
                    {t.classrooms.joinCodeSubmitBtn}
                  </button>
                  <button
                    type="button"
                    aria-expanded={showScanner}
                    onClick={() => setShowScanner((v) => !v)}
                    className="vibe-btn-secondary w-full"
                  >
                    <QrCode className="h-4 w-4" />
                    {showScanner ? t.classrooms.joinHideScannerBtn : t.classrooms.joinScanQrBtn}
                  </button>
                  {showScanner && (
                    <QrScannerPanel
                      onDetected={async (code) => {
                        setManualCode(code);
                        setShowScanner(false);
                        await submitJoinCode(code);
                      }}
                    />
                  )}
                </form>
              )}
            </>
          ) : !classroom && !teacher ? (
            <>
              <Heading level={1} className="text-xl font-extrabold text-vibe-ink">
                {t.classrooms.joinNotFoundTitle}
              </Heading>
              <Text variation="secondary" fontSize="0.875rem">
                {t.classrooms.joinNotFoundBody}{" "}
                <strong className="font-mono">{joinCode || "—"}</strong>.
              </Text>
              <Link href="/classrooms" className="vibe-btn-primary">
                {t.classrooms.goToClassrooms}
              </Link>
            </>
          ) : !classroom && teacher ? (
            <>
              <Badge size="small" variation="info">
                {t.classrooms.joinModeTeacher}
              </Badge>
              <Heading level={1} className="break-words text-2xl font-extrabold text-vibe-ink">
                {teacher.name}
              </Heading>
              <Text variation="secondary" fontSize="0.85rem">
                {t.classrooms.teacherQrJoinConfirmSub}
              </Text>

              {error && <Alert variation="error">{error}</Alert>}

              {connectedMsg ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="success">{connectedMsg}</Alert>
                  <Link href="/classrooms" className="vibe-btn-primary vibe-btn-lg w-full">
                    {t.classrooms.goToClassrooms} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : alreadyMember ? (
                <div className="space-y-3 pt-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />{" "}
                    {viewerRole === "STUDENT"
                      ? t.classrooms.teacherCodeAlreadyConnectedNotice.replace("{name}", teacher.name)
                      : t.classrooms.alreadyEnrolled}
                  </div>
                  <Link href="/classrooms" className="vibe-btn-primary vibe-btn-lg w-full">
                    {t.classrooms.goToClassrooms} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : isNonStudentTeacher ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="info">{t.classrooms.joinStudentOnlyNotice}</Alert>
                  <Link href="/classrooms" className="vibe-btn-secondary w-full">
                    {t.classrooms.goToClassrooms}
                  </Link>
                </div>
              ) : (
                <Button variation="primary" isFullWidth isLoading={busy} onClick={confirmJoin}>
                  {t.classrooms.connectTeacherBtn} ({joinCode})
                </Button>
              )}
            </>
          ) : classroom ? (
            <>
              <Badge size="small" variation="info">
                {classroom.levelLabel}
              </Badge>
              <Heading level={1} className="break-words text-2xl font-extrabold text-vibe-ink">
                {classroom.title}
              </Heading>
              {classroom.description && (
                <Text variation="secondary" fontSize="0.85rem">
                  {classroom.description}
                </Text>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-semibold text-vibe-sub">
                <span>
                  {t.classrooms.instructorLabel}: {classroom.teacherName}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {classroom.memberCount}{" "}
                  {pickCountUnit(classroom.memberCount, t.common.studentSingular, t.common.students, locale)}
                </span>
              </div>

              {error && <Alert variation="error">{error}</Alert>}

              {pendingMsg ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="info">{pendingMsg}</Alert>
                  <Link href="/classrooms" className="vibe-btn-primary vibe-btn-lg w-full">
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
              ) : isNonStudentTeacher ? (
                <div className="space-y-3 pt-2">
                  <Alert variation="info">{t.classrooms.joinStudentOnlyNotice}</Alert>
                  <Link href="/classrooms" className="vibe-btn-secondary w-full">
                    {t.classrooms.goToClassrooms}
                  </Link>
                </div>
              ) : !classroom.joinEnabled ? (
                <Alert variation="warning">{t.classrooms.joinDisabledAlert}</Alert>
              ) : (
                <Button variation="primary" isFullWidth isLoading={busy} onClick={confirmJoin}>
                  {t.classrooms.joinClassroomBtn} ({joinCode})
                </Button>
              )}
            </>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
