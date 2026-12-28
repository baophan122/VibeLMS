"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Flex, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@aws-amplify/ui-react";
import { Copy, Trash2, UserPlus, Users } from "lucide-react";
import { BandBadge, ModalDialog } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";
import { formatDateShort, getInitials } from "@/lib/utils";

interface StudentRow {
  studentId: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarFileId?: string | null;
  joinedAt: string;
  latestBand: number | null;
  submissionCount: number;
  vocabMastered: number;
  vocabReviews7d: number;
  vocabStreak: number;
}

export function RosterClient({
  classroomId,
  initialStudents,
}: {
  classroomId: string;
  initialStudents: StudentRow[];
}) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [students, setStudents] = useState(initialStudents);

  useEffect(() => {
    setStudents(initialStudents);
  }, [initialStudents]);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [createdCreds, setCreatedCreds] = useState<
    Array<{ name: string; email: string; tempPassword: string }>
  >([]);

  async function handleBulkEnroll(e: FormEvent) {
    e.preventDefault();
    if (!bulkText.trim()) return;
    setBulkBusy(true);
    setBulkError(null);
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
        return;
      }
      setCreatedCreds(Array.isArray(data.createdAccounts) ? data.createdAccounts : []);
      setBulkText("");
      router.refresh();
      if (!data.createdAccounts?.length) {
        setBulkOpen(false);
      }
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

  async function handleRemove(studentId: string) {
    const res = await fetch(`/api/classrooms/${classroomId}/members?studentId=${studentId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setStudents((prev) => prev.filter((s) => s.studentId !== studentId));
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

      <Card variation="outlined" padding="0" className="overflow-x-auto">
        <Table highlightOnHover variation="striped" className="min-w-[720px]">
          <TableHead>
            <TableRow>
              <TableCell as="th">{t.vocab.colStudent}</TableCell>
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
            {students.map((s) => (
              <TableRow key={s.studentId}>
                <TableCell>
                  <Link
                    href={`/profile/${s.studentId}`}
                    className="flex items-center gap-2.5 hover:underline"
                  >
                    {s.avatarFileId ? (
                      <img
                        src={`/api/files/${s.avatarFileId}`}
                        alt={s.name}
                        className="h-8 w-8 shrink-0 rounded-full border border-vibe-border object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ backgroundColor: s.avatarColor }}
                      >
                        {getInitials(s.name)}
                      </div>
                    )}
                    <span className="font-semibold">{s.name}</span>
                  </Link>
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
                    onClick={() => handleRemove(s.studentId)}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <ModalDialog
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title={t.classrooms.bulkEnrollTitle}
        subtitle={t.classrooms.bulkEnrollSub}
      >
        <div className="space-y-4">
          {createdCreds.length > 0 ? (
            <div className="space-y-3">
              <Alert variation="success">{t.classrooms.createdAccountsNote}</Alert>
              <div className="max-h-56 overflow-y-auto rounded-lg border border-vibe-border bg-vibe-canvas p-3 font-mono text-xs space-y-1">
                {createdCreds.map((c) => (
                  <div key={c.email} className="break-all">
                    {c.name} · {c.email} · <strong>{c.tempPassword}</strong>
                  </div>
                ))}
              </div>
              <Flex justifyContent="flex-end" gap="0.5rem">
                <Button
                  size="small"
                  onClick={() => {
                    const txt = createdCreds
                      .map((c) => `${c.name}, ${c.email}, ${c.tempPassword}`)
                      .join("\n");
                    navigator.clipboard?.writeText(txt);
                  }}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" /> {t.classrooms.copyCredentials}
                </Button>
                <Button size="small" variation="primary" onClick={() => setBulkOpen(false)}>
                  {t.common.close}
                </Button>
              </Flex>
            </div>
          ) : (
            <form onSubmit={handleBulkEnroll} className="space-y-3">
              {bulkError && <Alert variation="error">{bulkError}</Alert>}
              <textarea
                rows={6}
                required
                placeholder={t.classrooms.bulkEnrollPlaceholder}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="w-full rounded-lg border border-vibe-border bg-vibe-canvas p-3 font-mono text-xs"
              />
              <Flex justifyContent="flex-end" gap="0.5rem">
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
