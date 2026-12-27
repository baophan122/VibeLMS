"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Flex, Table, TableBody, TableCell, TableHead, TableRow, TextField } from "@aws-amplify/ui-react";
import { Trash2, UserPlus } from "lucide-react";
import { BandBadge } from "@/components/ui";
import { formatDateShort, getInitials } from "@/lib/utils";

interface StudentRow {
  studentId: string;
  name: string;
  email: string;
  avatarColor: string;
  joinedAt: string;
  latestBand: number | null;
  submissionCount: number;
}

export function RosterClient({
  classroomId,
  initialStudents,
}: {
  classroomId: string;
  initialStudents: StudentRow[];
}) {
  const router = useRouter();
  const [students, setStudents] = useState(initialStudents);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
        setError(data.error ?? "Unable to enroll student");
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
          <Flex direction={{ base: "column", medium: "row" }} alignItems="flex-end" gap="0.75rem">
            <div className="w-full flex-1">
              <TextField
                label="Enroll student by email"
                type="email"
                required
                placeholder="student@vibelms.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit" variation="primary" isLoading={busy}>
              <UserPlus className="mr-1.5 h-4 w-4" />
              Add Student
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
        <Table highlightOnHover variation="striped">
          <TableHead>
            <TableRow>
              <TableCell as="th">Student</TableCell>
              <TableCell as="th">Email</TableCell>
              <TableCell as="th">Joined</TableCell>
              <TableCell as="th">Submissions</TableCell>
              <TableCell as="th">Latest Band</TableCell>
              <TableCell as="th">Action</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {students.map((s) => (
              <TableRow key={s.studentId}>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: s.avatarColor }}
                    >
                      {getInitials(s.name)}
                    </div>
                    <span className="font-semibold">{s.name}</span>
                  </div>
                </TableCell>
                <TableCell>{s.email}</TableCell>
                <TableCell>{formatDateShort(s.joinedAt)}</TableCell>
                <TableCell className="font-mono">{s.submissionCount}</TableCell>
                <TableCell>
                  <BandBadge band={s.latestBand} />
                </TableCell>
                <TableCell>
                  <Button size="small" variation="link" onClick={() => handleRemove(s.studentId)}>
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
