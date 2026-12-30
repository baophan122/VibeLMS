export type DeckVisibility =
  | "PRIVATE"
  | "CLASSROOM"
  | "GENERAL_STUDENTS"
  | "DIRECT_STUDENT"
  | "PUBLIC_TEMPLATE";

export function resolveDeckVisibility(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  visibility: DeckVisibility;
  classroomId?: string | null;
  targetStudentId?: string | null;
}):
  | {
      ok: true;
      visibility: DeckVisibility;
      classroomId: string | null;
      targetStudentId: string | null;
    }
  | { ok: false; status: number; error: string } {
  if (params.role === "STUDENT") {
    if (params.visibility !== "PRIVATE") {
      return {
        ok: false,
        status: 403,
        error: "Students can only manage private vocabulary decks.",
      };
    }
    return { ok: true, visibility: "PRIVATE", classroomId: null, targetStudentId: null };
  }

  if (params.visibility === "CLASSROOM") {
    const cid = params.classroomId?.trim() || null;
    if (!cid) {
      return {
        ok: false,
        status: 400,
        error: "Please select a classroom for classroom-shared decks.",
      };
    }
    return { ok: true, visibility: "CLASSROOM", classroomId: cid, targetStudentId: null };
  }

  if (params.visibility === "DIRECT_STUDENT") {
    const sid = params.targetStudentId?.trim() || null;
    if (!sid) {
      return {
        ok: false,
        status: 400,
        error: "Please select a student for personal vocabulary decks.",
      };
    }
    return { ok: true, visibility: "DIRECT_STUDENT", classroomId: null, targetStudentId: sid };
  }

  return { ok: true, visibility: params.visibility, classroomId: null, targetStudentId: null };
}

export function canViewVocabDeck(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  userId: string;
  deckAuthorId: string;
  visibility: string;
  isClassroomMember: boolean;
  isClassroomTeacher?: boolean;
  isAssignedGeneralStudent?: boolean;
  targetStudentId?: string | null;
}): boolean {
  if (params.role === "ADMIN" || params.deckAuthorId === params.userId) return true;
  if (params.visibility === "PUBLIC_TEMPLATE") return true;
  if (
    params.visibility === "CLASSROOM" &&
    (params.isClassroomMember || params.isClassroomTeacher)
  ) {
    return true;
  }
  if (params.visibility === "GENERAL_STUDENTS" && params.isAssignedGeneralStudent) return true;
  if (params.visibility === "DIRECT_STUDENT" && params.targetStudentId === params.userId) return true;
  return false;
}
