import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import {
  buildVisibleVocabDecksWhere,
  getStudentCategoryContext,
  studentAssignmentsWhere,
} from "@/lib/auth/student-category";
import {
  buildVisibleIeltsTestsWhere,
  buildVisibleMaterialsWhere,
} from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();

    if (q.length < 1) {
      return NextResponse.json({
        students: [],
        classrooms: [],
        decks: [],
        exercises: [],
        materials: [],
        ieltsTests: [],
      });
    }

    if (user.role === "STUDENT") {
      const [studentCtx, settings] = await Promise.all([
        getStudentCategoryContext(user.id),
        getSiteSettings(),
      ]);
      const vocabEnabled = settings.enableVocabSection;
      const [decks, assignments, materials, ieltsTests] = await Promise.all([
        vocabEnabled
          ? prisma.vocabDeck.findMany({
              where: {
                AND: [
                  buildVisibleVocabDecksWhere(user, studentCtx),
                  { OR: [{ title: { contains: q } }, { topicTag: { contains: q } }] },
                ],
              },
              orderBy: { updatedAt: "desc" },
              take: 5,
              select: { id: true, title: true, topicTag: true },
            })
          : Promise.resolve([]),
        prisma.assignment.findMany({
          where: {
            AND: [
              studentAssignmentsWhere(studentCtx, user.id),
              { title: { contains: q } },
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            title: true,
            exerciseId: true,
            classroom: { select: { title: true } },
            exercise: { select: { skill: true } },
            submissions: {
              where: { studentId: user.id },
              orderBy: { attemptNumber: "desc" },
              take: 1,
              select: { id: true, status: true },
            },
          },
        }),
        prisma.learningMaterial.findMany({
          where: {
            AND: [
              {
                OR: [
                  { title: { contains: q } },
                  { topicTag: { contains: q } },
                ],
              },
              buildVisibleMaterialsWhere(user, studentCtx),
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, title: true, topicTag: true },
        }),
        studentCtx.isIeltsStudent
          ? prisma.ieltsTest.findMany({
              where: {
                AND: [
                  buildVisibleIeltsTestsWhere(user, studentCtx),
                  { title: { contains: q } },
                ],
              },
              orderBy: { createdAt: "desc" },
              take: 5,
              select: { id: true, title: true, module: true },
            })
          : Promise.resolve([]),
      ]);

      return NextResponse.json({
        students: [],
        classrooms: [],
        decks: decks.map((d) => ({
          id: d.id,
          title: d.title,
          subtitle: d.topicTag,
          href: `/vocab/${d.id}`,
        })),
        exercises: assignments.map((a) => {
          const sub = a.submissions[0];
          const viewSub = sub && ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(sub.status);
          return {
            id: a.id,
            title: a.title,
            subtitle: a.classroom?.title ?? a.exercise.skill,
            href: viewSub
              ? `/submissions/${sub.id}`
              : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`,
          };
        }),
        materials: materials.map((m) => ({
          id: m.id,
          title: m.title,
          subtitle: m.topicTag,
          href: "/materials",
        })),
        ieltsTests: ieltsTests.map((it) => ({
          id: it.id,
          title: it.title,
          subtitle: it.module,
          href: `/ielts/${it.id}`,
        })),
      });
    }

    const [settings, taughtClassroomIds] = await Promise.all([
      getSiteSettings(),
      user.role === "TEACHER"
        ? prisma.classroom
            .findMany({
              where: { teacherId: user.id, isArchived: false },
              select: { id: true },
            })
            .then((rows) => rows.map((c) => c.id))
        : Promise.resolve([] as string[]),
    ]);
    const vocabEnabled = user.role === "ADMIN" || settings.enableVocabSection;

    const [students, classrooms, decks, exercises, materials, ieltsTests] = await Promise.all([
      prisma.user.findMany({
        where: {
          role: "STUDENT",
          isActive: true,
          AND: [
            {
              OR: [{ name: { contains: q } }, { email: { contains: q } }],
            },
            ...(user.role === "TEACHER"
              ? [
                  {
                    OR: [
                      { assignedTeacherId: user.id },
                      { memberships: { some: { classroom: { teacherId: user.id, isArchived: false } } } },
                    ],
                  },
                ]
              : []),
          ],
        },
        orderBy: { name: "asc" },
        take: 6,
        select: { id: true, name: true, email: true },
      }),
      prisma.classroom.findMany({
        where: {
          isArchived: false,
          ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
          OR: [{ title: { contains: q } }, { joinCode: { contains: q } }],
        },
        orderBy: { title: "asc" },
        take: 5,
        select: { id: true, title: true, levelLabel: true },
      }),
      vocabEnabled
        ? prisma.vocabDeck.findMany({
            where: {
              AND: [
                { OR: [{ title: { contains: q } }, { topicTag: { contains: q } }] },
                ...(user.role === "TEACHER"
                  ? [
                      {
                        OR: [
                          { authorId: user.id },
                          { visibility: "PUBLIC_TEMPLATE" },
                          { classroom: { teacherId: user.id, isArchived: false } },
                        ],
                      },
                    ]
                  : []),
              ],
            },
            orderBy: { updatedAt: "desc" },
            take: 5,
            select: { id: true, title: true, topicTag: true },
          })
        : Promise.resolve([]),
      prisma.exercise.findMany({
        where: {
          ...(user.role === "TEACHER" ? { authorId: user.id } : {}),
          title: { contains: q },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { id: true, title: true, skill: true },
      }),
      prisma.learningMaterial.findMany({
        where: {
          AND: [
            { OR: [{ title: { contains: q } }, { topicTag: { contains: q } }] },
            ...(user.role === "TEACHER"
              ? [
                  {
                    OR: [
                      { visibility: "ALL" },
                      { uploaderId: user.id },
                      ...(taughtClassroomIds.length > 0
                        ? [{ visibility: "CLASSROOM", classroomId: { in: taughtClassroomIds } }]
                        : []),
                    ],
                  },
                ]
              : []),
          ],
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, title: true, topicTag: true },
      }),
      prisma.ieltsTest.findMany({
        where: {
          title: { contains: q },
          ...(user.role === "TEACHER"
            ? { OR: [{ authorId: user.id }, { status: "PUBLISHED", isTemplate: true }] }
            : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, title: true, module: true },
      }),
    ]);

    return NextResponse.json({
      students: students.map((s) => ({
        id: s.id,
        title: s.name,
        subtitle: s.email,
        href: `/profile/${s.id}`,
      })),
      classrooms: classrooms.map((c) => ({
        id: c.id,
        title: c.title,
        subtitle: c.levelLabel,
        href: `/classrooms/${c.id}`,
      })),
      decks: decks.map((d) => ({
        id: d.id,
        title: d.title,
        subtitle: d.topicTag,
        href: `/vocab/${d.id}`,
      })),
      exercises: exercises.map((e) => ({
        id: e.id,
        title: e.title,
        subtitle: e.skill,
        href: `/exercises/${e.id}/edit`,
      })),
      materials: materials.map((m) => ({
        id: m.id,
        title: m.title,
        subtitle: m.topicTag,
        href: "/materials",
      })),
      ieltsTests: ieltsTests.map((it) => ({
        id: it.id,
        title: it.title,
        subtitle: it.module,
        href: `/ielts/${it.id}`,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
