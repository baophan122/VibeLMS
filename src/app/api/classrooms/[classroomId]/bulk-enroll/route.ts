import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { requireUserApi, requireClassroomAccess, handleApiError } from "@/lib/auth/guards";
import { generateTempPassword, parseBulkEnrollText } from "@/lib/classrooms/bulk-enroll";
import { pickAvatarColor } from "@/lib/utils";

const BulkEnrollSchema = z.object({
  rawText: z.string().min(1).max(20000),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    const classroom = await requireClassroomAccess(user, classroomId, "manage");
    if (classroom.isArchived) {
      return NextResponse.json(
        { error: "Cannot enroll students into an archived classroom." },
        { status: 400 },
      );
    }

    const body = await request.json();
    const parsed = BulkEnrollSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please paste at least one student." }, { status: 400 });
    }

    const { rows, errors } = parseBulkEnrollText(parsed.data.rawText);
    if (rows.length === 0) {
      return NextResponse.json(
        { error: errors[0] ?? "No valid email addresses found.", errors },
        { status: 400 },
      );
    }
    if (rows.length > 100) {
      return NextResponse.json(
        { error: "Please enroll at most 100 students per batch." },
        { status: 400 },
      );
    }

    const createdAccounts: Array<{ name: string; email: string; tempPassword: string }> = [];
    const seenEmails = new Set<string>();
    const rowErrors = [...errors];
    let enrolledCount = 0;

    for (const row of rows) {
      if (seenEmails.has(row.email)) continue;
      seenEmails.add(row.email);

      // Pre-hash password outside the SQLite transaction only when email does not yet exist
      const preCheck = await prisma.user.findUnique({
        where: { email: row.email },
        select: { id: true },
      });
      const preparedCred = preCheck
        ? null
        : {
            tempPassword: generateTempPassword(10),
            passwordHash: "",
          };
      if (preparedCred) {
        preparedCred.passwordHash = await hashPassword(preparedCred.tempPassword);
      }

      const rowResult = await prisma.$transaction(async (tx) => {
        let student = await tx.user.findUnique({
          where: { email: row.email },
          select: {
            id: true,
            role: true,
            isActive: true,
            assignedTeacherId: true,
            memberships: {
              where: { classroom: { isArchived: false } },
              select: { classroomId: true, classroom: { select: { title: true } } },
            },
          },
        });

        if (student && student.role !== "STUDENT") {
          return { ok: false as const, error: `Skipped ${row.email}: account is not a student.` };
        }
        if (student && !student.isActive) {
          return { ok: false as const, error: `Skipped ${row.email}: student account is inactive.` };
        }

        if (student) {
          const otherClasses = student.memberships.filter((m) => m.classroomId !== classroomId);
          if (otherClasses.length > 0 && user.role !== "ADMIN") {
            return {
              ok: false as const,
              error: `Skipped ${row.email}: already enrolled in "${otherClasses[0].classroom.title}" (class switch requires admin approval).`,
            };
          }
          if (
            user.role !== "ADMIN" &&
            student.assignedTeacherId &&
            student.assignedTeacherId !== classroom.teacherId
          ) {
            return {
              ok: false as const,
              error: `Skipped ${row.email}: assigned to another teacher (reassignment requires admin approval).`,
            };
          }
        }

        let createdCred: { name: string; email: string; tempPassword: string } | null = null;
        if (!student) {
          const tempPassword = preparedCred?.tempPassword ?? generateTempPassword(10);
          const passwordHash = preparedCred?.passwordHash || (await hashPassword(tempPassword));
          const created = await tx.user.create({
            data: {
              email: row.email,
              name: row.name,
              passwordHash,
              role: "STUDENT",
              assignedTeacherId: classroom.teacherId,
              avatarColor: pickAvatarColor(row.email),
              isActive: true,
            },
            select: { id: true, role: true, isActive: true, assignedTeacherId: true },
          });
          student = { ...created, memberships: [] };
          createdCred = { name: row.name, email: row.email, tempPassword };
        }

        if (user.role === "ADMIN") {
          await tx.classroomMember.deleteMany({
            where: {
              studentId: student.id,
              classroomId: { not: classroomId },
              classroom: { isArchived: false },
            },
          });
        }
        await tx.classroomMember.upsert({
          where: {
            classroomId_studentId: { classroomId, studentId: student.id },
          },
          update: {},
          create: { classroomId, studentId: student.id },
        });
        await tx.user.update({
          where: { id: student.id },
          data: { assignedTeacherId: classroom.teacherId },
        });
        await tx.classroomRequest.updateMany({
          where: { studentId: student.id, status: "PENDING" },
          data: { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date() },
        });

        return { ok: true as const, createdCred };
      });

      if (!rowResult.ok) {
        rowErrors.push(rowResult.error);
        continue;
      }
      if (rowResult.createdCred) {
        createdAccounts.push(rowResult.createdCred);
      }
      enrolledCount++;
    }

    return NextResponse.json({
      enrolledCount,
      createdAccounts,
      errors: rowErrors,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
