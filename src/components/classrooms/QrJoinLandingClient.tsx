"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Alert, Badge, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { CheckCircle2, Users, ArrowRight, GraduationCap } from "lucide-react";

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmJoin() {
    setBusy(true);
    setError(null);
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
      router.push(`/classrooms/${data.classroom.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-[75vh] items-center justify-center px-4">
      <Card variation="outlined" padding="0" className="w-full max-w-md overflow-hidden shadow-lg">
        <div
          className="h-3 w-full"
          style={{ backgroundColor: classroom?.accentColor ?? "#1D4E89" }}
        />
        <div className="space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1D4E89] text-white">
            <GraduationCap className="h-6 w-6" />
          </div>

          {!classroom ? (
            <>
              <Heading level={4} className="font-bold">
                Classroom Not Found
              </Heading>
              <Text variation="secondary" fontSize="0.875rem">
                No active classroom matched code{" "}
                <strong className="font-mono">{joinCode || "(empty)"}</strong>.
              </Text>
              <Link
                href="/classrooms"
                className="inline-flex items-center justify-center rounded-lg bg-[#1D4E89] px-4 py-2 text-sm font-semibold text-white"
              >
                Go to Classrooms
              </Link>
            </>
          ) : (
            <>
              <Badge size="small" variation="info">
                {classroom.levelLabel}
              </Badge>
              <Heading level={3} className="font-extrabold">
                {classroom.title}
              </Heading>
              {classroom.description && (
                <Text variation="secondary" fontSize="0.85rem">
                  {classroom.description}
                </Text>
              )}
              <div className="flex items-center justify-center gap-4 text-xs font-semibold text-vibe-sub">
                <span>Instructor: {classroom.teacherName}</span>
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {classroom.memberCount} students
                </span>
              </div>

              {error && <Alert variation="error">{error}</Alert>}

              {alreadyMember ? (
                <div className="space-y-3 pt-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> You&apos;re already enrolled
                  </div>
                  <Link
                    href={`/classrooms/${classroom.id}`}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4E89] px-4 py-2.5 text-sm font-bold text-white"
                  >
                    Open Classroom <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              ) : !classroom.joinEnabled ? (
                <Alert variation="warning">
                  Joining by QR/code is currently disabled for this classroom.
                </Alert>
              ) : (
                <Button variation="primary" isFullWidth isLoading={busy} onClick={confirmJoin}>
                  Join Classroom ({joinCode})
                </Button>
              )}
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
