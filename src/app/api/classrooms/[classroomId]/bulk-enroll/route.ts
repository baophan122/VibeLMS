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
    await requireClassroomAccess(user, classroomId, "manage");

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

      let student = await prisma.user.findUnique({
        where: { email: row.email },
        select: { id: true, role: true },
      });

      if (student && student.role !== "STUDENT") {
        rowErrors.push(`Skipped ${row.email}: account is not a student.`);
        continue;
      }

      if (!student) {
        const tempPassword = generateTempPassword(10);
        const passwordHash = await hashPassword(tempPassword);
        student = await prisma.user.create({
          data: {
            email: row.email,
            name: row.name,
            passwordHash,
            role: "STUDENT",
            avatarColor: pickAvatarColor(row.email),
            isActive: true,
          },
          select: { id: true, role: true },
        });
        createdAccounts.push({ name: row.name, email: row.email, tempPassword });
      }

      await prisma.classroomMember.upsert({
        where: {
          classroomId_studentId: { classroomId, studentId: student.id },
        },
        update: {},
        create: { classroomId, studentId: student.id },
      });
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
