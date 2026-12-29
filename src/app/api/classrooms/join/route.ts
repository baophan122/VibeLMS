import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { classifyStudentJoinAction } from "@/lib/auth/student-category";
import { checkRateLimit } from "@/lib/security/rate-limit";

const JoinSchema = z.object({
  joinCode: z.string().min(3).max(24).trim().toUpperCase(),
  note: z.string().trim().max(300).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const user = await requireUserApi();
    const limit = checkRateLimit(`join:${user.id}`, 20, 10 * 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many join attempts. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }
    const body = await request.json();
    const parsed = JoinSchema.safeParse(body);
    if (!parsed.success) {
      throw new AuthError(400, "Enter a valid classroom join code");
    }

    const classroom = await prisma.classroom.findUnique({
      where: { joinCode: parsed.data.joinCode },
      select: {
        id: true,
        title: true,
        teacherId: true,
        joinEnabled: true,
        isArchived: true,
        isIeltsClass: true,
      },
    });

    if (!classroom || classroom.isArchived) {
      throw new AuthError(404, "No active classroom found for that join code");
    }
    if (!classroom.joinEnabled) {
      throw new AuthError(403, "Joining by code is currently disabled for this classroom");
    }
    if (classroom.teacherId === user.id || user.role === "ADMIN") {
      return NextResponse.json({ classroom, alreadyMember: true });
    }
    if (user.role !== "STUDENT") {
      throw new AuthError(403, "Only student accounts can join classrooms by code");
    }

    const isPrismaUniqueError = (err: unknown): boolean =>
      Boolean(
        err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002",
      );

    try {
      const outcome = await prisma.$transaction(async (tx) => {
        const freshClassroom = await tx.classroom.findUnique({
          where: { id: classroom.id },
          select: {
            id: true,
            title: true,
            teacherId: true,
            joinEnabled: true,
            isArchived: true,
            isIeltsClass: true,
          },
        });
        if (!freshClassroom || freshClassroom.isArchived) {
          throw new AuthError(404, "No active classroom found for that join code");
        }
        if (!freshClassroom.joinEnabled) {
          throw new AuthError(403, "Joining by code is currently disabled for this classroom");
        }

        const activeMemberships = await tx.classroomMember.findMany({
          where: { studentId: user.id, classroom: { isArchived: false } },
          orderBy: { joinedAt: "desc" },
          select: { classroomId: true, classroom: { select: { title: true } } },
        });
        const currentMembership = activeMemberships[0] ?? null;

        const decision = classifyStudentJoinAction({
          existingClassroomId: currentMembership?.classroomId ?? null,
          targetClassroomId: freshClassroom.id,
          targetIsIeltsClass: freshClassroom.isIeltsClass,
        });

        if (decision === "ALREADY_MEMBER") {
          return {
            status: 200 as const,
            payload: { classroom: freshClassroom, alreadyMember: true },
          };
        }

        if (decision === "DIRECT_JOIN") {
          await tx.classroomMember.create({
            data: { classroomId: freshClassroom.id, studentId: user.id },
          });
          // Re-verify single-class invariant inside the transaction to defeat concurrent dual-class joins
          const activeCount = await tx.classroomMember.count({
            where: { studentId: user.id, classroom: { isArchived: false } },
          });
          if (activeCount > 1) {
            throw new AuthError(
              409,
              "You are already enrolled in another active classroom. Refresh and request a class switch if needed.",
            );
          }
          await tx.user.update({
            where: { id: user.id },
            data: { assignedTeacherId: freshClassroom.teacherId },
          });
          await tx.notification.create({
            data: {
              userId: freshClassroom.teacherId,
              type: "STUDENT_JOINED",
              title: `${user.name} joined ${freshClassroom.title}`,
              body: `Enrolled using join code ${parsed.data.joinCode}.`,
              href: `/classrooms/${freshClassroom.id}/students`,
            },
          });

          return {
            status: 201 as const,
            payload: { classroom: freshClassroom, alreadyMember: false },
          };
        }

        const reqKind =
          decision === "REQUIRE_ADMIN_SWITCH" ? "CLASS_SWITCH" : "IELTS_JOIN";

        const existingPending = await tx.classroomRequest.findFirst({
          where: {
            studentId: user.id,
            toClassroomId: freshClassroom.id,
            kind: reqKind,
            status: "PENDING",
          },
          select: { id: true, kind: true, status: true, createdAt: true },
        });
        if (existingPending) {
          return {
            status: 202 as const,
            payload: {
              classroom: freshClassroom,
              pendingApproval: true,
              kind: reqKind,
              request: existingPending,
            },
          };
        }

        const reqRow = await tx.classroomRequest.create({
          data: {
            studentId: user.id,
            kind: reqKind,
            fromClassroomId: currentMembership?.classroomId ?? null,
            toClassroomId: freshClassroom.id,
            status: "PENDING",
            note: parsed.data.note,
          },
          select: { id: true, kind: true, status: true, createdAt: true },
        });

        if (reqKind === "IELTS_JOIN") {
          await tx.notification.create({
            data: {
              userId: freshClassroom.teacherId,
              type: "CLASS_REQUEST",
              title: `${user.name} requested to join ${freshClassroom.title}`,
              body: "Review and approve this student's request to join your IELTS class.",
              href: "/classrooms",
            },
          });
        } else {
          const admins = await tx.user.findMany({
            where: { role: "ADMIN", isActive: true },
            select: { id: true },
          });
          if (admins.length > 0) {
            await tx.notification.createMany({
              data: admins.map((a) => ({
                userId: a.id,
                type: "CLASS_REQUEST",
                title: `${user.name} requested a class switch`,
                body: `${currentMembership?.classroom.title ?? "Current class"} -> ${freshClassroom.title}`,
                href: "/admin",
              })),
            });
          }
        }

        return {
          status: 202 as const,
          payload: {
            classroom: freshClassroom,
            pendingApproval: true,
            kind: reqKind,
            request: reqRow,
          },
        };
      });

      return NextResponse.json(outcome.payload, { status: outcome.status });
    } catch (txErr) {
      if (isPrismaUniqueError(txErr)) {
        return NextResponse.json({ classroom, alreadyMember: true }, { status: 200 });
      }
      throw txErr;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
