"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@aws-amplify/ui-react";
import { Copy, Trash2, UserPlus, Users } from "lucide-react";
import { BandBadge, ConfirmDialog, EmptyState, ModalDialog, UserAvatar } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import {
  PRESENCE_POLL_INTERVAL_MS,
  formatLastSeen,
  isUserOnline,
} from "@/lib/auth/presence";
import { formatDateShort } from "@/lib/utils";

interface StudentRow {
  studentId: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarFileId?: string | null;
  lastSeenAt?: string | null;
  joinedAt: string;
  latestBand: number | null;
  submissionCount: number;
  vocabMastered: number;
  vocabReviews7d: number;
  vocabStreak: number;
}

export function RosterClient({
  classroomId,
  initialNowMs = null,
  initialStudents,
}: {
  classroomId: string;
  initialNowMs?: number | null;
  initialStudents: StudentRow[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [students, setStudents] = useState(initialStudents);
  const [nowMs, setNowMs] = useState<number | null>(initialNowMs);
  const lastPollAtRef = useRef(0);
  const [presenceMap, setPresenceMap] = useState<Record<string, { lastSeenAt: string | null; isOnline: boolean }>>(() =>
    Object.fromEntries(
      initialStudents.map((s) => [
        s.studentId,
        {
          lastSeenAt: s.lastSeenAt ?? null,
          isOnline: initialNowMs != null ? isUserOnline(s.lastSeenAt, initialNowMs) : false,
        },
      ]),
    ),
  );

  useEffect(() => {
    const clientNow = Date.now();
    setNowMs(clientNow);
    setStudents(initialStudents);
    setPresenceMap(
      Object.fromEntries(
        initialStudents.map((s) => [
          s.studentId,
          { lastSeenAt: s.lastSeenAt ?? null, isOnline: isUserOnline(s.lastSeenAt, clientNow) },
        ]),
      ),
    );
  }, [initialStudents]);

  useEffect(() => {
    let active = true;
    lastPollAtRef.current = Date.now();
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      lastPollAtRef.current = Date.now();
      try {
        const res = await fetch(`/api/presence/students?classroomId=${encodeURIComponent(classroomId)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        if (!active || !Array.isArray(data?.students)) return;
        setNowMs(Date.now());
        setPresenceMap(
          Object.fromEntries(
            data.students.map((s: { id: string; lastSeenAt: string | null; isOnline: boolean }) => [
              s.id,
              { lastSeenAt: s.lastSeenAt, isOnline: s.isOnline },
            ]),
          ),
        );
      } catch {
        // ignore transient errors
      }
    };
    const timer = window.setInterval(poll, PRESENCE_POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastPollAtRef.current < 15_000) return;
      void poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [classroomId]);

  const onlineCount = students.filter((s) => presenceMap[s.studentId]?.isOnline).length;
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<StudentRow | null>(null);
  const [removing, setRemoving] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkRowErrors, setBulkRowErrors] = useState<string[]>([]);
  const [bulkEnrolledCount, setBulkEnrolledCount] = useState<number | null>(null);
  const [createdCreds, setCreatedCreds] = useState<
    Array<{ name: string; email: string; tempPassword: string }>
  >([]);

  function resolveBulkEnrollError(code?: string): string {
    switch (code) {
      case "BULK_ENROLL_EMPTY":
      case "NO_VALID_EMAILS":
        return t.classrooms.bulkEnrollNoValidEmails;
      case "BULK_ENROLL_LIMIT_EXCEEDED":
        return t.classrooms.bulkEnrollLimitExceeded;
      case "CLASSROOM_ARCHIVED":
        return t.classrooms.joinErrorClassroomArchived;
      case "CLASSROOM_NOT_FOUND":
        return t.classrooms.joinErrorCodeNotFound;
      case "FORBIDDEN":
      default:
        return t.classrooms.bulkEnrollError;
    }
  }

  async function handleBulkEnroll(e: FormEvent) {
    e.preventDefault();
    if (bulkBusy || !bulkText.trim()) return;
    setBulkBusy(true);
    setBulkError(null);
    setBulkRowErrors([]);
    setBulkEnrolledCount(null);
    setCreatedCreds([]);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}/bulk-enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: bulkText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBulkError(resolveBulkEnrollError(data?.code));
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          setBulkRowErrors(data.errors.map(String));
        }
        return;
      }
      const creds = Array.isArray(data.createdAccounts) ? data.createdAccounts : [];
      const rowErrors = Array.isArray(data.errors) ? data.errors.map(String) : [];
      setCreatedCreds(creds);
      setBulkRowErrors(rowErrors);
      setBulkEnrolledCount(typeof data.enrolledCount === "number" ? data.enrolledCount : null);
      setBulkText("");
      router.refresh();
      if (creds.length === 0 && rowErrors.length === 0) {
        setBulkOpen(false);
      }
    } catch {
      setBulkError(t.classrooms.bulkEnrollError);
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t.classrooms.unableEnrollError);
        return;
      }
      setEmail("");
      router.refresh();
    } catch {
      setError(t.classrooms.unableEnrollError);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (removing || !removeTarget) return;
    setRemoving(true);
    setError(null);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}/members?studentId=${removeTarget.studentId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setStudents((prev) => prev.filter((s) => s.studentId !== removeTarget.studentId));
        setRemoveTarget(null);
        router.refresh();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? t.classrooms.removeStudentError);
        setRemoveTarget(null);
      }
    } catch {
      setError(t.classrooms.removeStudentError);
      setRemoveTarget(null);
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card variation="outlined" padding="1.25rem">
        <form onSubmit={handleAdd}>
          <Flex direction={{ base: "column", medium: "row" }} alignItems={{ base: "stretch", medium: "flex-end" }} gap="0.75rem">
            <div className="min-w-0 w-full flex-1">
              <TextField
                label={t.classrooms.enrollByEmail}
                type="email"
                inputMode="email"
                enterKeyHint="done"
                required
                placeholder="student@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit" variation="primary" isLoading={busy}>
              <UserPlus className="mr-1.5 h-4 w-4" />
              {t.classrooms.addStudent}
            </Button>
            <Button
              type="button"
              onClick={() => {
                setBulkError(null);
                setBulkRowErrors([]);
                setBulkEnrolledCount(null);
                setCreatedCreds([]);
                setBulkOpen(true);
              }}
            >
              <Users className="mr-1.5 h-4 w-4" />
              {t.classrooms.bulkEnroll}
            </Button>
          </Flex>
          {error && (
            <Alert variation="error" marginTop="0.75rem">
              {error}
            </Alert>
          )}
        </form>
      </Card>

      {students.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={t.classrooms.noEnrolledStudentsTitle}
          description={t.classrooms.rosterSubtitle}
        />
      ) : (
      <Card variation="outlined" padding="0" className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-vibe-border px-4 py-2.5 text-xs">
          <span className="font-semibold text-vibe-sub">
            {students.length}{" "}
            {pickCountUnit(students.length, t.common.studentSingular, t.common.students, locale)}
          </span>
          <Badge size="small" variation={onlineCount > 0 ? "success" : undefined}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${onlineCount > 0 ? "bg-emerald-500" : "bg-slate-400"}`}
              />
              {onlineCount} {t.common.onlineNow}
            </span>
          </Badge>
        </div>

        {/* Mobile student roster cards */}
        <div className="divide-y divide-vibe-border md:hidden">
          {students.map((s) => {
            const p = presenceMap[s.studentId] ?? {
              lastSeenAt: s.lastSeenAt ?? null,
              isOnline: nowMs != null ? isUserOnline(s.lastSeenAt, nowMs) : false,
            };
            const lastSeenText = nowMs != null ? formatLastSeen(p.lastSeenAt, locale, nowMs) : "";
            return (
              <div key={s.studentId} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/profile/${s.studentId}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="relative shrink-0">
                      <UserAvatar
                        name={s.name}
                        avatarFileId={s.avatarFileId}
                        avatarColor={s.avatarColor}
                        size="lg"
                      />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-vibe-surface ${
                          p.isOnline ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-vibe-ink">{s.name}</div>
                      <div className="truncate text-xs text-vibe-dim">{s.email}</div>
                    </div>
                  </Link>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {p.isOnline ? (
                      <Badge size="small" variation="success">{t.common.online}</Badge>
                    ) : (
                      <span className="text-[11px] text-vibe-dim">{lastSeenText}</span>
                    )}
                    <button
                      type="button"
                      aria-label={t.classrooms.removeStudentBtn}
                      title={t.classrooms.removeStudentBtn}
                      onClick={() => setRemoveTarget(s)}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas p-2 text-center text-[11px]">
                  <div>
                    <div className="font-mono font-bold text-vibe-ink">{s.submissionCount}</div>
                    <div className="truncate text-[10px] text-vibe-dim">{t.classrooms.colSubmissions}</div>
                  </div>
                  <div>
                    <div className="font-mono font-bold text-vibe-ink">
                      {s.latestBand != null ? s.latestBand.toFixed(1) : "—"}
                    </div>
                    <div className="truncate text-[10px] text-vibe-dim">{t.classrooms.colLatestBand}</div>
                  </div>
                  <div>
                    <div className="font-mono font-bold text-vibe-ink">{s.vocabMastered}</div>
                    <div className="truncate text-[10px] text-vibe-dim">{t.vocab.colMastered}</div>
                  </div>
                  <div>
                    <div className="font-tabular font-bold text-vibe-ink">
                      {s.vocabStreak}
                      {t.vocab.daysShort}
                    </div>
                    <div className="truncate text-[10px] text-vibe-dim">{t.vocab.colStreak}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto md:block">
        <Table highlightOnHover variation="striped" className="min-w-[820px]">
          <TableHead>
            <TableRow>
              <TableCell as="th" className="whitespace-nowrap">{t.vocab.colStudent}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.common.statusCol}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.classrooms.colEmail}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.classrooms.colJoined}</TableCell>
              <TableCell as="th" className="whitespace-nowrap text-center">{t.classrooms.colSubmissions}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.classrooms.colLatestBand}</TableCell>
              <TableCell as="th" className="whitespace-nowrap">{t.vocab.colMastered}</TableCell>
              <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colLast7d}</TableCell>
              <TableCell as="th" className="whitespace-nowrap text-center">{t.vocab.colStreak}</TableCell>
              <TableCell as="th" className="whitespace-nowrap text-right">{t.classrooms.colAction}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {students.map((s) => {
              const p = presenceMap[s.studentId] ?? {
                lastSeenAt: s.lastSeenAt ?? null,
                isOnline: nowMs != null ? isUserOnline(s.lastSeenAt, nowMs) : false,
              };
              const lastSeenText =
                nowMs != null ? formatLastSeen(p.lastSeenAt, locale, nowMs) : "";
              return (
              <TableRow key={s.studentId}>
                <TableCell>
                  <Link
                    href={`/profile/${s.studentId}`}
                    className="flex items-center gap-2.5 hover:underline"
                  >
                    <span className="relative shrink-0">
                      <UserAvatar
                        name={s.name}
                        avatarFileId={s.avatarFileId}
                        avatarColor={s.avatarColor}
                        size="md"
                      />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-vibe-surface ${
                          p.isOnline ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                        title={p.isOnline ? t.common.online : lastSeenText}
                      />
                    </span>
                    <span className="font-semibold">{s.name}</span>
                  </Link>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {p.isOnline ? (
                    <Badge size="small" variation="success">
                      {t.common.online}
                    </Badge>
                  ) : (
                    <span className="text-xs text-vibe-dim">{lastSeenText}</span>
                  )}
                </TableCell>
                <TableCell>{s.email}</TableCell>
                <TableCell>{formatDateShort(s.joinedAt, locale)}</TableCell>
                <TableCell className="whitespace-nowrap text-center font-mono font-tabular">{s.submissionCount}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <BandBadge band={s.latestBand} />
                </TableCell>
                <TableCell className="whitespace-nowrap font-tabular text-xs">
                  {s.vocabMastered}{" "}
                  {pickCountUnit(s.vocabMastered, t.vocab.cardSingular, t.vocab.cardsUnit, locale)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-center font-mono font-tabular text-xs">
                  {s.vocabReviews7d}
                </TableCell>
                <TableCell className="whitespace-nowrap text-center font-tabular text-xs">
                  {s.vocabStreak}
                  {t.vocab.daysShort}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <div className="flex flex-nowrap items-center justify-end">
                    <button
                      type="button"
                      aria-label={t.classrooms.removeStudentBtn}
                      title={t.classrooms.removeStudentBtn}
                      onClick={() => setRemoveTarget(s)}
                      className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </div>
      </Card>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={confirmRemove}
        title={t.classrooms.removeStudentConfirmTitle}
        subtitle={removeTarget ? `${removeTarget.name} (${removeTarget.email})` : ""}
        body={t.classrooms.removeStudentConfirmBody.replace("{name}", removeTarget?.name ?? "")}
        confirmLabel={t.classrooms.removeStudentBtn}
        busy={removing}
      />

      <ModalDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={t.classrooms.bulkEnrollTitle}
        subtitle={t.classrooms.bulkEnrollSub}
      >
        <div className="space-y-4">
          {createdCreds.length > 0 || (bulkEnrolledCount !== null && bulkRowErrors.length > 0) ? (
            <div className="space-y-3">
              {createdCreds.length > 0 && (
                <>
                  <Alert variation="success">{t.classrooms.createdAccountsNote}</Alert>
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-vibe-border bg-vibe-canvas p-3 font-mono text-xs space-y-1">
                    {createdCreds.map((c) => (
                      <div key={c.email} className="break-all">
                        {c.name} · {c.email} · <strong>{c.tempPassword}</strong>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {bulkRowErrors.length > 0 && (
                <Alert variation="warning">
                  <div className="space-y-1 text-xs">
                    <div className="font-bold">
                      {t.classrooms.bulkEnrollPartialNote.replace(
                        "{count}",
                        String(bulkEnrolledCount ?? 0),
                      )}
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {bulkRowErrors.map((msg, idx) => (
                        <li key={idx}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                </Alert>
              )}
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
                {createdCreds.length > 0 && (
                  <Button
                    type="button"
                    onClick={async () => {
                      const txt = createdCreds
                        .map((c) => `${c.name}, ${c.email}, ${c.tempPassword}`)
                        .join("\n");
                      try {
                        await navigator.clipboard?.writeText(txt);
                      } catch {
                        // Clipboard unavailable in insecure context
                      }
                    }}
                  >
                    <Copy className="mr-1.5 h-4 w-4" /> {t.classrooms.copyCredentials}
                  </Button>
                )}
                <Button type="button" variation="primary" onClick={() => setBulkOpen(false)}>
                  {t.common.close}
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleBulkEnroll} className="space-y-3">
              {bulkError && <Alert variation="error">{bulkError}</Alert>}
              {bulkRowErrors.length > 0 && (
                <Alert variation="warning">
                  <ul className="list-disc pl-4 text-xs space-y-0.5">
                    {bulkRowErrors.map((msg, idx) => (
                      <li key={idx}>{msg}</li>
                    ))}
                  </ul>
                </Alert>
              )}
              <textarea
                rows={6}
                required
                aria-label={t.classrooms.bulkEnrollPlaceholder}
                placeholder={t.classrooms.bulkEnrollPlaceholder}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="vibe-textarea font-mono text-xs"
              />
              <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-vibe-border pt-4">
                <Button type="button" onClick={() => setBulkOpen(false)}>{t.common.cancel}</Button>
                <Button type="submit" variation="primary" isLoading={bulkBusy}>
                  {t.classrooms.enrollNow}
                </Button>
              </div>
            </form>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
