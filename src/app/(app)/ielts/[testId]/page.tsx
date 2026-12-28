import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { TestLobbyClient } from "@/components/ielts/TestLobbyClient";

export default async function IeltsLobbyPage({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>;
  searchParams: Promise<{ assignmentId?: string }>;
}) {
  const user = await requireUserPage();
  const { testId } = await params;
  const { assignmentId } = await searchParams;

  const test = await prisma.ieltsTest.findUnique({
    where: { id: testId },
    include: {
      sections: {
        orderBy: { orderIndex: "asc" },
        include: { groups: { select: { _count: { select: { questions: true } } } } },
      },
    },
  });
  if (!test || (test.status !== "PUBLISHED" && user.role === "STUDENT")) notFound();

  const [assign, settings, { t }] = await Promise.all([
    assignmentId
      ? prisma.ieltsAssignment.findUnique({
          where: { id: assignmentId },
          select: { id: true, allowExam: true, allowPractice: true },
        })
      : Promise.resolve(null),
    getSiteSettings(),
    getServerMessages(),
  ]);

  const canEdit = user.role === "ADMIN" || (user.role === "TEACHER" && test.authorId === user.id);

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="mx-auto flex max-w-4xl justify-end">
          <Link
            href={`/ielts/${test.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-surface px-3 py-1.5 text-xs font-semibold text-vibe-ink hover:bg-vibe-muted"
          >
            <Pencil className="h-3.5 w-3.5" /> {t.ielts.editTestAudio}
          </Link>
        </div>
      )}
      <TestLobbyClient
        testId={test.id}
        assignmentId={assign?.id ?? null}
        title={test.title}
        description={test.description}
        module={test.module}
        allowExam={assign?.allowExam ?? true}
        allowPractice={(assign?.allowPractice ?? true) && settings.enableIeltsPracticeMode}
        sections={test.sections.map((s) => ({
          skill: s.skill,
          durationSec: s.durationSec,
          questionCount: s.groups.reduce((sum, g) => sum + g._count.questions, 0),
        }))}
      />
    </div>
  );
}
