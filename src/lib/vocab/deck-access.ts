export type DeckVisibility =
  | "PRIVATE"
  | "CLASSROOM"
  | "DIRECT_STUDENT"
  | "PUBLIC_TEMPLATE"
  | "IELTS_STUDENTS"
  | "COMMUNICATION_STUDENTS";

export const DECK_VISIBILITIES: readonly DeckVisibility[] = [
  "PRIVATE",
  "CLASSROOM",
  "DIRECT_STUDENT",
  "PUBLIC_TEMPLATE",
  "IELTS_STUDENTS",
  "COMMUNICATION_STUDENTS",
] as const;

export function normalizeDeckVisibility(raw: string | null | undefined): DeckVisibility {
  const upper = String(raw ?? "PRIVATE").toUpperCase();
  if (upper === "ALL" || upper === "PUBLIC_TEMPLATE") return "PUBLIC_TEMPLATE";
  if (upper === "GENERAL_STUDENTS" || upper === "COMMUNICATION_STUDENTS") {
    return "COMMUNICATION_STUDENTS";
  }
  if (upper === "IELTS_STUDENTS") return "IELTS_STUDENTS";
  if (upper === "CLASSROOM") return "CLASSROOM";
  if (upper === "DIRECT_STUDENT") return "DIRECT_STUDENT";
  return "PRIVATE";
}

export function resolveDeckVisibility(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  visibility: DeckVisibility | "GENERAL_STUDENTS" | "ALL";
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
  const normalized = normalizeDeckVisibility(params.visibility);

  if (params.role === "STUDENT") {
    if (normalized !== "PRIVATE") {
      return {
        ok: false,
        status: 403,
        error: "Students can only manage private vocabulary decks.",
      };
    }
    return { ok: true, visibility: "PRIVATE", classroomId: null, targetStudentId: null };
  }

  if (normalized === "CLASSROOM") {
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

  if (normalized === "DIRECT_STUDENT") {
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

  return { ok: true, visibility: normalized, classroomId: null, targetStudentId: null };
}

export function canViewVocabDeck(params: {
  role: "ADMIN" | "TEACHER" | "STUDENT";
  userId: string;
  deckAuthorId: string;
  deckAuthorRole?: "ADMIN" | "TEACHER" | "STUDENT";
  teachesDeckAuthor?: boolean;
  visibility: string;
  isClassroomMember: boolean;
  isClassroomTeacher?: boolean;
  isIeltsStudent?: boolean;
  targetStudentId?: string | null;
}): boolean {
  if (params.role === "ADMIN" || params.deckAuthorId === params.userId) return true;
  if (params.deckAuthorRole === "STUDENT") {
    return params.role === "TEACHER" && Boolean(params.teachesDeckAuthor);
  }
  const vis = normalizeDeckVisibility(params.visibility);
  if (vis === "PRIVATE") return false;
  if (params.role === "TEACHER") return true;
  if (vis === "PUBLIC_TEMPLATE") return true;
  if (vis === "CLASSROOM" && params.isClassroomMember) {
    return true;
  }
  if (vis === "IELTS_STUDENTS") {
    return Boolean(params.isIeltsStudent);
  }
  if (vis === "COMMUNICATION_STUDENTS") {
    return params.isIeltsStudent === false;
  }
  if (vis === "DIRECT_STUDENT" && params.targetStudentId === params.userId) return true;
  return false;
}
