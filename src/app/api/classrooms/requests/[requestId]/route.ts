import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireRoleApi, handleApiError, AuthError } from "@/lib/auth/guards";
import { recordAuditLog } from "@/lib/admin/audit";

const DecisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> },
) {
  try {
    const reviewer = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { requestId } = await context.params;

    const body = await request.json();
    const parsed = DecisionSchema.safeParse(body);
    if (!parsed.success) {
      throw new AuthError(400, "Invalid review action");
    }

    const reqRow = await prisma.classroomRequest.findUnique({
      where: { id: requestId },
      include: {
        student: { select: { id: true, name: true, email: true, role: true, isActive: true } },
        fromClassroom: { select: { id: true, title: true } },
        toClassroom: { select: { id: true, title: true, teacherId: true, isArchived: true } },
      },
    });
    if (!reqRow) throw new AuthError(404, "Request not found");
    if (reqRow.status !== "PENDING") {
      throw new AuthError(409, "This request has already been processed");
    }

    if (reqRow.kind === "CLASS_SWITCH") {
      if (reviewer.role !== "ADMIN") {
        throw new AuthError(403, "Only administrators can approve class switch requests");
      }
    } else if (reqRow.kind === "IELTS_JOIN") {
      if (reviewer.role !== "ADMIN" && reqRow.toClassroom.teacherId !== reviewer.id) {
        throw new AuthError(403, "Only the classroom teacher or an administrator can review this request");
      }
    }

    if (parsed.data.action === "REJECT") {
      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.classroomRequest.updateMany({
          where: { id: requestId, status: "PENDING" },
          data: { status: "REJECTED", reviewedById: reviewer.id, reviewedAt: new Date() },
        });
        if (res.count === 0) throw new AuthError(409, "This request has already been processed");

        await tx.notification.create({
          data: {
            userId: reqRow.studentId,
            type: "CLASS_REQUEST_RESULT",
            title: `Request for ${reqRow.toClassroom.title} was declined`,
            body: "Please contact your teacher or administrator if you have questions.",
            href: "/classrooms",
          },
        });
        return { id: requestId, status: "REJECTED" };
      });

      if (reviewer.role === "ADMIN") {
        await recordAuditLog({
          actorId: reviewer.id,
          actorEmail: reviewer.email,
          action: "CLASS_REQUEST_REJECTED",
          target: reqRow.student.email,
          details: `${reqRow.kind} -> ${reqRow.toClassroom.title}`,
        });
      }

      return NextResponse.json({ request: updated });
    }

    if (reqRow.toClassroom.isArchived) {
      throw new AuthError(400, "Target classroom is archived");
    }
    if (!reqRow.student.isActive) {
      throw new AuthError(400, "Cannot approve enrollment for an inactive student account");
    }
    if (reqRow.student.role !== "STUDENT") {
      throw new AuthError(400, "Only student accounts can be enrolled in a classroom");
    }

    // APPROVE
    const approved = await prisma.$transaction(async (tx) => {
      const reviewedAt = new Date();
      const [freshTarget, freshStudent] = await Promise.all([
        tx.classroom.findUnique({
          where: { id: reqRow.toClassroomId },
          select: { isArchived: true, teacherId: true },
        }),
        tx.user.findUnique({
          where: { id: reqRow.studentId },
          select: { role: true, isActive: true },
        }),
      ]);
      if (!freshTarget || freshTarget.isArchived) {
        throw new AuthError(400, "Target classroom is archived");
      }
      if (!freshStudent || !freshStudent.isActive) {
        throw new AuthError(400, "Cannot approve enrollment for an inactive student account");
      }
      if (freshStudent.role !== "STUDENT") {
        throw new AuthError(400, "Only student accounts can be enrolled in a classroom");
      }

      const claim = await tx.classroomRequest.updateMany({
        where: { id: requestId, status: "PENDING" },
        data: { status: "APPROVED", reviewedById: reviewer.id, reviewedAt },
      });
      if (claim.count === 0) throw new AuthError(409, "This request has already been processed");

      if (reqRow.kind === "IELTS_JOIN" && reviewer.role !== "ADMIN") {
        // Ensure student hasn't joined another active class in the meantime
        const existingOther = await tx.classroomMember.findFirst({
          where: {
            studentId: reqRow.studentId,
            classroomId: { not: reqRow.toClassroomId },
            classroom: { isArchived: false },
          },
          select: { id: true },
        });
        if (existingOther) {
          throw new AuthError(
            409,
            "Student is already enrolled in another class. An administrator must approve switching classes.",
          );
        }
      }

      // Auto-cancel any sibling PENDING classroom requests for this student to prevent double enrollment
      await tx.classroomRequest.updateMany({
        where: {
          studentId: reqRow.studentId,
          id: { not: requestId },
          status: "PENDING",
        },
        data: {
          status: "REJECTED",
          reviewedById: reviewer.id,
          reviewedAt,
        },
      });

      // Single-class invariant: remove previous active memberships while preserving archived class history
      await tx.classroomMember.deleteMany({
        where: {
          studentId: reqRow.studentId,
          classroomId: { not: reqRow.toClassroomId },
          classroom: { isArchived: false },
        },
      });

      await tx.classroomMember.upsert({
        where: {
          classroomId_studentId: {
            classroomId: reqRow.toClassroomId,
            studentId: reqRow.studentId,
          },
        },
        update: {},
        create: {
          classroomId: reqRow.toClassroomId,
          studentId: reqRow.studentId,
        },
      });

      await tx.user.update({
        where: { id: reqRow.studentId },
        data: { assignedTeacherId: freshTarget.teacherId },
      });

      await tx.notification.create({
        data: {
          userId: reqRow.studentId,
          type: "CLASS_REQUEST_RESULT",
          title: `Approved: Welcome to ${reqRow.toClassroom.title}`,
          body: "Your class enrollment request has been approved.",
          href: `/classrooms/${reqRow.toClassroomId}`,
        },
      });

      return { id: requestId, status: "APPROVED" };
    });

    if (reviewer.role === "ADMIN") {
      await recordAuditLog({
        actorId: reviewer.id,
        actorEmail: reviewer.email,
        action: "CLASS_REQUEST_APPROVED",
        target: reqRow.student.email,
        details: `${reqRow.kind}: ${reqRow.fromClassroom?.title ?? "None"} -> ${reqRow.toClassroom.title}`,
      });
    }

    return NextResponse.json({ request: approved });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ requestId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { requestId } = await context.params;

    const reqRow = await prisma.classroomRequest.findUnique({
      where: { id: requestId },
      select: { id: true, studentId: true, status: true },
    });
    if (!reqRow) throw new AuthError(404, "Request not found");
    if (user.role !== "ADMIN" && reqRow.studentId !== user.id) {
      throw new AuthError(403, "Forbidden");
    }
    if (reqRow.status !== "PENDING") {
      throw new AuthError(409, "This request has already been processed");
    }

    const deleted = await prisma.classroomRequest.deleteMany({
      where: { id: requestId, status: "PENDING" },
    });
    if (deleted.count === 0) {
      throw new AuthError(409, "This request has already been processed");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
