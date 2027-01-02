import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, requireRoleApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import { ClassroomCreateSchema } from "@/lib/schemas";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { generateJoinCode } from "@/lib/server/codes";

export async function GET() {
  try {
    const user = await requireUserApi();
    const where =
      user.role === "ADMIN"
        ? {}
        : user.role === "TEACHER"
          ? { teacherId: user.id }
          : { isArchived: false, members: { some: { studentId: user.id } } };

    const classrooms = await prisma.classroom.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        description: true,
        levelLabel: true,
        accentColor: true,
        joinCode: true,
        joinEnabled: true,
        isIeltsClass: true,
        isArchived: true,
        createdAt: true,
        teacher: { select: { id: true, name: true, avatarColor: true } },
        _count: {
          select: {
            members: true,
            assignments: true,
            ieltsAssignments: true,
          },
        },
      },
    });

    return NextResponse.json({ classrooms });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRoleApi(["TEACHER", "ADMIN"]);
    const body = await readJsonBody(request);
    const parsed = ClassroomCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }

    let joinCode = generateJoinCode("ENG", 4);
    for (let i = 0; i < 6; i++) {
      const exists = await prisma.classroom.findUnique({ where: { joinCode }, select: { id: true } });
      if (!exists) break;
      joinCode = generateJoinCode("ENG", 5);
    }

    const settings = await getSiteSettings();
    let classroom;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        classroom = await prisma.classroom.create({
          data: {
            teacherId: user.id,
            title: parsed.data.title,
            description: parsed.data.description,
            levelLabel: parsed.data.levelLabel,
            accentColor: parsed.data.accentColor,
            joinCode,
            joinEnabled: settings.defaultJoinEnabled,
            isIeltsClass: parsed.data.isIeltsClass,
          },
          select: {
            id: true,
            title: true,
            description: true,
            levelLabel: true,
            accentColor: true,
            joinCode: true,
            joinEnabled: true,
            isIeltsClass: true,
            isArchived: true,
          },
        });
        break;
      } catch (err) {
        const isUniqueCollision = Boolean(
          err &&
            typeof err === "object" &&
            "code" in err &&
            (err as { code?: string }).code === "P2002",
        );
        if (isUniqueCollision && attempt < 3) {
          joinCode = generateJoinCode("ENG", 5 + attempt);
          continue;
        }
        throw err;
      }
    }

    return NextResponse.json({ classroom }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
