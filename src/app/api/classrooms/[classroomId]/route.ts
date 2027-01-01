import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserApi, requireClassroomAccess, handleApiError } from "@/lib/auth/guards";
import { pruneConflictingMembersAndSyncOnUnarchive } from "@/lib/classrooms/placement";
import { cleanupOrphanedFileAssets } from "@/lib/storage/cleanup";
import { generateJoinCode } from "@/lib/server/codes";

const PatchClassroomSchema = z.object({
  title: z.string().min(3).max(120).trim().optional(),
  description: z.string().max(1000).optional(),
  levelLabel: z.string().max(60).optional(),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  joinEnabled: z.boolean().optional(),
  isIeltsClass: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  regenerateJoinCode: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "read");

    const classroom = await prisma.classroom.findUnique({
      where: { id: classroomId },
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
        teacher: { select: { id: true, name: true, email: true, avatarColor: true } },
        _count: { select: { members: true, assignments: true, ieltsAssignments: true } },
      },
    });

    return NextResponse.json({ classroom });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    const managedClassroom = await requireClassroomAccess(user, classroomId, "manage");

    const body = await request.json();
    const parsed = PatchClassroomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid update" }, { status: 400 });
    }

    const { regenerateJoinCode, ...rest } = parsed.data;

    let nextCode: string | undefined;
    if (regenerateJoinCode) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = generateJoinCode("ENG", attempt < 4 ? 4 : 5);
        const exists = await prisma.classroom.findUnique({
          where: { joinCode: candidate },
          select: { id: true },
        });
        if (!exists) {
          nextCode = candidate;
          break;
        }
      }
      if (!nextCode) {
        nextCode = generateJoinCode("ENG", 6);
      }
    }

    const selectFields = {
      id: true,
      title: true,
      description: true,
      levelLabel: true,
      accentColor: true,
      joinCode: true,
      joinEnabled: true,
      isIeltsClass: true,
      isArchived: true,
    } as const;

    let classroom;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        classroom = await prisma.$transaction(async (tx) => {
          if (rest.isArchived === false) {
            await pruneConflictingMembersAndSyncOnUnarchive(tx, {
              classroomId,
              teacherId: managedClassroom.teacherId,
            });
          }
          return tx.classroom.update({
            where: { id: classroomId },
            data: {
              ...rest,
              ...(nextCode ? { joinCode: nextCode } : {}),
            },
            select: selectFields,
          });
        });
        break;
      } catch (err) {
        const isUniqueCollision =
          Boolean(err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "P2002");
        if (regenerateJoinCode && isUniqueCollision && attempt < 2) {
          nextCode = generateJoinCode("ENG", 5 + attempt);
          continue;
        }
        throw err;
      }
    }

    return NextResponse.json({ classroom });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ classroomId: string }> },
) {
  try {
    const user = await requireUserApi();
    const { classroomId } = await context.params;
    await requireClassroomAccess(user, classroomId, "manage");

    const [submissions, materials] = await Promise.all([
      prisma.exerciseSubmission.findMany({
        where: { assignment: { classroomId } },
        select: {
          attachedFileId: true,
          correctedFileId: true,
          answers: { select: { fileAssetId: true } },
          annotations: { select: { replyAudioFileId: true } },
        },
      }),
      prisma.learningMaterial.findMany({
        where: { classroomId },
        select: { fileAssetId: true },
      }),
    ]);

    const orphanCandidates: Array<string | null | undefined> = [
      ...materials.map((m) => m.fileAssetId),
      ...submissions.flatMap((s) => [
        s.attachedFileId,
        s.correctedFileId,
        ...s.answers.map((a) => a.fileAssetId),
        ...s.annotations.map((a) => a.replyAudioFileId),
      ]),
    ];

    await prisma.classroom.delete({ where: { id: classroomId } });
    await cleanupOrphanedFileAssets(orphanCandidates);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
