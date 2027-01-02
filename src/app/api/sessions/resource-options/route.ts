import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleApiError, requireRoleApi } from "@/lib/auth/guards";
import { buildAttachableSessionResourceWheres } from "@/lib/classrooms/lesson-bundle";

export async function GET() {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const { materialWhere, vocabDeckWhere, exerciseWhere, ieltsTestWhere } =
      buildAttachableSessionResourceWheres(user);

    const [materials, vocabDecks, exercises, ieltsTests] = await Promise.all([
      prisma.learningMaterial.findMany({
        where: materialWhere,
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { id: true, title: true, kind: true },
      }),
      prisma.vocabDeck.findMany({
        where: vocabDeckWhere,
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: { id: true, title: true, topicTag: true },
      }),
      prisma.exercise.findMany({
        where: exerciseWhere,
        orderBy: { updatedAt: "desc" },
        take: 100,
        select: { id: true, title: true, skill: true },
      }),
      prisma.ieltsTest.findMany({
        where: ieltsTestWhere,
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
