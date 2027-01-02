import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { canViewVocabDeck, resolveDeckVisibility } from "@/lib/vocab/deck-access";
import { buildVisibleVocabDecksWhere, userCanViewVocabDeck } from "@/lib/auth/student-category";

describe("vocab deck access & visibility", () => {
  it("restricts students to private decks without classrooms", () => {
    expect(
      resolveDeckVisibility({ role: "STUDENT", visibility: "PRIVATE", classroomId: "c1" }),
    ).toEqual({ ok: true, visibility: "PRIVATE", classroomId: null, targetStudentId: null });

    expect(
      resolveDeckVisibility({ role: "STUDENT", visibility: "CLASSROOM", classroomId: "c1" }),
    ).toMatchObject({ ok: false, status: 403 });

    expect(
      resolveDeckVisibility({ role: "STUDENT", visibility: "DIRECT_STUDENT", targetStudentId: "s1" }),
    ).toMatchObject({ ok: false, status: 403 });

    expect(
      resolveDeckVisibility({ role: "STUDENT", visibility: "PUBLIC_TEMPLATE" }),
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("requires classroomId for CLASSROOM and targetStudentId for DIRECT_STUDENT decks", () => {
    expect(
      resolveDeckVisibility({ role: "TEACHER", visibility: "CLASSROOM", classroomId: null }),
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      resolveDeckVisibility({ role: "TEACHER", visibility: "CLASSROOM", classroomId: "cls_1" }),
    ).toEqual({ ok: true, visibility: "CLASSROOM", classroomId: "cls_1", targetStudentId: null });

    expect(
      resolveDeckVisibility({ role: "TEACHER", visibility: "DIRECT_STUDENT", targetStudentId: null }),
    ).toMatchObject({ ok: false, status: 400 });

    expect(
      resolveDeckVisibility({ role: "TEACHER", visibility: "DIRECT_STUDENT", targetStudentId: "stu_1" }),
    ).toEqual({ ok: true, visibility: "DIRECT_STUDENT", classroomId: null, targetStudentId: "stu_1" });

    expect(
      resolveDeckVisibility({ role: "ADMIN", visibility: "PUBLIC_TEMPLATE", classroomId: "cls_1" }),
    ).toEqual({ ok: true, visibility: "PUBLIC_TEMPLATE", classroomId: null, targetStudentId: null });

    expect(
      resolveDeckVisibility({ role: "TEACHER", visibility: "IELTS_STUDENTS", classroomId: "cls_1" }),
    ).toEqual({ ok: true, visibility: "IELTS_STUDENTS", classroomId: null, targetStudentId: null });

    expect(
      resolveDeckVisibility({
        role: "TEACHER",
        visibility: "COMMUNICATION_STUDENTS",
        classroomId: "cls_1",
      }),
    ).toEqual({
      ok: true,
      visibility: "COMMUNICATION_STUDENTS",
      classroomId: null,
      targetStudentId: null,
    });

    // Legacy GENERAL_STUDENTS normalizes cleanly to COMMUNICATION_STUDENTS
    expect(
      resolveDeckVisibility({ role: "TEACHER", visibility: "GENERAL_STUDENTS", classroomId: "cls_1" }),
    ).toEqual({
      ok: true,
      visibility: "COMMUNICATION_STUDENTS",
      classroomId: null,
      targetStudentId: null,
    });
  });

  it("enforces classroom, direct-student, IELTS-student, and Communication-student deck visibility", () => {
    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "DIRECT_STUDENT",
        isClassroomMember: false,
        targetStudentId: "s1",
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s2",
        deckAuthorId: "t1",
        visibility: "DIRECT_STUDENT",
        isClassroomMember: false,
        targetStudentId: "s1",
      }),
    ).toBe(false);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "IELTS_STUDENTS",
        isClassroomMember: false,
        isIeltsStudent: true,
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "IELTS_STUDENTS",
        isClassroomMember: false,
        isIeltsStudent: false,
      }),
    ).toBe(false);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "COMMUNICATION_STUDENTS",
        isClassroomMember: false,
        isIeltsStudent: false,
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "COMMUNICATION_STUDENTS",
        isClassroomMember: false,
        isIeltsStudent: true,
      }),
    ).toBe(false);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "GENERAL_STUDENTS",
        isClassroomMember: false,
        isIeltsStudent: false,
      }),
    ).toBe(true);
    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "CLASSROOM",
        isClassroomMember: false,
      }),
    ).toBe(false);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "CLASSROOM",
        isClassroomMember: true,
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "t1",
        visibility: "PUBLIC_TEMPLATE",
        isClassroomMember: false,
      }),
    ).toBe(true);

    // All teachers can view any non-private deck regardless of audience
    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t2",
        deckAuthorId: "a1",
        visibility: "CLASSROOM",
        isClassroomMember: false,
        isClassroomTeacher: true,
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t2",
        deckAuthorId: "a1",
        visibility: "CLASSROOM",
        isClassroomMember: false,
        isClassroomTeacher: false,
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t2",
        deckAuthorId: "t1",
        visibility: "DIRECT_STUDENT",
        isClassroomMember: false,
        targetStudentId: "s1",
      }),
    ).toBe(true);

    // Private decks stay invisible to non-owner teachers, visible to owner and Admin
    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t2",
        deckAuthorId: "t1",
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(false);

    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t1",
        deckAuthorId: "t1",
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(true);

    expect(
      canViewVocabDeck({
        role: "ADMIN",
        userId: "a1",
        deckAuthorId: "t1",
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(true);

    expect(buildVisibleVocabDecksWhere({ id: "t2", role: "TEACHER" }, null)).toEqual({
      OR: [
        { authorId: "t2" },
        {
          visibility: { not: "PRIVATE" },
          author: { role: { not: "STUDENT" } },
        },
        {
          author: {
            role: "STUDENT",
            OR: [
              { assignedTeacherId: "t2" },
              {
                memberships: {
                  some: { classroom: { teacherId: "t2", isArchived: false } },
                },
              },
            ],
          },
        },
      ],
    });
    expect(buildVisibleVocabDecksWhere({ id: "a1", role: "ADMIN" }, null)).toEqual({});
    expect(
      buildVisibleVocabDecksWhere(
        { id: "s1", role: "STUDENT" },
        {
          assignedTeacherId: "t1",
          assignedTeacherName: "T1",
          classroomId: "cls_1",
          classroomTitle: "Class 1",
          enrolledInIeltsClass: true,
          ieltsAccessEnabled: true,
          isOneOnOneStudent: false,
          isIeltsStudent: true,
          classroomIds: ["cls_1"],
        },
      ),
    ).toEqual({
      OR: [
        { authorId: "s1" },
        {
          author: { role: { not: "STUDENT" } },
          OR: [
            { visibility: { in: ["PUBLIC_TEMPLATE", "ALL"] } },
            { visibility: "DIRECT_STUDENT", targetStudentId: "s1" },
            { visibility: "CLASSROOM", classroomId: { in: ["cls_1"] } },
            { visibility: "IELTS_STUDENTS" },
          ],
        },
      ],
    });
  });

  it("restricts student-created decks to the student owner, their teacher(s), and admins — never other students", () => {
    // Student owner can view their own deck
    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s1",
        deckAuthorId: "s1",
        deckAuthorRole: "STUDENT",
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(true);

    // Student's teacher can view the student's deck
    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t1",
        deckAuthorId: "s1",
        deckAuthorRole: "STUDENT",
        teachesDeckAuthor: true,
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(true);

    // Unrelated teacher cannot view another teacher's student's deck
    expect(
      canViewVocabDeck({
        role: "TEACHER",
        userId: "t2",
        deckAuthorId: "s1",
        deckAuthorRole: "STUDENT",
        teachesDeckAuthor: false,
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(false);

    // Another student can NEVER view a student-created deck (even if visibility were non-PRIVATE)
    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s2",
        deckAuthorId: "s1",
        deckAuthorRole: "STUDENT",
        visibility: "PRIVATE",
        isClassroomMember: true,
      }),
    ).toBe(false);
    expect(
      canViewVocabDeck({
        role: "STUDENT",
        userId: "s2",
        deckAuthorId: "s1",
        deckAuthorRole: "STUDENT",
        visibility: "PUBLIC_TEMPLATE",
        isClassroomMember: true,
      }),
    ).toBe(false);

    // Admin retains full visibility
    expect(
      canViewVocabDeck({
        role: "ADMIN",
        userId: "a1",
        deckAuthorId: "s1",
        deckAuthorRole: "STUDENT",
        visibility: "PRIVATE",
        isClassroomMember: false,
      }),
    ).toBe(true);
  });

  it("evaluates userCanViewVocabDeck using preloaded deck.author without DB lookups", async () => {
    const studentAuthoredDeck = {
      authorId: "s1",
      visibility: "PRIVATE",
      classroomId: null,
      targetStudentId: null,
      author: {
        role: "STUDENT",
        assignedTeacherId: "t1",
        memberships: [{ classroom: { teacherId: "t2" } }],
      },
    };
    const staffSharedDeck = {
      authorId: "t1",
      visibility: "PUBLIC_TEMPLATE",
      classroomId: null,
      targetStudentId: null,
      author: {
        role: "TEACHER",
        assignedTeacherId: null,
        memberships: [],
      },
    };

    expect(await userCanViewVocabDeck({ id: "t1", role: "TEACHER" }, studentAuthoredDeck)).toBe(true);
    expect(await userCanViewVocabDeck({ id: "t2", role: "TEACHER" }, studentAuthoredDeck)).toBe(true);
    expect(await userCanViewVocabDeck({ id: "t3", role: "TEACHER" }, studentAuthoredDeck)).toBe(false);
    expect(await userCanViewVocabDeck({ id: "s2", role: "STUDENT" }, studentAuthoredDeck)).toBe(false);
    expect(await userCanViewVocabDeck({ id: "t3", role: "TEACHER" }, staffSharedDeck)).toBe(true);
    expect(await userCanViewVocabDeck({ id: "s2", role: "STUDENT" }, staffSharedDeck)).toBe(true);
  });
});
