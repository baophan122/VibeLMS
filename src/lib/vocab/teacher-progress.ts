import { computeStudyStreaks } from "./streak";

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
}

export interface DeckBestScoreRecord {
  userId: string;
  mode: string;
  bestMs: number | null;
  bestAccuracy: number | null;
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
  now?: Date;
}): { rows: DeckStudentProgressRow[]; mostMissedWords: MissedWordRow[] } {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();
  const cutoff7d = nowMs - SEVEN_DAYS_MS;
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

  const bestByUser = new Map<string, { matchMs: number | null; dictAcc: number | null }>();
  for (const b of params.bestScores) {
    if (!studentIdSet.has(b.userId)) continue;
    const cur = bestByUser.get(b.userId) ?? { matchMs: null, dictAcc: null };
    if (b.mode === "MATCH" && b.bestMs != null) {
      cur.matchMs = cur.matchMs == null ? b.bestMs : Math.min(cur.matchMs, b.bestMs);
    }
    if (b.mode === "DICTATION" && b.bestAccuracy != null) {
      cur.dictAcc = cur.dictAcc == null ? b.bestAccuracy : Math.max(cur.dictAcc, b.bestAccuracy);
    }
    bestByUser.set(b.userId, cur);
  }

  const rows: DeckStudentProgressRow[] = params.students.map((s) => {
    const pRows = progressByUser.get(s.id) ?? [];
    const uLogs = logsByUser.get(s.id) ?? [];
    const best = bestByUser.get(s.id) ?? { matchMs: null, dictAcc: null };

    let studiedCount = 0;
    let masteredCount = 0;
    let dueExisting = 0;
    let latestMs: number | null = null;

    for (const p of pRows) {
      if (p.reps > 0) {
        studiedCount += 1;
        if (p.isMastered) masteredCount += 1;
        if (p.dueAt.getTime() <= nowMs) dueExisting += 1;
      }
      if (p.lastReviewAt) {
        const ms = p.lastReviewAt.getTime();
        if (latestMs == null || ms > latestMs) latestMs = ms;
      }
    }

    let reviews7d = 0;
    for (const log of uLogs) {
      const ms = log.reviewedAt.getTime();
      if (ms >= cutoff7d) reviews7d += 1;
      if (latestMs == null || ms > latestMs) latestMs = ms;
    }

    const unseen = Math.max(0, params.totalCards - studiedCount);
    return {
      studentId: s.id,
      name: s.name,
      email: s.email,
      avatarColor: s.avatarColor,
      avatarFileId: s.avatarFileId ?? null,
      studiedCount,
      masteredCount,
      dueCount: unseen + dueExisting,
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
      if (p.isMastered) {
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
    const currentStreak = computeStudyStreaks(dates, now, 84).currentStreak;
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
