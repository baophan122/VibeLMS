export type DeckVisibility = "PRIVATE" | "CLASSROOM" | "GENERAL_STUDENTS" | "PUBLIC_TEMPLATE";

export function resolveDeckVisibility(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  visibility: DeckVisibility;
  classroomId?: string | null;
}):
  | { ok: true; visibility: DeckVisibility; classroomId: string | null }
  | { ok: false; status: number; error: string } {
  if (params.role === "STUDENT") {
    if (params.visibility !== "PRIVATE") {
      return {
        ok: false,
        status: 403,
        error: "Students can only manage private vocabulary decks.",
      };
    }
    return { ok: true, visibility: "PRIVATE", classroomId: null };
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
    return { ok: true, visibility: "CLASSROOM", classroomId: cid };
  }

  return { ok: true, visibility: params.visibility, classroomId: null };
}

export function canViewVocabDeck(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  userId: string;
  deckAuthorId: string;
  visibility: string;
  isClassroomMember: boolean;
  isClassroomTeacher?: boolean;
  isAssignedGeneralStudent?: boolean;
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
  return false;
}
