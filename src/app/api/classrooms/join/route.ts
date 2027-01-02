import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, readJsonBody, AuthError } from "@/lib/auth/guards";
import { classifyStudentJoinAction } from "@/lib/auth/student-category";
import { assignStudentPlacement } from "@/lib/classrooms/placement";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { createKeyedAsyncLock } from "@/lib/server/async-lock";

const withJoinLock = createKeyedAsyncLock("classroom-join");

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
        {
          code: "JOIN_FAILED",
          error: "Too many join attempts. Please wait a moment and try again.",
        },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }
    const body = await readJsonBody(request);
    const parsed = JoinSchema.safeParse(body);
    if (!parsed.success) {
      throw new AuthError(400, "Enter a valid classroom or teacher code", "INVALID_CODE");
    }

    // Check if the code matches an active Teacher's personal 1-on-1 teacherCode first
    const matchedTeacher = await prisma.user.findFirst({
      where: {
        teacherCode: parsed.data.joinCode,
        isActive: true,
        role: "TEACHER",
      },
      select: { id: true, name: true },
    });

    if (matchedTeacher) {
      if (user.role !== "STUDENT") {
        throw new AuthError(
          403,
          "Only student accounts can connect to a teacher by code",
          "JOIN_FAILED",
        );
      }

      const teacherOutcome = await withJoinLock(
        `${user.id}:teacher:${matchedTeacher.id}`,
        () =>
          prisma.$transaction(async (tx) => {
            const activeMembership = await tx.classroomMember.findFirst({
              where: { studentId: user.id, classroom: { isArchived: false } },
              select: { classroomId: true },
            });
            if (activeMembership) {
              throw new AuthError(
                409,
                "You are already enrolled in a classroom. Ask an administrator if you need to switch to 1-on-1 study.",
                "ALREADY_IN_CLASSROOM",
              );
            }

            const freshStudent = await tx.user.findUnique({
              where: { id: user.id },
              select: { assignedTeacherId: true },
            });
            if (freshStudent?.assignedTeacherId === matchedTeacher.id) {
              return {
                status: 200 as const,
                payload: {
                  kind: "TEACHER_1ON1" as const,
                  teacher: matchedTeacher,
                  alreadyAssigned: true,
                },
              };
            }
            if (
              freshStudent?.assignedTeacherId &&
              freshStudent.assignedTeacherId !== matchedTeacher.id
            ) {
              throw new AuthError(
                409,
                "You are already assigned to another teacher. Ask an administrator if you need to switch teachers.",
                "ALREADY_ASSIGNED_OTHER_TEACHER",
              );
            }

            await assignStudentPlacement(tx, {
              studentId: user.id,
              classroomId: null,
              assignedTeacherId: matchedTeacher.id,
              actorId: user.id,
              cancelPendingRequests: true,
              cancelPendingKind: "IELTS_JOIN",
            });

            await tx.notification.create({
              data: {
                userId: matchedTeacher.id,
                type: "STUDENT_ASSIGNED",
                title: `${user.name} joined as your 1-on-1 student`,
                body: `Connected using your teacher code ${parsed.data.joinCode}.`,
                href: `/profile/${user.id}`,
              },
            });

            return {
              status: 201 as const,
              payload: {
                kind: "TEACHER_1ON1" as const,
                teacher: matchedTeacher,
                alreadyAssigned: false,
              },
            };
          }),
      );

      return NextResponse.json(teacherOutcome.payload, { status: teacherOutcome.status });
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

    if (!classroom) {
      throw new AuthError(
        404,
        "No active classroom or teacher found for that code",
        "CODE_NOT_FOUND",
      );
    }
    if (classroom.isArchived) {
      throw new AuthError(
        400,
        "This classroom has been archived and is no longer accepting joins",
        "CLASSROOM_ARCHIVED",
      );
    }
    if (!classroom.joinEnabled) {
      throw new AuthError(
        403,
        "Joining by code is currently disabled for this classroom",
        "CLASSROOM_LOCKED",
      );
    }
    if (classroom.teacherId === user.id || user.role === "ADMIN") {
      return NextResponse.json({ classroom, alreadyMember: true });
    }
    if (user.role !== "STUDENT") {
      throw new AuthError(
        403,
        "Only student accounts can join classrooms by code",
        "JOIN_FAILED",
      );
    }

    const isPrismaUniqueError = (err: unknown): boolean =>
      Boolean(
        err &&
          typeof err === "object" &&
          "code" in err &&
          (err as { code?: string }).code === "P2002",
      );

    try {
      const outcome = await withJoinLock(`${user.id}:${classroom.id}`, () =>
        prisma.$transaction(async (tx) => {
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
          if (!freshClassroom) {
            throw new AuthError(
              404,
              "No active classroom found for that join code",
              "CODE_NOT_FOUND",
            );
          }
          if (freshClassroom.isArchived) {
            throw new AuthError(
              400,
              "This classroom has been archived and is no longer accepting joins",
              "CLASSROOM_ARCHIVED",
            );
          }
          if (!freshClassroom.joinEnabled) {
            throw new AuthError(
              403,
              "Joining by code is currently disabled for this classroom",
              "CLASSROOM_LOCKED",
            );
          }

          const [activeMemberships, freshStudent] = await Promise.all([
            tx.classroomMember.findMany({
              where: { studentId: user.id, classroom: { isArchived: false } },
              orderBy: { joinedAt: "desc" },
              select: { classroomId: true, classroom: { select: { title: true } } },
            }),
            tx.user.findUnique({
              where: { id: user.id },
              select: { assignedTeacherId: true },
            }),
          ]);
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

          // Block 1-on-1 students from hopping to another teacher's classroom without admin reassignment
          if (
            !currentMembership &&
            freshStudent?.assignedTeacherId &&
            freshStudent.assignedTeacherId !== freshClassroom.teacherId
          ) {
            throw new AuthError(
              409,
              "You are already assigned to another teacher. Ask an administrator if you need to switch teachers or classrooms.",
              "ALREADY_ASSIGNED_OTHER_TEACHER",
            );
          }

          if (decision === "DIRECT_JOIN") {
            await assignStudentPlacement(tx, {
              studentId: user.id,
              classroomId: freshClassroom.id,
              assignedTeacherId: freshClassroom.teacherId,
              actorId: user.id,
              replaceExistingClassroom: false,
              cancelPendingRequests: true,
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
                alreadyPending: true,
                code: "REQUEST_ALREADY_PENDING",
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
        }),
      );

      return NextResponse.json(outcome.payload, { status: outcome.status });
    } catch (txErr) {
      if (isPrismaUniqueError(txErr)) {
        return NextResponse.json({ classroom, alreadyMember: true }, { status: 200 });
      }
      throw txErr;
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json(
        { code: error.code ?? "JOIN_FAILED", error: error.message },
        { status: error.status, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    console.error("[Classroom Join Error]", error);
    return NextResponse.json(
      { code: "JOIN_FAILED", error: "Unable to join right now. Please try again." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
