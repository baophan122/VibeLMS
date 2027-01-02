import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  buildSegmentPrefixMaxEnd,
  buildSegmentsFromPlainText,
  buildSegmentsFromWords,
  findActiveSegmentId,
  formatTimestamp,
  parseSegmentsJson,
  parseSubtitleFile,
  scoreDictationAnswer,
  serializeSegmentsToWebVtt,
} from "@/lib/asr/segments";
import { computeSpeakingFluencyMetrics } from "@/lib/asr/speaking-metrics";
import { isTranscribableMediaAsset } from "@/lib/asr/access";
import { materializeFileAssetForAsr } from "@/lib/asr/file-materializer";
import {
  enqueueFileTranscription,
  PhononWorkerPool,
  sanitizeTranscriptionError,
  shouldUseVerbatimMode,
} from "@/lib/asr/phonon-pool";
import { prisma } from "@/lib/db";
import { DEFAULT_SITE_SETTINGS, SiteSettingsUpdateSchema } from "@/lib/settings/schema";
import { MESSAGES } from "@/lib/i18n/all-messages";

describe("ASR sentence segmentation & WebVTT", () => {
  it("groups word timestamps into clean sentences on punctuation and pauses", () => {
    const words = [
      { text: "Good", start: 0.0, end: 0.3 },
      { text: "morning", start: 0.35, end: 0.7 },
      { text: "everyone.", start: 0.75, end: 1.2 },
      { text: "Today", start: 1.5, end: 1.8 },
      { text: "we", start: 1.85, end: 2.0 },
      { text: "discuss", start: 2.05, end: 2.4 },
      { text: "climate", start: 2.45, end: 2.8 },
      { text: "change.", start: 2.85, end: 3.3 },
    ];
    const segs = buildSegmentsFromWords(words);
    expect(segs).toHaveLength(2);
    expect(segs[0].text).toBe("Good morning everyone.");
    expect(segs[0].start).toBe(0);
    expect(segs[0].end).toBe(1.2);
    expect(segs[0].words).toHaveLength(3);
    expect(segs[0].words?.[1]).toEqual({ text: "morning", start: 0.35, end: 0.7 });
    expect(segs[1].text).toBe("Today we discuss climate change.");
    expect(segs[1].start).toBe(1.5);
    expect(segs[1].end).toBe(3.3);
    expect(segs[1].words?.[2]).toEqual({ text: "discuss", start: 2.05, end: 2.4 });

    // Round-trip through JSON serialization preserves word-level timestamps
    const roundTripped = parseSegmentsJson(JSON.stringify(segs));
    expect(roundTripped[0].words).toHaveLength(3);
    expect(roundTripped[0].words?.[2]).toEqual({ text: "everyone.", start: 0.75, end: 1.2 });
  });

  it("falls back to plain text splitting when word timestamps are empty", () => {
    const segs = buildSegmentsFromPlainText("First sentence. Second sentence!", 10);
    expect(segs).toHaveLength(2);
    expect(segs[0].text).toBe("First sentence.");
    expect(segs[1].text).toBe("Second sentence!");
    expect(segs[1].end).toBeCloseTo(10, 1);

    // Non-finite durationSec must never produce NaN timestamps
    const infSegs = buildSegmentsFromPlainText("One. Two.", Number.POSITIVE_INFINITY);
    expect(infSegs).toHaveLength(2);
    expect(Number.isFinite(infSegs[0].start)).toBe(true);
    expect(Number.isFinite(infSegs[0].end)).toBe(true);
    expect(Number.isFinite(infSegs[1].end)).toBe(true);
  });

  it("finds active segment accurately for nested and overlapping cues using prefix maxEnd", () => {
    const overlapping = [
      { id: "long", index: 0, start: 0, end: 15, text: "Long speaker cue" },
      { id: "short-1", index: 1, start: 5, end: 7, text: "First interjection" },
      { id: "short-2", index: 2, start: 8, end: 10, text: "Second interjection" },
    ];
    const prefixMaxEnd = buildSegmentPrefixMaxEnd(overlapping);
    expect(prefixMaxEnd).toEqual([15, 15, 15]);
    expect(findActiveSegmentId(overlapping, 6, prefixMaxEnd)).toBe("short-1");
    expect(findActiveSegmentId(overlapping, 7.5, prefixMaxEnd)).toBe("long");
    expect(findActiveSegmentId(overlapping, 11, prefixMaxEnd)).toBe("long");
    expect(findActiveSegmentId(overlapping, 11)).toBe("long");
    expect(findActiveSegmentId(overlapping, 16, prefixMaxEnd)).toBeNull();
    expect(findActiveSegmentId(overlapping, -1, prefixMaxEnd)).toBeNull();
    expect(findActiveSegmentId(overlapping, Number.NaN, prefixMaxEnd)).toBeNull();
  });

  it("serializes valid WebVTT cues and sanitizes arrow sequences", () => {
    const vtt = serializeSegmentsToWebVtt([
      { id: "seg-1", index: 0, start: 1.25, end: 4.5, text: "Step A --> Step B" },
    ]);
    expect(vtt).toContain("WEBVTT");
    expect(vtt).toContain("00:00:01.250 --> 00:00:04.500");
    expect(vtt).toContain("Step A -> Step B");
    expect(vtt).not.toContain("Step A --> Step B");
  });

  it("parses segmentsJson safely and formats timestamps", () => {
    expect(parseSegmentsJson("not json")).toEqual([]);
    const parsed = parseSegmentsJson(
      JSON.stringify([{ id: "s1", start: 65.4, end: 70.1, text: "Hello world." }]),
    );
    expect(parsed).toHaveLength(1);
    expect(formatTimestamp(65.4)).toBe("01:05");
    expect(formatTimestamp(3661)).toBe("1:01:01");
  });
});

describe("Dictation word-level diff scorer", () => {
  it("scores exact matches as 100% ignoring case and punctuation", () => {
    const res = scoreDictationAnswer(
      "It's a wonderful day, isn't it?",
      "its a wonderful day isnt it",
    );
    // Contractions retain apostrophe when comparing normalized forms; check exact contraction match
    const exact = scoreDictationAnswer(
      "Hello, world! Welcome to VibeLMS.",
      "hello world welcome to vibelms",
    );
    expect(exact.isPerfect).toBe(true);
    expect(exact.accuracy).toBe(100);
    expect(exact.matchedWords).toBe(5);
    expect(res.totalExpectedWords).toBe(6);
  });

  it("identifies missing and extra words cleanly", () => {
    const res = scoreDictationAnswer(
      "The train arrives at seven o'clock.",
      "The bus arrives seven o'clock.",
    );
    expect(res.isPerfect).toBe(false);
    expect(res.matchedWords).toBe(4);
    expect(res.tokens.some((t) => t.status === "missing" && t.text === "train")).toBe(true);
    expect(res.tokens.some((t) => t.status === "missing" && t.text === "at")).toBe(true);
    expect(res.tokens.some((t) => t.status === "extra" && t.text === "bus")).toBe(true);
  });

  it("preserves accented Unicode words and bounds huge pasted dictation inputs safely", () => {
    const accented = scoreDictationAnswer(
      "Let's visit the café for phở ở Hanoi!",
      "let's visit the café for phở ở hanoi",
    );
    expect(accented.isPerfect).toBe(true);
    expect(accented.accuracy).toBe(100);
    expect(accented.matchedWords).toBe(8);

    const hugePaste = "alpha beta " + new Array(3000).fill("noise").join(" ");
    const bounded = scoreDictationAnswer("alpha beta gamma", hugePaste);
    expect(bounded.matchedWords).toBe(2);
    expect(bounded.isPerfect).toBe(false);
    expect(bounded.accuracy).toBeLessThan(10);
  });
});

describe("Speaking fluency metrics with teacher-edited segments", () => {
  it("counts words from edited wordless segments and never fabricates bridged pauses across them", () => {
    const metrics = computeSpeakingFluencyMetrics(
      [
        {
          id: "seg-1",
          index: 0,
          start: 0,
          end: 2.0,
          text: "Good morning everyone.",
          words: [
            { text: "Good", start: 0.0, end: 0.5 },
            { text: "morning", start: 0.6, end: 1.2 },
            { text: "everyone.", start: 1.3, end: 2.0 },
          ],
        },
        {
          id: "seg-2",
          index: 1,
          start: 2.2,
          end: 9.2,
          // Teacher edited this segment so word timestamps were stripped
          text: "Um basically I really enjoy studying urban architecture.",
        },
        {
          id: "seg-3",
          index: 2,
          start: 9.5,
          end: 11.0,
          text: "Thank you.",
          words: [
            { text: "Thank", start: 9.5, end: 10.2 },
            { text: "you.", start: 10.3, end: 11.0 },
          ],
        },
      ],
      11.0,
    );

    expect(metrics.wordCount).toBe(13);
    expect(metrics.fillerCount).toBe(2); // "um" + "basically" from edited middle segment
    expect(metrics.longPauseCount).toBe(0);
    expect(metrics.longestPauseSec).toBe(0.3);
  });

  it("still detects genuine long pauses between adjacent segments and within word-timed segments", () => {
    const metrics = computeSpeakingFluencyMetrics(
      [
        {
          id: "seg-1",
          index: 0,
          start: 0,
          end: 3.0,
          text: "First pause test.",
          words: [
            { text: "First", start: 0.0, end: 0.5 },
            { text: "pause", start: 1.8, end: 2.2 }, // 1.3s intra-segment pause
            { text: "test.", start: 2.3, end: 3.0 },
          ],
        },
        {
          id: "seg-2",
          index: 1,
          start: 5.0, // 2.0s inter-segment pause
          end: 6.5,
          text: "Second part here.",
          words: [
            { text: "Second", start: 5.0, end: 5.4 },
            { text: "part", start: 5.5, end: 5.9 },
            { text: "here.", start: 6.0, end: 6.5 },
          ],
        },
      ],
      6.5,
    );

    expect(metrics.wordCount).toBe(6);
    expect(metrics.longPauseCount).toBe(2);
    expect(metrics.longestPauseSec).toBe(2.0);
  });

  it("detects punctuation-attached spoken fillers produced in verbatim speaking mode", () => {
    const metrics = computeSpeakingFluencyMetrics(
      [
        {
          id: "seg-1",
          index: 0,
          start: 0,
          end: 8.5,
          text: "Um, I think, uh... er, well, erm, you know, hmm. Cities grow fast.",
          words: [
            { text: "Um,", start: 0.0, end: 0.3 },
            { text: "I", start: 0.4, end: 0.5 },
            { text: "think,", start: 0.6, end: 0.9 },
            { text: "uh...", start: 1.0, end: 1.4 },
            { text: "er,", start: 1.5, end: 1.8 },
            { text: "well,", start: 1.9, end: 2.2 },
            { text: "erm,", start: 2.3, end: 2.6 },
            { text: "you", start: 2.7, end: 2.9 },
            { text: "know,", start: 3.0, end: 3.4 },
            { text: "hmm.", start: 3.6, end: 4.0 },
            { text: "Cities", start: 4.2, end: 4.8 },
            { text: "grow", start: 4.9, end: 5.4 },
            { text: "fast.", start: 5.5, end: 6.2 },
          ],
        },
      ],
      8.5,
    );

    expect(metrics.wordCount).toBe(13);
    expect(metrics.fillerCount).toBe(6);
    const phrases = new Map(metrics.fillerItems.map((i) => [i.phrase, i.count]));
    expect(phrases.get("um")).toBe(1);
    expect(phrases.get("uh")).toBe(1);
    expect(phrases.get("er")).toBe(1);
    expect(phrases.get("erm")).toBe(1);
    expect(phrases.get("hmm")).toBe(1);
    expect(phrases.get("you know")).toBe(1);
  });
});

describe("Transcription settings, media guards & clean UI copy", () => {
  it("supports enableAudioTranscription toggle in SiteSettings schema", () => {
    expect(DEFAULT_SITE_SETTINGS.enableAudioTranscription).toBe(true);
    expect(
      SiteSettingsUpdateSchema.safeParse({ enableAudioTranscription: false }).success,
    ).toBe(true);
  });

  it("only allows audio and video assets for transcription", () => {
    expect(isTranscribableMediaAsset({ category: "AUDIO", mimeType: "audio/mpeg" })).toBe(true);
    expect(isTranscribableMediaAsset({ category: "VIDEO", mimeType: "video/mp4" })).toBe(true);
    expect(isTranscribableMediaAsset({ category: "DOCUMENT", mimeType: "application/pdf" })).toBe(false);
    expect(isTranscribableMediaAsset({ category: "IMAGE", mimeType: "image/png" })).toBe(false);
  });

  it("parses SRT and WebVTT subtitle files into timestamped segments", () => {
    const srt = `1
00:00:01,200 --> 00:00:03,500
<i>Welcome</i> to our lesson.

2
00:00:04,000 --> 00:00:06,250
Let's practice listening.`;
    const fromSrt = parseSubtitleFile(srt);
    expect(fromSrt).toHaveLength(2);
    expect(fromSrt[0].text).toBe("Welcome to our lesson.");
    expect(fromSrt[0].start).toBeCloseTo(1.2, 2);
    expect(fromSrt[1].end).toBeCloseTo(6.25, 2);

    const vtt = `WEBVTT

NOTE intro comment

00:05.500 --> 00:08.000 align:center
Hello everyone!`;
    const fromVtt = parseSubtitleFile(vtt);
    expect(fromVtt).toHaveLength(1);
    expect(fromVtt[0].start).toBeCloseTo(5.5, 2);
    expect(fromVtt[0].text).toBe("Hello everyone!");
  });

  it("uses View / Xem for the Materials view action", () => {
    expect(MESSAGES.en.materials.preview).toBe("View");
    expect(MESSAGES.vi.materials.preview).toBe("Xem");
  });

  it("keeps internal ASR/engine names out of user-facing EN & VI copy", () => {
    const combined = JSON.stringify({
      enT: MESSAGES.en.transcript,
      viT: MESSAGES.vi.transcript,
      enD: MESSAGES.en.dictation,
      viD: MESSAGES.vi.dictation,
      enM: {
        speakerDefaultPrefix: MESSAGES.en.materials.speakerDefaultPrefix,
        renameSpeakersBtn: MESSAGES.en.materials.renameSpeakersBtn,
        renameSpeakersTitle: MESSAGES.en.materials.renameSpeakersTitle,
        renameSpeakerPh: MESSAGES.en.materials.renameSpeakerPh,
        applySpeakerNamesBtn: MESSAGES.en.materials.applySpeakerNamesBtn,
        speakersCountBadge: MESSAGES.en.materials.speakersCountBadge,
      },
      viM: {
        speakerDefaultPrefix: MESSAGES.vi.materials.speakerDefaultPrefix,
        renameSpeakersBtn: MESSAGES.vi.materials.renameSpeakersBtn,
        renameSpeakersTitle: MESSAGES.vi.materials.renameSpeakersTitle,
        renameSpeakerPh: MESSAGES.vi.materials.renameSpeakerPh,
        applySpeakerNamesBtn: MESSAGES.vi.materials.applySpeakerNamesBtn,
        speakersCountBadge: MESSAGES.vi.materials.speakersCountBadge,
      },
      enA: MESSAGES.en.admin.enableTranscriptionToggle,
      viA: MESSAGES.vi.admin.enableTranscriptionToggle,
      enQ: {
        ready: MESSAGES.en.admin.queueRuntimeReady,
        active: MESSAGES.en.admin.queueWorkersActive,
      },
      viQ: {
        ready: MESSAGES.vi.admin.queueRuntimeReady,
        active: MESSAGES.vi.admin.queueWorkersActive,
      },
    });
    expect(combined).not.toMatch(/phonon|fermion|ffmpeg|onnx|pytorch|ghostscript|qpdf|gotenberg|sherpa|pyannote|wespeaker|cohere|silero/i);
  });

  it("strips internal ASR engine and model names from user-facing error messages", () => {
    const engineLeakRe = /cohere|onnx|phonon|silero|wespeaker|pytorch|fermion/i;
    const samples = [
      "onnxruntime failed loading istupakov/cohere-transcribe-2.0-nano-onnx",
      "Silero VAD crashed inside PyTorch phonon worker with WeSpeaker",
      "ENOENT: /opt/phonon-venv/bin/python3 not installed",
      "ffmpeg: no audio track found in Cohere input",
      "ONNX worker timed out decoding audio",
      "Phonon file missing on server storage",
    ];
    for (const raw of samples) {
      const safe = sanitizeTranscriptionError(raw);
      expect(safe.length).toBeGreaterThan(0);
      expect(safe).not.toMatch(engineLeakRe);
    }
    expect(shouldUseVerbatimMode({ category: "SPEAKING_RECORDING" })).toBe(true);
    expect(shouldUseVerbatimMode({ category: "AUDIO" })).toBe(false);
  });

  it("initializes PhononWorkerPool with 2 concurrent slots by default and clamps bounds", () => {
    const pool2 = new PhononWorkerPool();
    const snap2 = pool2.getQueueSnapshot();
    expect(pool2.maxConcurrency).toBe(2);
    expect(snap2.maxConcurrency).toBe(2);
    expect(snap2.activeWorkers).toBe(0);
    expect(snap2.runningWorkers).toBe(0);
    expect(snap2.processingFileIds).toEqual([]);
    expect(snap2.processingFileId).toBeNull();
    expect(snap2.queuedFileIds).toEqual([]);
    expect(snap2.queueLength).toBe(0);

    expect(new PhononWorkerPool(99).maxConcurrency).toBe(4);
    expect(new PhononWorkerPool(1).maxConcurrency).toBe(1);
    pool2.stop();
  });

  it("rejects enqueueFileTranscription with 404 on missing files and 400 on non-media files", async () => {
    const fileSpy = vi.spyOn(prisma.fileAsset, "findUnique");
    const trSpy = vi.spyOn(prisma.audioTranscript, "findUnique").mockResolvedValue(null);
    try {
      fileSpy.mockResolvedValueOnce(null);
      await expect(enqueueFileTranscription("missing-id")).rejects.toMatchObject({ status: 404 });

      fileSpy.mockResolvedValueOnce({
        id: "doc-1",
        category: "DOCUMENT",
        mimeType: "application/pdf",
      } as never);
      await expect(enqueueFileTranscription("doc-1")).rejects.toMatchObject({ status: 400 });
    } finally {
      fileSpy.mockRestore();
      trSpy.mockRestore();
    }
  });

  it("aborts materializeFileAssetForAsr immediately when caller signal is already aborted", async () => {
    const ac = new AbortController();
    ac.abort(new Error("Cancelled by test"));
    await expect(
      materializeFileAssetForAsr(
        {
          storageProvider: "GDRIVE",
          storageKey: "gdrive:fake-file-id",
          originalName: "lesson.mp3",
        },
        { signal: ac.signal },
      ),
    ).rejects.toThrow(/cancelled/i);
  });
});
