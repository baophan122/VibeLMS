"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Badge, Button, Card, Flex, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@aws-amplify/ui-react";
import { Copy, Trash2, UserPlus, Users } from "lucide-react";
import { BandBadge, EmptyState, ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  PRESENCE_POLL_INTERVAL_MS,
  formatLastSeen,
  isUserOnline,
} from "@/lib/auth/presence";
import { formatDateShort, getInitials } from "@/lib/utils";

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
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/presence/students?classroomId=${encodeURIComponent(classroomId)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.students)) return;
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
      if (document.visibilityState === "visible") poll();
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

  async function handleBulkEnroll(e: FormEvent) {
    e.preventDefault();
    if (!bulkText.trim()) return;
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
        setBulkError(data.error ?? t.classrooms.bulkEnrollError);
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
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/classrooms/${classroomId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? t.classrooms.unableEnrollError);
        return;
      }
      setEmail("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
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
            <div className="w-full flex-1">
              <TextField
                label={t.classrooms.enrollByEmail}
                type="email"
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
      <Card variation="outlined" padding="0">
        <div className="flex items-center justify-between border-b border-vibe-border px-4 py-2.5 text-xs">
          <span className="font-semibold text-vibe-sub">
            {students.length} {t.common.students}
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
                      {s.avatarFileId ? (
                        <img
                          src={`/api/files/${s.avatarFileId}`}
                          alt={s.name}
                          className="h-9 w-9 rounded-full border border-vibe-border object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: s.avatarColor }}
                        >
                          {getInitials(s.name)}
                        </div>
                      )}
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
                      aria-label={t.common.delete}
                      onClick={() => setRemoveTarget(s)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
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
                    <div className="font-mono font-bold text-vibe-ink">
                      {s.vocabStreak}{t.vocab.daysShort}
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
              <TableCell as="th">{t.vocab.colStudent}</TableCell>
              <TableCell as="th">{t.common.statusCol}</TableCell>
              <TableCell as="th">{t.classrooms.colEmail}</TableCell>
              <TableCell as="th">{t.classrooms.colJoined}</TableCell>
              <TableCell as="th">{t.classrooms.colSubmissions}</TableCell>
              <TableCell as="th">{t.classrooms.colLatestBand}</TableCell>
              <TableCell as="th">{t.vocab.colMastered}</TableCell>
              <TableCell as="th">{t.vocab.colLast7d}</TableCell>
              <TableCell as="th">{t.vocab.colStreak}</TableCell>
              <TableCell as="th">{t.classrooms.colAction}</TableCell>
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
                      {s.avatarFileId ? (
                        <img
                          src={`/api/files/${s.avatarFileId}`}
                          alt={s.name}
                          className="h-8 w-8 rounded-full border border-vibe-border object-cover"
                        />
                      ) : (
                        <div
                          className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ backgroundColor: s.avatarColor }}
                        >
                          {getInitials(s.name)}
                        </div>
                      )}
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
                <TableCell className="font-mono">{s.submissionCount}</TableCell>
                <TableCell>
                  <BandBadge band={s.latestBand} />
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs">
                  {s.vocabMastered} {t.vocab.cardsUnit}
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs">
                  {s.vocabReviews7d}
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs">
                  {s.vocabStreak}
                  {t.vocab.daysShort}
                </TableCell>
                <TableCell>
                  <Button
                    size="small"
                    variation="link"
                    aria-label={t.common.delete}
                    onClick={() => setRemoveTarget(s)}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </div>
      </Card>
      )}

      <ModalDialog
        open={Boolean(removeTarget)}
        onClose={() => !removing && setRemoveTarget(null)}
        title={t.classrooms.removeStudentConfirmTitle}
        subtitle={removeTarget ? `${removeTarget.name} (${removeTarget.email})` : ""}
      >
        <p className="text-sm text-vibe-sub">
          {t.classrooms.removeStudentConfirmBody.replace("{name}", removeTarget?.name ?? "")}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button isDisabled={removing} onClick={() => setRemoveTarget(null)}>
            {t.common.cancel}
          </Button>
          <Button variation="destructive" isLoading={removing} onClick={confirmRemove}>
            <Trash2 className="mr-1.5 h-4 w-4" />
            {t.classrooms.removeStudentBtn}
          </Button>
        </div>
      </ModalDialog>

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
              <Flex justifyContent="flex-end" wrap="wrap" gap="0.5rem">
                {createdCreds.length > 0 && (
                  <Button
                    size="small"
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
                    <Copy className="mr-1 h-3.5 w-3.5" /> {t.classrooms.copyCredentials}
                  </Button>
                )}
                <Button size="small" variation="primary" onClick={() => setBulkOpen(false)}>
                  {t.common.close}
                </Button>
              </Flex>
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
                placeholder={t.classrooms.bulkEnrollPlaceholder}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="w-full rounded-lg border border-vibe-border bg-vibe-canvas p-3 font-mono text-xs text-vibe-ink placeholder:text-vibe-dim focus:border-[var(--vibe-primary,#1D4E89)] focus:outline-none"
              />
              <Flex justifyContent="flex-end" wrap="wrap" gap="0.5rem">
                <Button onClick={() => setBulkOpen(false)}>{t.common.cancel}</Button>
                <Button type="submit" variation="primary" isLoading={bulkBusy}>
                  {t.classrooms.enrollNow}
                </Button>
              </Flex>
            </form>
          )}
        </div>
      </ModalDialog>
    </div>
  );
}
