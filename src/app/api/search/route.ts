import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import {
  buildVisibleVocabDecksWhere,
  getStudentCategoryContext,
  getTeacherClassroomMemberIds,
  studentAssignmentsWhere,
} from "@/lib/auth/student-category";
import {
  buildVisibleIeltsTestsWhere,
  buildVisibleMaterialsWhere,
  canStudentAccessExerciseByAudience,
} from "@/lib/auth/audience";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { getServerMessages } from "@/lib/i18n/server";
import { localizeAutoDeckTitle, localizeAutoDeckTopic } from "@/lib/i18n/auto-content";
import { localizeExerciseSkill } from "@/lib/i18n/helpers";

const FETCH_LIMIT = 300;
const STUDENT_FETCH_LIMIT = 500;
const ASCII_FETCH_LIMIT = 25;
const MAX_QUERY_LENGTH = 120;
const PURE_ASCII_RE = /^[\x20-\x7E]+$/;
const SEARCH_CACHE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
} as const;

function normalizeSearchText(input: string): string {
  return input.normalize("NFC").toLocaleLowerCase("vi");
}

function matchesSearch(qNorm: string, ...fields: Array<string | null | undefined>): boolean {
  for (const field of fields) {
    if (field && normalizeSearchText(field).includes(qNorm)) {
      return true;
    }
  }
  return false;
}

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, MAX_QUERY_LENGTH);

    if (q.length < 1) {
      return NextResponse.json(
        {
          students: [],
          classrooms: [],
          decks: [],
          exercises: [],
          materials: [],
          ieltsTests: [],
        },
        { headers: SEARCH_CACHE_HEADERS },
      );
    }

    const qNorm = normalizeSearchText(q);
    // SQLite LIKE (Prisma `contains`) is natively case-insensitive for ASCII characters,
    // but treats `%` and `_` as wildcards. Exclude LIKE wildcards from the SQL pre-filter
    // so literal `%`/`_`/`\` queries fall back to the full JS NFC filter without false-positive truncation.
    const isAsciiQuery = PURE_ASCII_RE.test(q) && !/[%_\\]/.test(q);
    const filteredTake = isAsciiQuery ? ASCII_FETCH_LIMIT : FETCH_LIMIT;

    if (user.role === "STUDENT") {
      const [studentCtx, settings, { locale, t }] = await Promise.all([
        getStudentCategoryContext(user.id),
        getSiteSettings(),
        getServerMessages(),
      ]);
      const vocabEnabled = settings.enableVocabSection;
      const visibleMaterialsWhere = buildVisibleMaterialsWhere(user, studentCtx);
      const visibleIeltsWhere = buildVisibleIeltsTestsWhere(user, studentCtx);
      const studentExerciseAudienceOr: Array<Record<string, unknown>> = [
        { authorId: user.id },
        { audienceScope: { in: ["ALL", "PUBLIC_TEMPLATE"] } },
        { audienceScope: "DIRECT_STUDENT", audienceStudentId: user.id },
      ];
      if (studentCtx.classroomIds.length > 0) {
        studentExerciseAudienceOr.push({
          audienceScope: "CLASSROOM",
          audienceClassroomId: { in: studentCtx.classroomIds },
        });
      }
      if (studentCtx.isIeltsStudent) {
        studentExerciseAudienceOr.push({ audienceScope: "IELTS_STUDENTS" });
      } else {
        studentExerciseAudienceOr.push({
          audienceScope: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] },
        });
      }

      const [rawDecks, rawAssignments, rawMaterials, rawIeltsTests] = await Promise.all([
        vocabEnabled
          ? prisma.vocabDeck.findMany({
              where: buildVisibleVocabDecksWhere(user, studentCtx),
              orderBy: { updatedAt: "desc" },
              take: FETCH_LIMIT,
              select: { id: true, title: true, topicTag: true },
            })
          : Promise.resolve([]),
        prisma.assignment.findMany({
          where: {
            AND: [
              studentAssignmentsWhere(studentCtx, user.id),
              { exercise: { status: "PUBLISHED", OR: studentExerciseAudienceOr } },
              ...(isAsciiQuery ? [{ title: { contains: q } }] : []),
            ],
          },
          orderBy: { createdAt: "desc" },
          take: filteredTake,
          select: {
            id: true,
            title: true,
            exerciseId: true,
            classroom: { select: { title: true } },
            exercise: {
              select: {
                skill: true,
                authorId: true,
                audienceScope: true,
                audienceClassroomId: true,
                audienceStudentId: true,
              },
            },
            submissions: {
              where: { studentId: user.id },
              orderBy: { attemptNumber: "desc" },
              take: 1,
              select: { id: true, status: true },
            },
          },
        }),
        prisma.learningMaterial.findMany({
          where: isAsciiQuery
            ? {
                AND: [
                  visibleMaterialsWhere,
                  { OR: [{ title: { contains: q } }, { topicTag: { contains: q } }] },
                ],
              }
            : visibleMaterialsWhere,
          orderBy: { createdAt: "desc" },
          take: filteredTake,
          select: { id: true, title: true, topicTag: true },
        }),
        studentCtx.isIeltsStudent
          ? prisma.ieltsTest.findMany({
              where: isAsciiQuery
                ? { AND: [visibleIeltsWhere, { title: { contains: q } }] }
                : visibleIeltsWhere,
              orderBy: { createdAt: "desc" },
              take: filteredTake,
              select: { id: true, title: true, module: true },
            })
          : Promise.resolve([]),
      ]);

      const decks = rawDecks
        .filter((d) =>
          matchesSearch(
            qNorm,
            d.title,
            d.topicTag,
            localizeAutoDeckTitle(d.title, "en"),
            localizeAutoDeckTitle(d.title, "vi"),
            localizeAutoDeckTopic(d.topicTag, "en"),
            localizeAutoDeckTopic(d.topicTag, "vi"),
          ),
        )
        .slice(0, 5);

      const assignments = rawAssignments
        .filter(
          (a) =>
            canStudentAccessExerciseByAudience(user, a.exercise, studentCtx) &&
            matchesSearch(qNorm, a.title),
        )
        .slice(0, 5);

      const materials = rawMaterials
        .filter((m) => matchesSearch(qNorm, m.title, m.topicTag))
        .slice(0, 5);

      const ieltsTests = rawIeltsTests
        .filter((it) => matchesSearch(qNorm, it.title))
        .slice(0, 5);

      return NextResponse.json(
        {
          students: [],
          classrooms: [],
          decks: decks.map((d) => ({
            id: d.id,
            title: localizeAutoDeckTitle(d.title, locale),
            subtitle: localizeAutoDeckTopic(d.topicTag, locale),
            href: `/vocab/${d.id}`,
          })),
          exercises: assignments.map((a) => {
            const sub = a.submissions[0];
            const viewSub = sub && ["SUBMITTED", "IN_REVIEW", "GRADED"].includes(sub.status);
            return {
              id: a.id,
              title: a.title,
              subtitle: a.classroom?.title ?? localizeExerciseSkill(a.exercise.skill, t),
              href: viewSub
                ? `/submissions/${sub.id}`
                : `/exercises/${a.exerciseId}/submit?assignmentId=${a.id}`,
            };
          }),
          materials: materials.map((m) => ({
            id: m.id,
            title: m.title,
            subtitle: m.topicTag,
            href: `/materials?q=${encodeURIComponent(m.title)}`,
          })),
          ieltsTests: ieltsTests.map((it) => ({
            id: it.id,
            title: it.title,
            subtitle:
              it.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule,
            href: `/ielts/${it.id}`,
          })),
        },
        { headers: SEARCH_CACHE_HEADERS },
      );
    }

    const [settings, { locale, t }, taughtClassroomIds] = await Promise.all([
      getSiteSettings(),
      getServerMessages(),
      user.role === "TEACHER"
        ? prisma.classroom
            .findMany({
              where: { teacherId: user.id, isArchived: false },
              select: { id: true },
            })
            .then((rows) => rows.map((c) => c.id))
        : Promise.resolve([] as string[]),
    ]);
    const taughtMemberIds =
      user.role === "TEACHER"
        ? await getTeacherClassroomMemberIds(user.id, taughtClassroomIds)
        : [];
    const vocabEnabled = user.role === "ADMIN" || settings.enableVocabSection;
    const visibleMaterialsWhere = buildVisibleMaterialsWhere(user, null, taughtClassroomIds);
    const visibleIeltsWhere = buildVisibleIeltsTestsWhere(user, null);

    const [rawStudents, rawClassrooms, rawDecks, rawExercises, rawMaterials, rawIeltsTests] =
      await Promise.all([
        prisma.user.findMany({
          where: {
            AND: [
              { role: "STUDENT", isActive: true },
              ...(user.role === "TEACHER"
                ? [
                    taughtMemberIds.length > 0
                      ? { OR: [{ assignedTeacherId: user.id }, { id: { in: taughtMemberIds } }] }
                      : { assignedTeacherId: user.id },
                  ]
                : []),
              ...(isAsciiQuery
                ? [{ OR: [{ name: { contains: q } }, { email: { contains: q } }] }]
                : []),
            ],
          },
          orderBy: { name: "asc" },
          take: isAsciiQuery ? ASCII_FETCH_LIMIT : STUDENT_FETCH_LIMIT,
          select: { id: true, name: true, email: true },
        }),
        prisma.classroom.findMany({
          where: {
            isArchived: false,
            ...(user.role === "TEACHER" ? { teacherId: user.id } : {}),
            ...(isAsciiQuery
              ? { OR: [{ title: { contains: q } }, { joinCode: { contains: q } }] }
              : {}),
          },
          orderBy: { title: "asc" },
          take: filteredTake,
          select: { id: true, title: true, levelLabel: true, joinCode: true },
        }),
        vocabEnabled
          ? prisma.vocabDeck.findMany({
              where: buildVisibleVocabDecksWhere(user, null),
              orderBy: { updatedAt: "desc" },
              take: FETCH_LIMIT,
              select: { id: true, title: true, topicTag: true },
            })
          : Promise.resolve([]),
        prisma.exercise.findMany({
          where: {
            ...(user.role === "TEACHER" ? { authorId: user.id } : {}),
            ...(isAsciiQuery ? { title: { contains: q } } : {}),
          },
          orderBy: { updatedAt: "desc" },
          take: filteredTake,
          select: { id: true, title: true, skill: true },
        }),
        prisma.learningMaterial.findMany({
          where: isAsciiQuery
            ? {
                AND: [
                  visibleMaterialsWhere,
                  { OR: [{ title: { contains: q } }, { topicTag: { contains: q } }] },
                ],
              }
            : visibleMaterialsWhere,
          orderBy: { createdAt: "desc" },
          take: filteredTake,
          select: { id: true, title: true, topicTag: true },
        }),
        prisma.ieltsTest.findMany({
          where: isAsciiQuery
            ? { AND: [visibleIeltsWhere, { title: { contains: q } }] }
            : visibleIeltsWhere,
          orderBy: { createdAt: "desc" },
          take: filteredTake,
          select: { id: true, title: true, module: true },
        }),
      ]);

    const students = rawStudents
      .filter((s) => matchesSearch(qNorm, s.name, s.email))
      .slice(0, 6);

    const classrooms = rawClassrooms
      .filter((c) => matchesSearch(qNorm, c.title, c.joinCode))
      .slice(0, 5);

    const decks = rawDecks
      .filter((d) =>
        matchesSearch(
          qNorm,
          d.title,
          d.topicTag,
          localizeAutoDeckTitle(d.title, "en"),
          localizeAutoDeckTitle(d.title, "vi"),
          localizeAutoDeckTopic(d.topicTag, "en"),
          localizeAutoDeckTopic(d.topicTag, "vi"),
        ),
      )
      .slice(0, 5);

    const exercises = rawExercises
      .filter((e) => matchesSearch(qNorm, e.title))
      .slice(0, 5);

    const materials = rawMaterials
      .filter((m) => matchesSearch(qNorm, m.title, m.topicTag))
      .slice(0, 5);

    const ieltsTests = rawIeltsTests
      .filter((it) => matchesSearch(qNorm, it.title))
      .slice(0, 5);

    return NextResponse.json(
      {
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
          title: localizeAutoDeckTitle(d.title, locale),
          subtitle: localizeAutoDeckTopic(d.topicTag, locale),
          href: `/vocab/${d.id}`,
        })),
        exercises: exercises.map((e) => ({
          id: e.id,
          title: e.title,
          subtitle: localizeExerciseSkill(e.skill, t),
          href: `/exercises/${e.id}/edit`,
        })),
        materials: materials.map((m) => ({
          id: m.id,
          title: m.title,
          subtitle: m.topicTag,
          href: `/materials?q=${encodeURIComponent(m.title)}`,
        })),
        ieltsTests: ieltsTests.map((it) => ({
          id: it.id,
          title: it.title,
          subtitle:
            it.module === "ACADEMIC" ? t.ielts.academicModule : t.ielts.generalModule,
          href: `/ielts/${it.id}`,
        })),
      },
      { headers: SEARCH_CACHE_HEADERS },
    );
  } catch (error) {
    return handleApiError(error);
  }
}
