import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  buildClassroomVocabDeckWhere,
  computeClassroomVocabSummary,
  computeDeckStudentProgress,
} from "../../src/lib/vocab/teacher-progress";

describe("computeDeckStudentProgress", () => {
  const now = new Date("2026-12-28T12:00:00Z");
  const students = [
    { id: "s1", name: "Minh", email: "minh@test.local", avatarColor: "#1D4E89" },
    { id: "s2", name: "Elena", email: "elena@test.local", avatarColor: "#0E7490" },
  ];
  const cards = [
    { id: "c1", term: "mitigate", partOfSpeech: "verb" },
    { id: "c2", term: "ubiquitous", partOfSpeech: "adjective" },
    { id: "c3", term: "resilient", partOfSpeech: "adjective" },
  ];

  it("computes mastered, due, 7d reviews, best scores, and most missed words", () => {
    const result = computeDeckStudentProgress({
      totalCards: 3,
      students,
      cards,
      now,
      progressRows: [
        {
          userId: "s1",
          cardId: "c1",
          reps: 4,
          dueAt: new Date("2027-01-20T00:00:00Z"),
          lastReviewAt: new Date("2026-12-28T10:00:00Z"),
          isMastered: true,
        },
        {
          userId: "s1",
          cardId: "c2",
          reps: 2,
          dueAt: new Date("2026-12-27T00:00:00Z"),
          lastReviewAt: new Date("2026-12-26T10:00:00Z"),
          isMastered: false,
        },
      ],
      reviewLogs: [
        { userId: "s1", cardId: "c1", rating: 3, reviewedAt: new Date("2026-12-28T10:00:00Z") },
        { userId: "s1", cardId: "c2", rating: 1, reviewedAt: new Date("2026-12-27T10:00:00Z") },
        { userId: "s1", cardId: "c2", rating: 3, reviewedAt: new Date("2026-12-27T10:05:00Z") },
        { userId: "s1", cardId: "c2", rating: 1, reviewedAt: new Date("2026-12-10T10:00:00Z") },
      ],
      bestScores: [
        { userId: "s1", mode: "MATCH", bestMs: 14200, bestAccuracy: null },
        { userId: "s1", mode: "DICTATION", bestMs: null, bestAccuracy: 88.4 },
      ],
    });

    expect(result.rows[0].studentId).toBe("s1");
    expect(result.rows[0].masteredCount).toBe(1);
    expect(result.rows[0].studiedCount).toBe(2);
    // 1 unseen card (c3) + 1 due card (c2) = 2
    expect(result.rows[0].dueCount).toBe(2);
    // 3 reviews within last 7 days
    expect(result.rows[0].reviews7d).toBe(3);
    expect(result.rows[0].bestMatchMs).toBe(14200);
    expect(result.rows[0].bestDictationAcc).toBe(88.4);

    // s2 hasn't studied yet
    expect(result.rows[1].studentId).toBe("s2");
    expect(result.rows[1].dueCount).toBe(3);
    expect(result.rows[1].lastStudiedAt).toBeNull();

    // Only c2 had misses (2 out of 3 reviews = 67%)
    expect(result.mostMissedWords).toHaveLength(1);
    expect(result.mostMissedWords[0]).toMatchObject({
      cardId: "c2",
      term: "ubiquitous",
      totalReviews: 3,
      missedCount: 2,
      missRatePct: 67,
    });
  });

  it("caps due count to today's newCardsPerDay quota, excludes reps<2 legacy mastery, and uses best-score timestamps", () => {
    const startOfToday = new Date("2027-01-02T00:00:00Z");
    const laterToday = new Date("2027-01-02T15:00:00Z");
    const result = computeDeckStudentProgress({
      totalCards: 163,
      newCardsPerDay: 20,
      startOfToday,
      now: laterToday,
      students,
      cards,
      progressRows: [
        // 15 newly studied cards today (not due yet), 1 legacy reps=1 isMastered=true
        ...Array.from({ length: 15 }, (_, idx) => ({
          userId: "s1",
          cardId: `card-${idx}`,
          reps: 1,
          dueAt: new Date("2027-02-20T00:00:00Z"),
          lastReviewAt: new Date("2027-01-02T10:00:00Z"),
          isMastered: idx === 0,
        })),
      ],
      reviewLogs: Array.from({ length: 15 }, (_, idx) => ({
        userId: "s1",
        cardId: `card-${idx}`,
        rating: idx === 0 ? 4 : 3,
        reviewedAt: new Date("2027-01-02T10:00:00Z"),
        previousProgressJson: "null",
      })),
      bestScores: [
        {
          userId: "s2",
          mode: "MATCH",
          bestMs: 42500,
          bestAccuracy: null,
          updatedAt: new Date("2027-01-02T14:30:00Z"),
        },
      ],
    });

    const s1 = result.rows.find((r) => r.studentId === "s1")!;
    const s2 = result.rows.find((r) => r.studentId === "s2")!;

    // s1 studied 15 new cards today out of 20 daily cap -> 5 left due today (not 148)
    expect(s1.studiedCount).toBe(15);
    expect(s1.masteredCount).toBe(0);
    expect(s1.dueCount).toBe(5);

    // s2 hasn't done SRS reviews yet -> 20 new cards due today, and Match updatedAt populates lastStudiedAt
    expect(s2.dueCount).toBe(20);
    expect(s2.bestMatchMs).toBe(42500);
    expect(s2.lastStudiedAt).toBe("2027-01-02T14:30:00.000Z");
  });
});

describe("computeClassroomVocabSummary", () => {
  const now = new Date("2026-12-28T12:00:00Z");

  it("aggregates mastered cards, 7d reviews, streak, and active learner totals", () => {
    const summary = computeClassroomVocabSummary({
      studentIds: ["s1", "s2"],
      now,
      progressRows: [
        { userId: "s1", reps: 3, isMastered: true, lastReviewAt: new Date("2026-12-28T09:00:00Z") },
        { userId: "s1", reps: 2, isMastered: true, lastReviewAt: new Date("2026-12-27T09:00:00Z") },
        { userId: "s2", reps: 1, isMastered: false, lastReviewAt: new Date("2026-12-01T09:00:00Z") },
      ],
      reviewLogs: [
        { userId: "s1", reviewedAt: new Date("2026-12-28T09:00:00Z") },
        { userId: "s1", reviewedAt: new Date("2026-12-27T09:00:00Z") },
        { userId: "s1", reviewedAt: new Date("2026-12-26T09:00:00Z") },
        { userId: "s2", reviewedAt: new Date("2026-12-01T09:00:00Z") },
      ],
    });

    expect(summary.byStudent.get("s1")).toMatchObject({
      masteredCards: 2,
      studiedCards: 2,
      reviews7d: 3,
      currentStreak: 3,
    });
    expect(summary.byStudent.get("s2")).toMatchObject({
      masteredCards: 0,
      studiedCards: 1,
      reviews7d: 0,
      currentStreak: 0,
    });
    expect(summary.totals).toEqual({
      totalMastered: 2,
      totalReviews7d: 3,
      activeStudents7d: 1,
      avgMasteredPerStudent: 1,
    });
  });
});

describe("buildClassroomVocabDeckWhere", () => {
  it("covers IELTS class scopes, shared templates, direct student decks, and student-owned decks", () => {
    const where = buildClassroomVocabDeckWhere({
      classroomId: "cls-ielts",
      isIeltsClass: true,
      studentIds: ["s1", "s2"],
    });
    expect(where).toEqual({
      OR: [
        {
          author: { role: { not: "STUDENT" } },
          OR: [
            { classroomId: "cls-ielts", visibility: { not: "PRIVATE" } },
            { visibility: { in: ["PUBLIC_TEMPLATE", "ALL"] } },
            { visibility: "IELTS_STUDENTS" },
            { visibility: "DIRECT_STUDENT", targetStudentId: { in: ["s1", "s2"] } },
          ],
        },
        { authorId: { in: ["s1", "s2"] } },
      ],
    });
  });

  it("covers Communication and legacy General scopes for non-IELTS classes and omits empty student branches", () => {
    const where = buildClassroomVocabDeckWhere({
      classroomIds: ["cls-1", "cls-2"],
      isIeltsClass: false,
      studentIds: [],
    });
    expect(where).toEqual({
      OR: [
        {
          author: { role: { not: "STUDENT" } },
          OR: [
            { classroomId: { in: ["cls-1", "cls-2"] }, visibility: { not: "PRIVATE" } },
            { visibility: { in: ["PUBLIC_TEMPLATE", "ALL"] } },
            { visibility: { in: ["COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"] } },
          ],
        },
      ],
    });
  });
});
