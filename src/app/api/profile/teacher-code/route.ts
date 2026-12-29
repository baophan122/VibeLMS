import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { generateUniqueTeacherCode } from "@/lib/auth/student-category";

export async function POST() {
  try {
    const user = await requireRoleApi(["TEACHER"]);
    const teacherCode = await generateUniqueTeacherCode();
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { teacherCode },
      select: { id: true, teacherCode: true },
    });
    return NextResponse.json({ teacherCode: updated.teacherCode });
  } catch (error) {
    return handleApiError(error);
  }
}
