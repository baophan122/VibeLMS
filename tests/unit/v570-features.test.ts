import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { computeSpeakingFluencyMetrics } from "@/lib/asr/speaking-metrics";
import { isTranscribableMediaAsset } from "@/lib/asr/access";
import {
  computeQuestionTypeBreakdown,
  formatQuestionTypeLabel,
  isObjectiveQuestionCorrect,
} from "@/lib/ielts/question-type-analytics";
import {
  buildAttachableSessionResourceWheres,
  serializeSessionResources,
} from "@/lib/classrooms/lesson-bundle";
import { measureDirectoryUsage, pruneCacheDirectory } from "@/lib/admin/storage-ops";

describe("v5.7.0 speaking fluency metrics", () => {
  it("computes WPM, steady pace, pauses, fillers, and lexical diversity from word timestamps", () => {
    const metrics = computeSpeakingFluencyMetrics(
      [
        {
          id: "seg-1",
          index: 0,
          start: 0,
          end: 8,
          text: "Um, I actually enjoy travelling, you know, to quiet coastal towns.",
          words: [
            { text: "Um,", start: 0.0, end: 0.3 },
            { text: "I", start: 0.4, end: 0.5 },
            { text: "actually", start: 0.55, end: 0.9 },
            { text: "enjoy", start: 1.0, end: 1.4 },
            { text: "travelling,", start: 1.45, end: 2.0 },
            // 1.5s long pause
            { text: "you", start: 3.5, end: 3.7 },
            { text: "know,", start: 3.75, end: 4.0 },
            { text: "to", start: 4.1, end: 4.25 },
            { text: "quiet", start: 4.3, end: 4.7 },
            { text: "coastal", start: 4.75, end: 5.2 },
            { text: "towns.", start: 5.25, end: 5.8 },
          ],
        },
      ],
      5.8,
    );

    expect(metrics.wordCount).toBe(11);
    expect(metrics.uniqueWordCount).toBe(11);
    expect(metrics.lexicalDiversityPct).toBe(100);
    expect(metrics.wordsPerMinute).toBe(114);
    expect(metrics.paceBand).toBe("steady");
    expect(metrics.longPauseCount).toBe(1);
    expect(metrics.longestPauseSec).toBe(1.5);
    expect(metrics.fillerCount).toBe(3); // um, actually, you know
    expect(metrics.fillerItems.map((f) => f.phrase)).toEqual(
      expect.arrayContaining(["um", "actually", "you know"]),
    );
  });

  it("handles empty segments safely without NaN", () => {
    const metrics = computeSpeakingFluencyMetrics([], null);
    expect(metrics.wordCount).toBe(0);
    expect(metrics.wordsPerMinute).toBeNull();
    expect(metrics.paceBand).toBeNull();
    expect(metrics.longPauseCount).toBe(0);
    expect(metrics.fillerCount).toBe(0);
  });

  it("recognizes SPEAKING_RECORDING as transcribable media", () => {
    expect(
      isTranscribableMediaAsset({ category: "SPEAKING_RECORDING", mimeType: "audio/webm" }),
    ).toBe(true);
    expect(
      isTranscribableMediaAsset({ category: "SPEAKING_RECORDING", mimeType: "application/octet-stream" }),
    ).toBe(true);
    expect(
      isTranscribableMediaAsset({ category: "DOCUMENT", mimeType: "application/pdf" }),
    ).toBe(false);
  });
});

describe("v5.7.0 IELTS question-type analytics", () => {
  it("groups objective questions weakest-first, respects teacher overrides, and excludes subjective types", () => {
    const stats = computeQuestionTypeBreakdown([
      { type: "TRUE_FALSE_NOT_GIVEN", skill: "READING", points: 1, autoIsCorrect: false, overrideScore: null },
      { type: "TRUE_FALSE_NOT_GIVEN", skill: "READING", points: 1, autoIsCorrect: false, overrideScore: 1 },
      { type: "TRUE_FALSE_NOT_GIVEN", skill: "READING", points: 1, autoIsCorrect: false, overrideScore: null },
      { type: "FILL_BLANK", skill: "LISTENING", points: 1, autoIsCorrect: true, overrideScore: null },
      { type: "FILL_BLANK", skill: "LISTENING", points: 1, autoIsCorrect: true, overrideScore: null },
      { type: "FREE_WRITING", skill: "WRITING", points: 9, autoIsCorrect: null, overrideScore: 7 },
      { type: "SPEAKING_AUDIO", skill: "SPEAKING", points: 9, autoIsCorrect: null, overrideScore: null },
    ]);

    expect(stats).toHaveLength(2);
    expect(stats[0]).toMatchObject({
      type: "TRUE_FALSE_NOT_GIVEN",
      total: 3,
      correct: 1,
      wrong: 2,
      accuracyPct: 33,
      skills: ["READING"],
    });
    expect(stats[1]).toMatchObject({
      type: "FILL_BLANK",
      total: 2,
      correct: 2,
      wrong: 0,
      accuracyPct: 100,
      skills: ["LISTENING"],
    });
  });

  it("evaluates overrides accurately and formats EN/VI labels", () => {
    expect(isObjectiveQuestionCorrect({ points: 2, autoIsCorrect: false, overrideScore: 2 })).toBe(true);
    expect(isObjectiveQuestionCorrect({ points: 2, autoIsCorrect: true, overrideScore: 1 })).toBe(false);
    expect(formatQuestionTypeLabel("MATCHING_HEADINGS", "en")).toBe("Matching Headings");
    expect(formatQuestionTypeLabel("MATCHING_HEADINGS", "vi")).toContain("tiêu đề");
  });
});

describe("v5.7.0 Lesson Bundle serialization", () => {
  it("serializes all 4 resource types and skips orphaned rows", () => {
    const items = serializeSessionResources([
      {
        id: "r1",
        resourceType: "MATERIAL",
        materialId: "m1",
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: null,
        material: { id: "m1", title: "Unit 4 Slides", kind: "DOCUMENT", fileAssetId: "f1" },
      },
      {
        id: "r2",
        resourceType: "VOCAB_DECK",
        materialId: null,
        vocabDeckId: "d1",
        exerciseId: null,
        ieltsTestId: null,
        vocabDeck: { id: "d1", title: "Travel Idioms", topicTag: "Communication" },
      },
      {
        id: "r3",
        resourceType: "EXERCISE",
        materialId: null,
        vocabDeckId: null,
        exerciseId: "e1",
        ieltsTestId: null,
        exercise: { id: "e1", title: "Past Continuous Drill", skill: "GRAMMAR" },
      },
      {
        id: "r4",
        resourceType: "IELTS_TEST",
        materialId: null,
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: "t1",
        ieltsTest: { id: "t1", title: "Cam 18 Test 2", module: "ACADEMIC" },
      },
      {
        id: "r5",
        resourceType: "MATERIAL",
        materialId: null,
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: null,
        material: null,
      },
    ]);

    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({ resourceType: "MATERIAL", href: "/materials" });
    expect(items[1]).toMatchObject({ resourceType: "VOCAB_DECK", href: "/vocab/d1" });
    expect(items[2]).toMatchObject({ resourceType: "EXERCISE", href: "/exercises" });
    expect(items[3]).toMatchObject({ resourceType: "IELTS_TEST", href: "/ielts/t1" });
  });

  it("filters PRIVATE/DRAFT resources and hides IELTS items from non-IELTS students", () => {
    const rows = [
      {
        id: "r1",
        resourceType: "MATERIAL",
        materialId: "m-priv",
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: null,
        material: {
          id: "m-priv",
          title: "Teacher Private Notes",
          kind: "DOCUMENT",
          fileAssetId: "f1",
          visibility: "PRIVATE",
        },
      },
      {
        id: "r2",
        resourceType: "VOCAB_DECK",
        materialId: null,
        vocabDeckId: "d-priv",
        exerciseId: null,
        ieltsTestId: null,
        vocabDeck: {
          id: "d-priv",
          title: "Secret Deck",
          topicTag: "Internal",
          visibility: "PRIVATE",
        },
      },
      {
        id: "r3",
        resourceType: "EXERCISE",
        materialId: null,
        vocabDeckId: null,
        exerciseId: "e-draft",
        ieltsTestId: null,
        exercise: {
          id: "e-draft",
          title: "Draft Quiz",
          skill: "GRAMMAR",
          status: "DRAFT",
          audienceScope: "ALL",
        },
      },
      {
        id: "r4",
        resourceType: "EXERCISE",
        materialId: null,
        vocabDeckId: null,
        exerciseId: "e-pub",
        ieltsTestId: null,
        exercise: {
          id: "e-pub",
          title: "Published Grammar",
          skill: "GRAMMAR",
          status: "PUBLISHED",
          audienceScope: "ALL",
        },
      },
      {
        id: "r5",
        resourceType: "IELTS_TEST",
        materialId: null,
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: "t-pub",
        ieltsTest: {
          id: "t-pub",
          title: "Cam 19 Mock",
          module: "ACADEMIC",
          status: "PUBLISHED",
          audienceScope: "IELTS_STUDENTS",
        },
      },
      {
        id: "r6",
        resourceType: "IELTS_TEST",
        materialId: null,
        vocabDeckId: null,
        exerciseId: null,
        ieltsTestId: "t-draft",
        ieltsTest: {
          id: "t-draft",
          title: "Draft Mock",
          module: "ACADEMIC",
          status: "DRAFT",
          audienceScope: "IELTS_STUDENTS",
        },
      },
    ];

    const generalStudentItems = serializeSessionResources(rows, {
      role: "STUDENT",
      isIeltsStudent: false,
    });
    expect(generalStudentItems.map((i) => i.resourceId)).toEqual(["e-pub"]);

    const ieltsStudentItems = serializeSessionResources(rows, {
      role: "STUDENT",
      isIeltsStudent: true,
    });
    expect(ieltsStudentItems.map((i) => i.resourceId)).toEqual(["e-pub", "t-pub"]);

    const teacherItems = serializeSessionResources(rows, { role: "TEACHER" });
    expect(teacherItems).toHaveLength(6);
  });

  it("builds attachable resource filters excluding PRIVATE/DRAFT and scoping teacher exercises to owner", () => {
    const teacherWheres = buildAttachableSessionResourceWheres({
      id: "teacher-1",
      role: "TEACHER",
    });
    expect(teacherWheres.exerciseWhere).toEqual({
      authorId: "teacher-1",
      status: "PUBLISHED",
      audienceScope: { not: "PRIVATE" },
    });
    expect(teacherWheres.ieltsTestWhere).toEqual({
      status: "PUBLISHED",
      audienceScope: { not: "PRIVATE" },
    });
    expect(teacherWheres.materialWhere).toEqual({
      visibility: { not: "PRIVATE" },
      OR: [
        { uploaderId: "teacher-1" },
        { classroom: { teacherId: "teacher-1", isArchived: false } },
        {
          visibility: {
            in: ["ALL", "IELTS_STUDENTS", "COMMUNICATION_STUDENTS", "GENERAL_STUDENTS"],
          },
        },
      ],
    });
    expect(teacherWheres.vocabDeckWhere).toMatchObject({
      visibility: { not: "PRIVATE" },
      author: { role: { not: "STUDENT" } },
    });
  });
});

describe("v5.7.0 Admin storage directory metrics and cache pruning", () => {
  it("measures directory usage with exclusions and prunes top-level files safely", async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "vibelms-storage-test-"));
    try {
      const subDir = path.join(tmpDir, ".previews");
      await fsp.mkdir(subDir);
      await fsp.writeFile(path.join(tmpDir, "a.mp3"), Buffer.alloc(1200, 1));
      await fsp.writeFile(path.join(tmpDir, "b.mp3"), Buffer.alloc(800, 2));
      await fsp.writeFile(path.join(subDir, "nested.pdf"), Buffer.alloc(5000, 3));

      const excluded = await measureDirectoryUsage(tmpDir, new Set([".previews"]));
      expect(excluded).toEqual({ bytes: 2000, files: 2 });

      const all = await measureDirectoryUsage(tmpDir);
      expect(all).toEqual({ bytes: 7000, files: 3 });

      const pruned = await pruneCacheDirectory(tmpDir);
      expect(pruned).toEqual({ deletedCount: 2, freedBytes: 2000 });
      // Subdirectory was preserved
      expect(fs.existsSync(path.join(subDir, "nested.pdf"))).toBe(true);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
