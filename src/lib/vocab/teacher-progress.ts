import { prisma } from "@/lib/db";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { isVocabProgressMastered } from "./fsrs7";
import { computeStudyStreaks, getVocabLogLookbackDate } from "./streak";

export interface TeacherProgressStudent {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarFileId?: string | null;
}

export interface DeckProgressRecord {
  userId: string;
  cardId: string;
  reps: number;
  dueAt: Date;
  lastReviewAt: Date | null;
  isMastered: boolean;
}

export interface DeckReviewRecord {
  userId: string;
  cardId: string;
  rating: number;
  reviewedAt: Date;
  previousProgressJson?: string | null;
}

export interface DeckBestScoreRecord {
  userId: string;
  mode: string;
  bestMs: number | null;
  bestAccuracy: number | null;
  updatedAt?: Date | null;
}

export interface DeckCardRef {
  id: string;
  term: string;
  partOfSpeech: string | null;
}

export interface DeckStudentProgressRow {
  studentId: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarFileId?: string | null;
  studiedCount: number;
  masteredCount: number;
  dueCount: number;
  reviews7d: number;
  lastStudiedAt: string | null;
  bestMatchMs: number | null;
  bestDictationAcc: number | null;
}

export interface MissedWordRow {
  cardId: string;
  term: string;
  partOfSpeech: string | null;
  totalReviews: number;
  missedCount: number;
  missRatePct: number;
}

export interface ClassroomVocabStudentStats {
  masteredCards: number;
  studiedCards: number;
  reviews7d: number;
  currentStreak: number;
  lastStudiedAt: string | null;
}

const SEVEN_DAYS_MS = 7 * 24 * 3_600_000;

export function computeDeckStudentProgress(params: {
  totalCards: number;
  students: TeacherProgressStudent[];
  progressRows: DeckProgressRecord[];
  reviewLogs: DeckReviewRecord[];
  bestScores: DeckBestScoreRecord[];
  cards: DeckCardRef[];
  newCardsPerDay?: number;
  startOfToday?: Date;
  now?: Date;
}): { rows: DeckStudentProgressRow[]; mostMissedWords: MissedWordRow[] } {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const cutoff7d = nowMs - SEVEN_DAYS_MS;
  const startOfTodayMs =
    params.startOfToday?.getTime() ??
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const studentIdSet = new Set(params.students.map((s) => s.id));

  const progressByUser = new Map<string, DeckProgressRecord[]>();
  for (const p of params.progressRows) {
    if (!studentIdSet.has(p.userId)) continue;
    const list = progressByUser.get(p.userId) ?? [];
    list.push(p);
    progressByUser.set(p.userId, list);
  }

  const logsByUser = new Map<string, DeckReviewRecord[]>();
  const cardMissMap = new Map<string, { total: number; missed: number }>();
  for (const log of params.reviewLogs) {
    if (!studentIdSet.has(log.userId)) continue;
    const list = logsByUser.get(log.userId) ?? [];
    list.push(log);
    logsByUser.set(log.userId, list);

    const agg = cardMissMap.get(log.cardId) ?? { total: 0, missed: 0 };
    agg.total += 1;
    if (log.rating === 1) agg.missed += 1;
    cardMissMap.set(log.cardId, agg);
  }

  const bestByUser = new Map<
    string,
    { matchMs: number | null; dictAcc: number | null; latestMs: number | null }
  >();
  for (const b of params.bestScores) {
    if (!studentIdSet.has(b.userId)) continue;
    const cur = bestByUser.get(b.userId) ?? { matchMs: null, dictAcc: null, latestMs: null };
    if (b.mode === "MATCH" && b.bestMs != null) {
      cur.matchMs = cur.matchMs == null ? b.bestMs : Math.min(cur.matchMs, b.bestMs);
    }
    if (b.mode === "DICTATION" && b.bestAccuracy != null) {
      cur.dictAcc = cur.dictAcc == null ? b.bestAccuracy : Math.max(cur.dictAcc, b.bestAccuracy);
    }
    if (b.updatedAt) {
      const ms = b.updatedAt.getTime();
      if (cur.latestMs == null || ms > cur.latestMs) cur.latestMs = ms;
    }
    bestByUser.set(b.userId, cur);
  }

  const rows: DeckStudentProgressRow[] = params.students.map((s) => {
    const pRows = progressByUser.get(s.id) ?? [];
    const uLogs = logsByUser.get(s.id) ?? [];
    const best = bestByUser.get(s.id) ?? { matchMs: null, dictAcc: null, latestMs: null };

    let studiedCount = 0;
    let masteredCount = 0;
    let dueExisting = 0;
    let latestMs: number | null = best.latestMs;

    for (const p of pRows) {
      if (p.reps > 0) {
        studiedCount += 1;
        if (isVocabProgressMastered(p)) masteredCount += 1;
        if (p.dueAt.getTime() <= nowMs) dueExisting += 1;
      }
      if (p.lastReviewAt) {
        const ms = p.lastReviewAt.getTime();
        if (latestMs == null || ms > latestMs) latestMs = ms;
      }
    }

    let reviews7d = 0;
    const newCardsToday = new Set<string>();
    for (const log of uLogs) {
      const ms = log.reviewedAt.getTime();
      if (ms >= cutoff7d) reviews7d += 1;
      if (ms >= startOfTodayMs && log.previousProgressJson === "null") {
        newCardsToday.add(log.cardId);
      }
      if (latestMs == null || ms > latestMs) latestMs = ms;
    }

    const unseen = Math.max(0, params.totalCards - studiedCount);
    const allottedNew =
      typeof params.newCardsPerDay === "number" && Number.isFinite(params.newCardsPerDay)
        ? Math.min(unseen, Math.max(0, Math.floor(params.newCardsPerDay) - newCardsToday.size))
        : unseen;
    return {
      studentId: s.id,
      name: s.name,
      email: s.email,
      avatarColor: s.avatarColor,
      avatarFileId: s.avatarFileId ?? null,
      studiedCount,
      masteredCount,
      dueCount: allottedNew + dueExisting,
      reviews7d,
      lastStudiedAt: latestMs != null ? new Date(latestMs).toISOString() : null,
      bestMatchMs: best.matchMs,
      bestDictationAcc: best.dictAcc,
    };
  });

  rows.sort(
    (a, b) =>
      b.masteredCount - a.masteredCount ||
      b.reviews7d - a.reviews7d ||
      b.studiedCount - a.studiedCount ||
      a.name.localeCompare(b.name),
  );

  const cardLookup = new Map(params.cards.map((c) => [c.id, c]));
  const mostMissedWords: MissedWordRow[] = [];
  for (const [cardId, stat] of cardMissMap.entries()) {
    if (stat.missed <= 0 || stat.total <= 0) continue;
    const card = cardLookup.get(cardId);
    if (!card) continue;
    mostMissedWords.push({
      cardId,
      term: card.term,
      partOfSpeech: card.partOfSpeech,
      totalReviews: stat.total,
      missedCount: stat.missed,
      missRatePct: Math.round((stat.missed / stat.total) * 100),
    });
  }
  mostMissedWords.sort(
    (a, b) => b.missRatePct - a.missRatePct || b.missedCount - a.missedCount || a.term.localeCompare(b.term),
  );

  return { rows, mostMissedWords: mostMissedWords.slice(0, 10) };
}

export function computeClassroomVocabSummary(params: {
  studentIds: string[];
  progressRows: Array<{ userId: string; reps: number; isMastered: boolean; lastReviewAt: Date | null }>;
  reviewLogs: Array<{ userId: string; reviewedAt: Date }>;
  now?: Date;
  timeZone?: string;
}): {
  byStudent: Map<string, ClassroomVocabStudentStats>;
  totals: {
    totalMastered: number;
    totalReviews7d: number;
    activeStudents7d: number;
    avgMasteredPerStudent: number;
  };
} {
  const now = params.now ?? new Date();
  const cutoff7d = now.getTime() - SEVEN_DAYS_MS;
  const studentSet = new Set(params.studentIds);

  const masteredMap = new Map<string, number>();
  const studiedMap = new Map<string, number>();
  const latestMap = new Map<string, number>();

  for (const p of params.progressRows) {
    if (!studentSet.has(p.userId)) continue;
    if (p.reps > 0) {
      studiedMap.set(p.userId, (studiedMap.get(p.userId) ?? 0) + 1);
      if (isVocabProgressMastered(p)) {
        masteredMap.set(p.userId, (masteredMap.get(p.userId) ?? 0) + 1);
      }
    }
    if (p.lastReviewAt) {
      const ms = p.lastReviewAt.getTime();
      const prev = latestMap.get(p.userId);
      if (prev == null || ms > prev) latestMap.set(p.userId, ms);
    }
  }

  const datesByUser = new Map<string, Date[]>();
  for (const log of params.reviewLogs) {
    if (!studentSet.has(log.userId)) continue;
    const list = datesByUser.get(log.userId) ?? [];
    list.push(log.reviewedAt);
    datesByUser.set(log.userId, list);
    const ms = log.reviewedAt.getTime();
    const prev = latestMap.get(log.userId);
    if (prev == null || ms > prev) latestMap.set(log.userId, ms);
  }

  const byStudent = new Map<string, ClassroomVocabStudentStats>();
  let totalMastered = 0;
  let totalReviews7d = 0;
  let activeStudents7d = 0;

  for (const id of params.studentIds) {
    const masteredCards = masteredMap.get(id) ?? 0;
    const studiedCards = studiedMap.get(id) ?? 0;
    const dates = datesByUser.get(id) ?? [];
    const reviews7d = dates.filter((d) => d.getTime() >= cutoff7d).length;
    const currentStreak = computeStudyStreaks(dates, now, 84, undefined, params.timeZone).currentStreak;
    const latestMs = latestMap.get(id);

    totalMastered += masteredCards;
    totalReviews7d += reviews7d;
    if (reviews7d > 0) activeStudents7d += 1;

    byStudent.set(id, {
      masteredCards,
      studiedCards,
      reviews7d,
      currentStreak,
      lastStudiedAt: latestMs != null ? new Date(latestMs).toISOString() : null,
    });
  }

  const avgMasteredPerStudent =
    params.studentIds.length > 0
      ? Number((totalMastered / params.studentIds.length).toFixed(1))
      : 0;

  return {
    byStudent,
    totals: { totalMastered, totalReviews7d, activeStudents7d, avgMasteredPerStudent },
  };
}

/**
 * Unified Prisma `where` clause for vocabulary decks relevant to a classroom or
 * teacher-scoped student profile, covering:
 * - classroom-assigned non-private decks
 * - shared staff templates (`PUBLIC_TEMPLATE`, `ALL`)
 * - track-scoped decks (`IELTS_STUDENTS` or `COMMUNICATION_STUDENTS` / legacy `GENERAL_STUDENTS`)
 * - `DIRECT_STUDENT` decks targeted to those students
 * - student-owned decks (`authorId: { in: studentIds }`, v5.7.4)
 */
export function buildClassroomVocabDeckWhere(params: {
  classroomId?: string | null;
  classroomIds?: string[];
  isIeltsClass: boolean;
  studentIds: string[];
}): Record<string, unknown> {
  const classIds = Array.from(
    new Set([
      ...(params.classroomId ? [params.classroomId] : []),
      ...(params.classroomIds ?? []),
    ]),
  );

  const sharedStaffBranches: Array<Record<string, unknown>> = [
    { visibility: { in: ["PUBLIC_TEMPLATE", "ALL"] } },
    params.isIeltsClass
      ? { visibility: "IELTS_STUDENTS" }
      : { visibility: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } },
  ];

  if (classIds.length === 1) {
    sharedStaffBranches.unshift({
      classroomId: classIds[0],
      visibility: { not: "PRIVATE" },
    });
  } else if (classIds.length > 1) {
    sharedStaffBranches.unshift({
      classroomId: { in: classIds },
      visibility: { not: "PRIVATE" },
    });
  }

  if (params.studentIds.length > 0) {
    sharedStaffBranches.push({
      visibility: "DIRECT_STUDENT",
      targetStudentId: { in: params.studentIds },
    });
  }

  const branches: Array<Record<string, unknown>> = [
    {
      author: { role: { not: "STUDENT" } },
      OR: sharedStaffBranches,
    },
  ];

  if (params.studentIds.length > 0) {
    branches.push({ authorId: { in: params.studentIds } });
  }

  return { OR: branches };
}

/**
 * Fetches and aggregates classroom vocabulary mastery, 7-day review velocity,
 * and study streaks using the unified v5.7.4+ vocabulary scope filter.
 */
export async function getClassroomVocabSummary(params: {
  classroomId: string;
  isIeltsClass: boolean;
  studentIds: string[];
  now?: Date;
  timeZone?: string;
}) {
  const { classroomId, isIeltsClass, studentIds, now, timeZone } = params;
  if (studentIds.length === 0) {
    return computeClassroomVocabSummary({
      studentIds: [],
      progressRows: [],
      reviewLogs: [],
      now,
      timeZone,
    });
  }

  const vocabDeckFilter = buildClassroomVocabDeckWhere({
    classroomId,
    isIeltsClass,
    studentIds,
  });

  const [progressRows, reviewLogs, resolvedTimeZone] = await Promise.all([
    prisma.vocabProgress.findMany({
      where: { userId: { in: studentIds }, card: { deck: vocabDeckFilter } },
      select: { userId: true, reps: true, isMastered: true, lastReviewAt: true },
    }),
    prisma.vocabReviewLog.findMany({
      where: {
        userId: { in: studentIds },
        deck: vocabDeckFilter,
        reviewedAt: { gte: getVocabLogLookbackDate(now) },
      },
      select: { userId: true, reviewedAt: true },
    }),
    timeZone ? Promise.resolve(timeZone) : getSiteSettings().then((s) => s.timezone),
  ]);

  return computeClassroomVocabSummary({
    studentIds,
    progressRows,
    reviewLogs,
    now,
    timeZone: resolvedTimeZone,
  });
}
