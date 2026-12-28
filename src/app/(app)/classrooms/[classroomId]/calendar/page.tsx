import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Award, BookOpen, Calendar as CalIcon, Clock } from "lucide-react";
import { Badge, Card, Heading } from "@/components/ui/amplify";
import { prisma } from "@/lib/db";
import { requireUserPage } from "@/lib/auth/guards";
import { getServerMessages } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { formatDateShort } from "@/lib/utils";

interface AgendaItem {
  id: string;
  kind: "EXERCISE" | "IELTS";
  title: string;
  dueAt: Date;
  href: string;
  meta: string;
}

export default async function ClassroomCalendarPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const [user, { locale, t }, { classroomId }] = await Promise.all([
    requireUserPage(),
    getServerMessages(),
    params,
  ]);

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    include: {
      members: { where: { studentId: user.id }, select: { id: true } },
      assignments: {
        where: { dueAt: { not: null } },
        orderBy: { dueAt: "asc" },
        include: { exercise: { select: { skill: true } } },
      },
      ieltsAssignments: {
        where: { dueAt: { not: null } },
        orderBy: { dueAt: "asc" },
        include: { test: { select: { module: true } } },
      },
    },
  });
  if (!classroom) notFound();
  const isTeacher = user.role === "ADMIN" || classroom.teacherId === user.id;
  if (!isTeacher && classroom.members.length === 0) notFound();

  const items: AgendaItem[] = [
    ...classroom.assignments
      .filter((a) => a.dueAt)
      .map((a) => ({
        id: `ex-${a.id}`,
        kind: "EXERCISE" as const,
        title: a.title,
        dueAt: a.dueAt!,
        href: isTeacher
          ? `/classrooms/${classroomId}`
          : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`,
        meta: a.exercise.skill,
      })),
    ...classroom.ieltsAssignments
      .filter((ia) => ia.dueAt)
      .map((ia) => ({
        id: `ia-${ia.id}`,
        kind: "IELTS" as const,
        title: ia.title,
        dueAt: ia.dueAt!,
        href: `/ielts/${ia.testId}?assignmentId=${ia.id}`,
        meta: ia.test.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule,
      })),
  ].sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());

  const now = Date.now();
  const weekAhead = now + 7 * 86_400_000;
  const monthAgo = now - 30 * 86_400_000;

  const groups = [
    {
      key: "overdue",
      title: t.classrooms.overdue,
      tone: "error" as const,
      list: items.filter((i) => i.dueAt.getTime() < now && i.dueAt.getTime() >= monthAgo),
    },
    {
      key: "week",
      title: t.classrooms.thisWeek,
      tone: "warning" as const,
      list: items.filter((i) => i.dueAt.getTime() >= now && i.dueAt.getTime() <= weekAhead),
    },
    {
      key: "upcoming",
      title: t.classrooms.upcoming,
      tone: "info" as const,
      list: items.filter((i) => i.dueAt.getTime() > weekAhead),
    },
    {
      key: "past",
      title: t.classrooms.past,
      tone: undefined,
      list: items.filter((i) => i.dueAt.getTime() < monthAgo),
    },
  ].filter((g) => g.list.length > 0);

  return (
    <div className="space-y-6">
      <Link
        href={`/classrooms/${classroomId}`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> {classroom.title}
      </Link>

      <PageHeader
        eyebrow={classroom.title}
        title={t.classrooms.calendarTitle}
        subtitle={t.classrooms.calendarSub}
      />

      {groups.length === 0 ? (
        <Card variation="outlined" padding="2.5rem" className="text-center">
          <CalIcon className="mx-auto mb-2 h-8 w-8 text-vibe-dim" />
          <p className="text-sm text-vibe-sub">{t.classrooms.noDeadlines}</p>
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((grp) => (
            <Card key={grp.key} variation="outlined" padding="1.25rem">
              <div className="mb-3 flex items-center gap-2">
                <Heading level={5} className="font-bold">
                  {grp.title}
                </Heading>
                <Badge size="small" variation={grp.tone}>
                  {grp.list.length}
                </Badge>
              </div>
              <div className="divide-y divide-vibe-border">
                {grp.list.map((it) => (
                  <Link
                    key={it.id}
                    href={it.href}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-vibe-muted/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{
                          backgroundColor: it.kind === "IELTS" ? "#0E7490" : "#1D4E89",
                        }}
                      >
                        {it.kind === "IELTS" ? (
                          <Award className="h-4 w-4" />
                        ) : (
                          <BookOpen className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-vibe-ink">{it.title}</div>
                        <div className="text-xs text-vibe-sub">{it.meta}</div>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs font-semibold text-vibe-sub">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDateShort(it.dueAt, locale)}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
