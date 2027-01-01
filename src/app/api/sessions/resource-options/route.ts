import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApiError, requireRoleApi } from "@/lib/auth/guards";

export async function GET() {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const isAdmin = user.role === "ADMIN";

    const [materials, vocabDecks, exercises, ieltsTests] = await Promise.all([
      prisma.learningMaterial.findMany({
        where: isAdmin
          ? {}
          : {
              OR: [
                { uploaderId: user.id },
                { classroom: { teacherId: user.id } },
                { visibility: { in: ["ALL", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"] } },
              ],
            },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, title: true, kind: true },
      }),
      prisma.vocabDeck.findMany({
        where: isAdmin
          ? {}
          : {
              OR: [
                { authorId: user.id },
                { classroom: { teacherId: user.id } },
                { visibility: { in: ["PUBLIC_TEMPLATE", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"] } },
              ],
            },
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: { id: true, title: true, topicTag: true },
      }),
      prisma.exercise.findMany({
        where: isAdmin
          ? { status: "PUBLISHED" }
          : {
              OR: [
                { authorId: user.id },
                {
                  status: "PUBLISHED",
                  audienceScope: { in: ["ALL", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS"] },
                },
              ],
            },
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: { id: true, title: true, skill: true },
      }),
      prisma.ieltsTest.findMany({
        where: isAdmin
          ? { status: "PUBLISHED" }
          : {
              OR: [
                { authorId: user.id },
                { status: "PUBLISHED", isTemplate: true },
              ],
            },
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: { id: true, title: true, module: true },
      }),
    ]);

    return NextResponse.json({
      materials,
      vocabDecks,
      exercises,
      ieltsTests,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
