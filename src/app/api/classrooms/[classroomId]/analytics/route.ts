import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError } from "@/lib/auth/guards";

export async function GET(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const [members, attempts, assignments] = await Promise.all([
      prisma.classroomMember.findMany({
        where: { classroomId },
        select: { studentId: true },
      }),
      prisma.ieltsAttempt.findMany({
        where: {
          assignment: { classroomId },
          status: "GRADED",
        },
        select: {
          listeningBand: true,
          readingBand: true,
          writingBand: true,
          speakingBand: true,
          overallBand: true,
        },
      }),
      prisma.assignment.findMany({
        where: { classroomId },
        select: {
          id: true,
          title: true,
          submissions: {
            select: { studentId: true, status: true },
          },
        },
      }),
    ]);

    const enrolledIds = new Set(members.map((m) => m.studentId));
    const studentCount = members.length;

    const avg = (vals: Array<number | null>) => {
      const nums = vals.filter((v): v is number => typeof v === "number");
      if (nums.length === 0) return null;
      return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
    };

    return NextResponse.json({
      studentCount,
      gradedIeltsCount: attempts.length,
      skillAverages: {
        listening: avg(attempts.map((a) => a.listeningBand)),
        reading: avg(attempts.map((a) => a.readingBand)),
        writing: avg(attempts.map((a) => a.writingBand)),
        speaking: avg(attempts.map((a) => a.speakingBand)),
        overall: avg(attempts.map((a) => a.overallBand)),
      },
      assignmentCompletion: assignments.map((a) => {
        const submittedStudents = new Set(
          a.submissions
            .filter((s) => s.status !== "IN_PROGRESS" && enrolledIds.has(s.studentId))
            .map((s) => s.studentId),
        );
        const gradedStudents = new Set(
          a.submissions
            .filter((s) => s.status === "GRADED" && enrolledIds.has(s.studentId))
            .map((s) => s.studentId),
        );
        return {
          id: a.id,
          title: a.title,
          submitted: submittedStudents.size,
          graded: gradedStudents.size,
        };
      }),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
