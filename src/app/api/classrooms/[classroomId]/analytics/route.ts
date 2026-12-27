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
        select: {
          student: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.ieltsAttempt.findMany({
        where: {
          assignment: { classroomId },
          status: "GRADED",
        },
        select: {
          id: true,
          studentId: true,
          listeningBand: true,
          readingBand: true,
          writingBand: true,
          speakingBand: true,
          overallBand: true,
          submittedAt: true,
        },
      }),
      prisma.assignment.findMany({
        where: { classroomId },
        select: {
          id: true,
          title: true,
          submissions: {
            select: { status: true, overallScore: true, maxScore: true },
          },
        },
      }),
    ]);

    const avg = (vals: Array<number | null>) => {
      const nums = vals.filter((v): v is number => typeof v === "number");
      if (nums.length === 0) return null;
      return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
    };

    return NextResponse.json({
      studentCount: members.length,
      gradedIeltsCount: attempts.length,
      skillAverages: {
        listening: avg(attempts.map((a) => a.listeningBand)),
        reading: avg(attempts.map((a) => a.readingBand)),
        writing: avg(attempts.map((a) => a.writingBand)),
        speaking: avg(attempts.map((a) => a.speakingBand)),
        overall: avg(attempts.map((a) => a.overallBand)),
      },
      assignmentCompletion: assignments.map((a) => ({
        id: a.id,
        title: a.title,
        submitted: a.submissions.filter((s) => s.status !== "IN_PROGRESS").length,
        graded: a.submissions.filter((s) => s.status === "GRADED").length,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
