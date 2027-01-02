import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  applySpeakerTurnsToSegments,
  getDistinctSpeakers,
  parseSegmentsJson,
  parseSubtitleFile,
  renameSpeakersInSegments,
  sanitizeSpeakerLabel,
  serializeSegmentsToWebVtt,
  type SpeakerTurn,
  type TranscriptSegment,
} from "@/lib/asr/segments";
import { shouldDiarizeFileAsset, shouldUseVerbatimMode } from "@/lib/asr/phonon-pool";

describe("Offline speaker diarization alignment & helpers", () => {
  it("assigns speakers by time overlap and canonicalizes labels by first appearance order", () => {
    const segments: TranscriptSegment[] = [
      { id: "seg-1", index: 0, start: 0.0, end: 4.0, text: "Good morning, welcome to the library." },
      { id: "seg-2", index: 1, start: 4.5, end: 9.0, text: "Thanks, I would like to register for a card." },
      { id: "seg-3", index: 2, start: 9.5, end: 13.5, text: "Sure, let me check your student ID." },
      { id: "seg-4", index: 3, start: 14.0, end: 18.0, text: "Excuse me, is this the help desk?" },
    ];
    // Raw diarizer speaker IDs arrive out of order (2, 0, 2, 1)
    const turns: SpeakerTurn[] = [
      { start: 0.0, end: 4.2, speaker: 2 },
      { start: 4.4, end: 9.2, speaker: 0 },
      { start: 9.4, end: 13.8, speaker: 2 },
      { start: 13.9, end: 18.2, speaker: 1 },
    ];

    const aligned = applySpeakerTurnsToSegments(segments, turns);
    expect(aligned).toHaveLength(4);
    expect(aligned.map((s) => s.speaker)).toEqual([
      "Speaker 1",
      "Speaker 2",
      "Speaker 1",
      "Speaker 3",
    ]);
    expect(getDistinctSpeakers(aligned)).toEqual(["Speaker 1", "Speaker 2", "Speaker 3"]);
  });

  it("collapses single-speaker monologues and strips noisy short/low-share secondary artifacts", () => {
    // Case 1: Only 1 speaker in turns
    const monoSegs: TranscriptSegment[] = [
      { id: "seg-1", index: 0, start: 0.0, end: 10.0, text: "Today we examine ocean currents." },
      { id: "seg-2", index: 1, start: 10.5, end: 20.0, text: "Warm water moves toward the poles." },
    ];
    const singleTurns: SpeakerTurn[] = [{ start: 0.0, end: 20.0, speaker: 0 }];
    const resSingle = applySpeakerTurnsToSegments(monoSegs, singleTurns);
    expect(resSingle.every((s) => s.speaker === undefined)).toBe(true);

    // Case 2: Secondary speaker >= 5% share BUT < 3.0s total (e.g. 2.2s artifact in a 15s lecture)
    const shortArtifactSegs: TranscriptSegment[] = [
      { id: "seg-1", index: 0, start: 0.0, end: 12.0, text: "In Part Four we discuss renewable grids." },
      { id: "seg-2", index: 1, start: 12.5, end: 14.7, text: "Notice the peak demand curve." },
    ];
    const shortArtifactTurns: SpeakerTurn[] = [
      { start: 0.0, end: 12.1, speaker: 0 },
      { start: 12.4, end: 14.8, speaker: 1 },
    ];
    const resShortArtifact = applySpeakerTurnsToSegments(shortArtifactSegs, shortArtifactTurns);
    expect(resShortArtifact.every((s) => s.speaker === undefined)).toBe(true);

    // Case 3: Secondary speaker >= 3.0s total BUT < 5% share (3.5s out of 100s = 3.5%)
    const lowShareSegs: TranscriptSegment[] = [
      { id: "seg-1", index: 0, start: 0.0, end: 96.5, text: "Long IELTS Part 4 academic lecture." },
      { id: "seg-2", index: 1, start: 96.5, end: 100.0, text: "Brief cough or echo artifact." },
    ];
    const lowShareTurns: SpeakerTurn[] = [
      { start: 0.0, end: 96.5, speaker: 0 },
      { start: 96.5, end: 100.0, speaker: 1 },
    ];
    const resLowShare = applySpeakerTurnsToSegments(lowShareSegs, lowShareTurns);
    expect(resLowShare.every((s) => s.speaker === undefined)).toBe(true);
  });

  it("splits a combined segment cleanly at a word boundary when speakers change mid-segment", () => {
    const combined: TranscriptSegment[] = [
      {
        id: "seg-1",
        index: 0,
        start: 0.0,
        end: 8.0,
        text: "Where is the museum located? It is next to the station.",
        words: [
          { text: "Where", start: 0.0, end: 0.6 },
          { text: "is", start: 0.7, end: 1.0 },
          { text: "the", start: 1.1, end: 1.5 },
          { text: "museum", start: 1.6, end: 2.6 },
          { text: "located?", start: 2.7, end: 3.8 },
          { text: "It", start: 4.1, end: 4.6 },
          { text: "is", start: 4.7, end: 5.1 },
          { text: "next", start: 5.2, end: 5.8 },
          { text: "to", start: 5.9, end: 6.3 },
          { text: "the", start: 6.4, end: 6.8 },
          { text: "station.", start: 6.9, end: 8.0 },
        ],
      },
    ];
    const turns: SpeakerTurn[] = [
      { start: 0.0, end: 3.9, speaker: 0 },
      { start: 4.0, end: 8.1, speaker: 1 },
    ];

    const split = applySpeakerTurnsToSegments(combined, turns);
    expect(split).toHaveLength(2);
    expect(split[0].speaker).toBe("Speaker 1");
    expect(split[0].text).toBe("Where is the museum located?");
    expect(split[0].words).toHaveLength(5);
    expect(split[1].speaker).toBe("Speaker 2");
    expect(split[1].text).toBe("It is next to the station.");
    expect(split[1].words).toHaveLength(6);
  });

  it("smooths an isolated 1-word overlap blip without shattering a single speaker sentence", () => {
    const segs: TranscriptSegment[] = [
      {
        id: "seg-1",
        index: 0,
        start: 0.0,
        end: 5.0,
        text: "We should book the hotel early.",
        words: [
          { text: "We", start: 0.0, end: 0.8 },
          { text: "should", start: 0.9, end: 1.6 },
          { text: "book", start: 1.7, end: 2.4 },
          { text: "the", start: 2.5, end: 3.2 },
          { text: "hotel", start: 3.3, end: 4.1 },
          { text: "early.", start: 4.2, end: 5.0 },
        ],
      },
      {
        id: "seg-2",
        index: 1,
        start: 5.2,
        end: 10.0,
        text: "Yes, prices rise quickly in July.",
      },
    ];
    const turns: SpeakerTurn[] = [
      { start: 0.0, end: 1.65, speaker: 0 },
      { start: 1.7, end: 2.45, speaker: 1 }, // 1-word overlap blip inside Speaker 0's sentence
      { start: 2.5, end: 5.0, speaker: 0 },
      { start: 5.2, end: 10.0, speaker: 1 },
    ];

    const aligned = applySpeakerTurnsToSegments(segs, turns);
    expect(aligned).toHaveLength(2);
    expect(aligned[0].speaker).toBe("Speaker 1");
    expect(aligned[0].text).toBe("We should book the hotel early.");
    expect(aligned[1].speaker).toBe("Speaker 2");
  });

  it("renames speakers safely with trimming, angle-bracket stripping, and 40-char cap", () => {
    const segments: TranscriptSegment[] = [
      { id: "seg-1", index: 0, start: 0, end: 4, text: "Hello.", speaker: "Speaker 1" },
      { id: "seg-2", index: 1, start: 4, end: 8, text: "Hi there.", speaker: "Speaker 2" },
      { id: "seg-3", index: 2, start: 8, end: 12, text: "Let us begin.", speaker: "Speaker 1" },
    ];

    const longName = "Dr. <Professor> " + "A".repeat(60);
    const renamed = renameSpeakersInSegments(segments, {
      "Speaker 1": "  Interviewer <Host>  ",
      "Speaker 2": longName,
      "Speaker 3": "   ",
    });

    expect(renamed[0].speaker).toBe("Interviewer Host");
    expect(renamed[2].speaker).toBe("Interviewer Host");
    expect(renamed[1].speaker).toBeDefined();
    expect(renamed[1].speaker!.length).toBeLessThanOrEqual(40);
    expect(renamed[1].speaker).not.toContain("<");
    expect(renamed[1].speaker).not.toContain(">");
    expect(sanitizeSpeakerLabel("  <v>Test\nName  ")).toBe("vTest Name");
  });

  it("round-trips <v Speaker> voice spans between WebVTT serialization, subtitle parsing, and segments JSON", () => {
    const segments: TranscriptSegment[] = [
      { id: "seg-1", index: 0, start: 1.0, end: 4.25, text: "Welcome to the podcast.", speaker: "Host" },
      { id: "seg-2", index: 1, start: 4.5, end: 8.75, text: "Great to be here!", speaker: "Guest <1>" },
      { id: "seg-3", index: 2, start: 9.0, end: 11.5, text: "Unlabeled note." },
    ];

    const vtt = serializeSegmentsToWebVtt(segments);
    expect(vtt).toContain("<v Host>Welcome to the podcast.");
    expect(vtt).toContain("<v Guest 1>Great to be here!");
    expect(vtt).toContain("\nUnlabeled note.\n");

    const parsedVtt = parseSubtitleFile(vtt);
    expect(parsedVtt).toHaveLength(3);
    expect(parsedVtt[0].speaker).toBe("Host");
    expect(parsedVtt[0].text).toBe("Welcome to the podcast.");
    expect(parsedVtt[1].speaker).toBe("Guest 1");
    expect(parsedVtt[1].text).toBe("Great to be here!");
    expect(parsedVtt[2].speaker).toBeUndefined();
    expect(parsedVtt[2].text).toBe("Unlabeled note.");

    // Also parse class-annotated WebVTT voice spans with closing </v>
    const annotatedVtt = `WEBVTT

00:00:00.500 --> 00:00:03.000
<v.loud Examiner>Describe a memorable journey.</v>`;
    const parsedAnnotated = parseSubtitleFile(annotatedVtt);
    expect(parsedAnnotated).toHaveLength(1);
    expect(parsedAnnotated[0].speaker).toBe("Examiner");
    expect(parsedAnnotated[0].text).toBe("Describe a memorable journey.");

    // JSON round-trip preserves speaker labels
    const fromJson = parseSegmentsJson(JSON.stringify(segments));
    expect(fromJson[0].speaker).toBe("Host");
    expect(fromJson[1].speaker).toBe("Guest 1");
    expect(fromJson[2].speaker).toBeUndefined();
  });

  it("enables diarization for AUDIO/VIDEO and auto-skips SPEAKING_RECORDING monologues", () => {
    expect(shouldDiarizeFileAsset({ category: "AUDIO" })).toBe(true);
    expect(shouldDiarizeFileAsset({ category: "VIDEO" })).toBe(true);
    expect(shouldDiarizeFileAsset({ category: "SPEAKING_RECORDING" })).toBe(false);
    expect(shouldDiarizeFileAsset({ category: "DOCUMENT" })).toBe(false);
    expect(shouldDiarizeFileAsset({ category: "IMAGE" })).toBe(false);
  });

  it("enables verbatim mode strictly for SPEAKING_RECORDING and keeps listening/materials clean", () => {
    expect(shouldUseVerbatimMode({ category: "SPEAKING_RECORDING" })).toBe(true);
    expect(shouldUseVerbatimMode({ category: "AUDIO" })).toBe(false);
    expect(shouldUseVerbatimMode({ category: "VIDEO" })).toBe(false);
    expect(shouldUseVerbatimMode({ category: "MATERIAL" })).toBe(false);
    expect(shouldUseVerbatimMode({ category: "IELTS_LISTENING" })).toBe(false);
    expect(shouldUseVerbatimMode({ category: "EXERCISE_AUDIO" })).toBe(false);
    expect(shouldUseVerbatimMode({ category: "DOCUMENT" })).toBe(false);
    expect(shouldUseVerbatimMode({ category: "IMAGE" })).toBe(false);
  });

  it("bakes English WeSpeaker ONNX embedding model for fast ASR-guided spectral diarization without pyannote overhead", () => {
    const root = process.cwd();
    const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
    const compose = fs.readFileSync(path.join(root, "docker-compose.yml"), "utf8");
    const worker = fs.readFileSync(path.join(root, "scripts", "phonon_worker.py"), "utf8");
    const diarizer = fs.readFileSync(path.join(root, "scripts", "diarizer.py"), "utf8");
    const benchSh = fs.readFileSync(path.join(root, "scripts", "run-cohere-benchmark.sh"), "utf8");

    expect(dockerfile).toContain("sherpa-onnx==2.0.4");
    expect(dockerfile).toContain("wespeaker_en_voxceleb_resnet34_LM.onnx");
    expect(dockerfile).toContain("ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b");
    expect(dockerfile).not.toContain("sherpa-onnx-pyannote-segmentation-3-0");
    expect(dockerfile).toContain("chmod -R a+rX /opt/kokoro-models /opt/asr-models /opt/diar-models");
    expect(dockerfile).toContain("ENV DIAR_MODEL_DIR=/opt/diar-models");
    expect(dockerfile).toContain("ENV DIAR_ENABLED=1");
    expect(dockerfile).toContain("ENV DIAR_NUM_THREADS=2");
    expect(dockerfile).toContain("ENV DIAR_MAX_SPEAKERS=6");

    expect(compose).toContain('DIAR_MODEL_DIR: "/opt/diar-models"');
    expect(compose).toContain('DIAR_ENABLED: "${DIAR_ENABLED:-1}"');
    expect(compose).toContain('DIAR_NUM_THREADS: "${DIAR_NUM_THREADS:-2}"');
    expect(compose).toContain('DIAR_MAX_SPEAKERS: "${DIAR_MAX_SPEAKERS:-6}"');
    expect(compose).toContain("mem_limit: 4200m");

    expect(worker).toContain("fcntl.flock");
    expect(worker).toContain("SpeakerEmbeddingExtractor");
    expect(worker).toContain("diarize_utterances_with_embedder");
    expect(worker).toContain("speaker_turns");
    expect(worker).not.toContain("OfflineSpeakerDiarization");

    expect(diarizer).toContain("build_utterances_from_words");
    expect(diarizer).toContain("cluster_speaker_embeddings");
    expect(diarizer).toContain("_viterbi_smooth_utterances");
    expect(diarizer).toContain("np.linalg.eigh");

    expect(benchSh).not.toContain("\r\n");
    expect(benchSh).toContain("/tmp/cohere-bench-venv");
  });

  it("enforces the Cohere Transcribe 2.0 Nano INT8 ONNX engine, env, and verbatim worker contract", () => {
    const root = process.cwd();
    const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
    const compose = fs.readFileSync(path.join(root, "docker-compose.yml"), "utf8");
    const worker = fs.readFileSync(path.join(root, "scripts", "phonon_worker.py"), "utf8");
    const poolSrc = fs.readFileSync(
      path.join(root, "src", "lib", "asr", "phonon-pool.ts"),
      "utf8",
    );

    // Dockerfile: pure ONNX Runtime + onnx-asr with baked Cohere Nano INT8 & Silero VAD, zero PyTorch/fermion
    expect(dockerfile).toContain("onnx-asr");
    expect(dockerfile).toContain("cohere-transcribe-2.0-nano-onnx");
    expect(dockerfile).toContain("HF_HOME=/opt/asr-models/hf");
    expect(dockerfile).toContain("XDG_CACHE_HOME=/opt/asr-models/xdg");
    expect(dockerfile).toContain("HF_HUB_OFFLINE=1");
    expect(dockerfile).toContain("ASR_MODEL_NAME=istupakov/cohere-transcribe-2.0-nano-onnx");
    expect(dockerfile).toContain("ASR_QUANTIZATION=int8");
    expect(dockerfile).toContain("enable_cpu_mem_arena");
    expect(dockerfile).not.toContain("torch==");
    expect(dockerfile).not.toContain("fermion-research");
    expect(dockerfile).not.toContain("FERMION_DEVICE");
    expect(dockerfile).not.toContain("FERMION_CACHE_DIR");

    // docker-compose.yml: mirrors ONNX ASR env contract & memory bounds
    expect(compose).toMatch(/HF_HOME:\s*["']?\/opt\/asr-models\/hf["']?/);
    expect(compose).toMatch(/XDG_CACHE_HOME:\s*["']?\/opt\/asr-models\/xdg["']?/);
    expect(compose).toMatch(/HF_HUB_OFFLINE:\s*["']?1["']?/);
    expect(compose).toContain("cohere-transcribe-2.0-nano-onnx");
    expect(compose).toContain("ASR_QUANTIZATION");
    expect(compose).not.toContain("FERMION_DEVICE");
    expect(compose).not.toContain("FERMION_CACHE_DIR");

    // scripts/phonon_worker.py: LF line endings, onnx-asr + bounded ONNX SessionOptions, zero fermion/torch
    expect(worker).not.toContain("\r\n");
    expect(worker).toContain("onnx_asr");
    expect(worker).toContain("cohere-transcribe-2.0-nano-onnx");
    expect(worker).toContain("enable_cpu_mem_arena");
    expect(worker).toContain("enable_mem_pattern");
    expect(worker).toContain("verbatim");
    expect(worker).not.toContain("fermion-research");
    expect(worker).not.toMatch(/^\s*(?:from|import)\s+(?:fermion|torch)\b/m);
    expect(worker).not.toContain("torch==");

    // src/lib/asr/phonon-pool.ts: forwards ASR_* env vars and verbatim/language NDJSON request fields
    expect(poolSrc).toContain("istupakov/cohere-transcribe-2.0-nano-onnx");
    expect(poolSrc).toContain("ASR_MODEL_NAME");
    expect(poolSrc).toContain("ASR_QUANTIZATION");
    expect(poolSrc).toContain("ASR_LANGUAGE");
    expect(poolSrc).toContain("ASR_VAD_MAX_SPEECH_SEC");
    expect(poolSrc).toContain("ASR_VAD_MIN_SILENCE_MS");
    expect(poolSrc).toContain("ASR_VAD_MERGE_GAP_SEC");
    expect(poolSrc).toContain("/opt/asr-models/hf");
    expect(poolSrc).toContain("/opt/asr-models/xdg");
    expect(poolSrc).toContain("shouldUseVerbatimMode(asset)");
    expect(poolSrc).toMatch(/JSON\.stringify\(\{[\s\S]*?\bverbatim\b[\s\S]*?\blanguage\b/);
    expect(poolSrc).toMatch(/runEphemeralOnSlot[\s\S]*?diarize:\s*false,\s*verbatim:\s*false/);
    expect(poolSrc).not.toContain("FERMION_DEVICE");
    expect(poolSrc).not.toContain("FERMION_CACHE_DIR");
    expect(poolSrc).not.toContain("TORCH_NUM_THREADS");
    expect(poolSrc).not.toContain("phonon-2.5-en");
  });

  it("gates automatic speaker diarization behind the live enableSpeakerDiarization SiteSetting", () => {
    const root = process.cwd();
    const poolSrc = fs.readFileSync(path.join(root, "src", "lib", "asr", "phonon-pool.ts"), "utf8");
    const adminSrc = fs.readFileSync(
      path.join(root, "src", "components", "admin", "AdminConsoleClient.tsx"),
      "utf8",
    );
    expect(poolSrc).toContain("siteSettings.enableSpeakerDiarization");
    expect(adminSrc).toContain("enableSpeakerDiarization");
    expect(adminSrc).toContain("enableSpeakerLabelsToggle");
  });

  it("supports admin mass regeneration of transcripts beyond the in-memory queue cap", () => {
    const root = process.cwd();
    const actionsRoute = fs.readFileSync(
      path.join(root, "src", "app", "api", "admin", "storage", "actions", "route.ts"),
      "utf8",
    );
    const poolSrc = fs.readFileSync(
      path.join(root, "src", "lib", "asr", "phonon-pool.ts"),
      "utf8",
    );
    const cardSrc = fs.readFileSync(
      path.join(root, "src", "components", "admin", "AdminStorageOpsCard.tsx"),
      "utf8",
    );

    expect(actionsRoute).toContain('z.literal("regenerate_all_transcripts")');
    expect(actionsRoute).toContain("regenerateAllTranscripts");
    expect(actionsRoute).toContain("REGENERATE_ALL_TRANSCRIPTS");
    expect(poolSrc).toContain("enqueueBatch(");
    expect(poolSrc).toContain("pumpDatabaseQueue()");
    expect(cardSrc).toContain("regenerate_all_transcripts");
    expect(cardSrc).toContain("queueRegenerateAllBtn");
  });

  it("enforces diarizer 2-anchor/relaxed fallback, chunked PCM slicing, short-clip silence gate, Docker/CI pins & benchmark cleanup (#22, #23, #25, #26, #31)", () => {
    const root = process.cwd();
    const diarizer = fs.readFileSync(path.join(root, "scripts", "diarizer.py"), "utf8");
    const worker = fs.readFileSync(path.join(root, "scripts", "phonon_worker.py"), "utf8");
    const benchPy = fs.readFileSync(
      path.join(root, "scripts", "benchmark-cohere-nano.py"),
      "utf8",
    );
    const benchSh = fs.readFileSync(
      path.join(root, "scripts", "run-cohere-benchmark.sh"),
      "utf8",
    );
    const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf8");
    const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf8");
    const ciWorkflow = fs.readFileSync(
      path.join(root, ".github", "workflows", "ci-deploy.yml"),
      "utf8",
    );

    // LF line endings enforced on all Linux-targeted scripts/infra files
    for (const content of [diarizer, worker, benchPy, benchSh, dockerfile, ciWorkflow]) {
      expect(content).not.toContain("\r\n");
    }

    // #22: 2-anchor cosine check & relaxed_indices fallback
    expect(diarizer).toContain("if m == 2:");
    expect(diarizer).toContain("float(S[0, 1]) < monologue_centroid_sim");
    expect(diarizer).toContain("len(relaxed_indices) > len(anchor_indices)");

    // #23: Chunked PCM16 slicing without full-array np.concatenate(pcm16_chunks) & buffered_sec turn cutoff
    expect(worker).toContain("def _slice_pcm16_chunks(");
    expect(worker).not.toContain("np.concatenate(pcm16_chunks)");
    expect(worker).toContain("buffered_sec = total_samples / float(SAMPLE_RATE)");

    // #25: Short-clip RMS silence gate before direct decode
    expect(worker).toMatch(/if chunk_dur <= max_chunk_sec:[\s\S]{0,220}rms < 0\.001/);

    // #26: Dockerfile version bounds + sherpa-onnx offline verification + .env.example + CI py_compile
    expect(dockerfile).toContain('"onnx-asr[cpu,hub]>=0.14.1,<0.15"');
    expect(dockerfile).toContain('"onnxruntime>=1.20,<2"');
    expect(dockerfile).toContain('"numpy>=1.26,<3"');
    expect(dockerfile).toContain('"soundfile>=0.12,<1"');
    expect(dockerfile).toContain("sherpa-onnx==2.0.4");
    expect(dockerfile).toContain("sherpa_onnx.SpeakerEmbeddingExtractor");
    expect(dockerfile).toContain("/opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx");

    expect(envExample).toContain("ASR_MODEL_NAME=");
    expect(envExample).toContain("ASR_QUANTIZATION=");
    expect(envExample).toContain("DIAR_MODEL_DIR=");
    expect(envExample).toContain("HF_HOME=");
    expect(envExample).toContain("XDG_CACHE_HOME=");
    expect(envExample).toContain("HF_HUB_OFFLINE=");
    expect(envExample).not.toContain("FERMION_");
    expect(envExample).not.toContain("phonon-2.5-en");

    expect(ciWorkflow).toContain("scripts/diarizer.py");

    // #31: Benchmark harness cleanup
    expect(benchSh).not.toContain('EXTRA_ARGS+=("--compare-phonon")');
    expect(benchPy).toContain("sess_opts.enable_cpu_mem_arena = False");
    expect(benchPy).toContain("sess_opts.enable_mem_pattern = False");
    expect(benchPy).toContain("vad_opts.enable_cpu_mem_arena = False");
    expect(benchPy).toContain("vad_opts.enable_mem_pattern = False");
  });
});
