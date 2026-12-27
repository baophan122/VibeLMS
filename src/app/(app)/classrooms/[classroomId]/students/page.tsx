import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireRolePage } from "@/lib/auth/guards";
import { PageHeader } from "@/components/ui";
import { RosterClient } from "@/components/classrooms/RosterClient";

export default async function ClassroomStudentsPage({
  params,
}: {
  params: Promise<{ classroomId: string }>;
}) {
  const user = await requireRolePage(["TEACHER", "ADMIN"]);
  const { classroomId } = await params;

  const classroom = await prisma.classroom.findUnique({
    where: { id: classroomId },
    select: {
      id: true,
      title: true,
      teacherId: true,
      members: {
        orderBy: { joinedAt: "desc" },
        include: {
          student: {
            select: {
              id: true,
              name: true,
              email: true,
              avatarColor: true,
              _count: { select: { exerciseSubmissions: true } },
              ieltsAttempts: {
                where: { status: "GRADED" },
                orderBy: { gradedAt: "desc" },
                take: 1,
                select: { overallBand: true },
              },
            },
          },
        },
      },
    },
  });

  if (!classroom) notFound();
  if (user.role !== "ADMIN" && classroom.teacherId !== user.id) notFound();

  return (
    <div>
      <Link
        href={`/classrooms/${classroomId}`}
        className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-vibe-sub hover:text-vibe-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to {classroom.title}
      </Link>
      <PageHeader
        eyebrow="Roster"
        title="Enrolled Students"
        subtitle="Add learners manually by email or share your classroom join code."
      />
      <RosterClient
        classroomId={classroomId}
        initialStudents={classroom.members.map((m) => ({
          studentId: m.student.id,
          name: m.student.name,
          email: m.student.email,
          avatarColor: m.student.avatarColor,
          joinedAt: m.joinedAt.toISOString(),
          latestBand: m.student.ieltsAttempts[0]?.overallBand ?? null,
          submissionCount: m.student._count.exerciseSubmissions,
        }))}
      />
    </div>
  );
}
