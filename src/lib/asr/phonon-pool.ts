import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";
import { prisma } from "@/lib/db";
import { AuthError } from "@/lib/auth/guards";
import { getSiteSettings } from "@/lib/settings/site-settings";
import { isTranscribableMediaAsset } from "./access";
import { materializeFileAssetForAsr } from "./file-materializer";
import {
  applySpeakerTurnsToSegments,
  buildSegmentsFromWords,
  parseSegmentsJson,
  type SerializedAudioTranscript,
  type SpeakerTurn,
  type TranscriptStatus,
  type TranscriptWord,
} from "./segments";

const DEFAULT_ASR_MODEL_NAME = "istupakov/cohere-transcribe-2.0-nano-onnx";
const DEFAULT_ASR_QUANTIZATION = "int8";
const DEFAULT_ASR_LANGUAGE = "en";
const DEFAULT_ASR_VAD_MAX_SPEECH_SEC = "22";
const DEFAULT_ASR_VAD_MIN_SILENCE_MS = "900";
const DEFAULT_ASR_VAD_MERGE_GAP_SEC = "1.2";
const ASR_MODELS_ROOT = "/opt/asr-models";

const PHONON_IDLE_TIMEOUT_MS =
  Math.max(30, Number(process.env.PHONON_IDLE_TIMEOUT_SEC ?? "600") || 600) * 1000;
const PHONON_BURST_IDLE_TIMEOUT_MS =
  Math.max(30, Number(process.env.PHONON_BURST_IDLE_TIMEOUT_SEC ?? "120") || 120) * 1000;
const PHONON_JOB_TIMEOUT_MS =
  Math.max(60, Number(process.env.PHONON_JOB_TIMEOUT_SEC ?? "900") || 900) * 1000;
const PHONON_CHUNK_SEC = Math.max(60, Number(process.env.PHONON_CHUNK_SEC ?? "300") || 300);
const PHONON_CONCURRENCY = Math.min(
  4,
  Math.max(1, Number(process.env.PHONON_CONCURRENCY ?? "2") || 2),
);
const STALE_PROCESSING_MS = 20 * 60 * 1000;
const MAX_PHONON_QUEUE_SIZE = 20;
const MAX_DB_PUMP_FAILURES = 5;

export function resolvePhononPythonExecutable(): string | null {
  if (process.env.PHONON_PYTHON_BIN) {
    return fs.existsSync(/*turbopackIgnore: true*/ process.env.PHONON_PYTHON_BIN)
      ? process.env.PHONON_PYTHON_BIN
      : null;
  }
  const dockerDefault = "/opt/phonon-venv/bin/python3";
  if (fs.existsSync(/*turbopackIgnore: true*/ dockerDefault)) {
    return dockerDefault;
  }
  if (process.env.PYTHON_BIN && fs.existsSync(/*turbopackIgnore: true*/ process.env.PYTHON_BIN)) {
    return process.env.PYTHON_BIN;
  }
  return null;
}

export function isPhononRuntimeConfigured(): boolean {
  const py = resolvePhononPythonExecutable();
  if (!py) return false;
  const workerScript = path.resolve(
    /*turbopackIgnore: true*/ process.cwd(),
    "scripts",
    "phonon_worker.py",
  );
  return fs.existsSync(/*turbopackIgnore: true*/ workerScript);
}

export interface PhononRawResult {
  text: string;
  words: TranscriptWord[];
  durationSec: number | null;
  speakerTurns?: SpeakerTurn[];
}

/**
 * Returns true when offline speaker diarization should run for a FileAsset.
 * Automatically enabled for Materials, IELTS Listening, and Exercise audio/video,
 * and disabled for student SPEAKING_RECORDING monologues.
 */
export function shouldDiarizeFileAsset(asset: { category: string }): boolean {
  return asset.category === "AUDIO" || asset.category === "VIDEO";
}

/**
 * Returns true when verbatim transcription mode (preserving spoken hesitation
 * fillers such as "um", "uh", and "er") should be enabled for a FileAsset.
 * Enabled strictly for student SPEAKING_RECORDING monologues so fluency
 * metrics stay accurate, while IELTS Listening, Materials, and Exercises stay clean.
 */
export function shouldUseVerbatimMode(asset: { category: string }): boolean {
  return asset.category === "SPEAKING_RECORDING";
}

export interface PhononQueueSnapshot {
  runtimeConfigured: boolean;
  workerRunning: boolean;
  runningWorkers: number;
  activeWorkers: number;
  maxConcurrency: number;
  processingFileId: string | null;
  processingFileIds: string[];
  queuedFileIds: string[];
  ephemeralQueued: number;
  queueLength: number;
}

interface EphemeralPhononJob {
  audioPath: string;
  timeoutMs: number;
  resolve: (result: PhononRawResult) => void;
  reject: (err: Error) => void;
}

/**
 * Isolated stdio worker process slot. Primary slot (index 0) stays warm for
 * PHONON_IDLE_TIMEOUT_SEC; burst slots (index >= 1) only spawn under concurrent
 * load and unload sooner (PHONON_BURST_IDLE_TIMEOUT_SEC) to keep steady-state RAM low.
 */
class PhononWorkerSlot {
  readonly slotIndex: number;
  readonly idleTimeoutMs: number;
  readonly maxConcurrency: number;

  busy = false;
  currentFileAssetId: string | null = null;
  currentKind: "file" | "ephemeral" | null = null;

  private child: ChildProcess | null = null;
  private readyPromise: Promise<void> | null = null;
  private pendingReqId: string | null = null;
  private pendingResolver: ((parsed: Record<string, unknown>) => void) | null = null;
  private pendingRejecter: ((err: Error) => void) | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(slotIndex: number, maxConcurrency: number) {
    this.slotIndex = slotIndex;
    this.maxConcurrency = maxConcurrency;
    this.idleTimeoutMs =
      slotIndex === 0 ? PHONON_IDLE_TIMEOUT_MS : PHONON_BURST_IDLE_TIMEOUT_MS;
  }

  isProcessRunning(): boolean {
    return Boolean(this.child && this.child.exitCode === null && this.child.signalCode === null);
  }

  private clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleShutdown() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      if (!this.busy) {
        this.shutdown();
      }
    }, this.idleTimeoutMs);
    this.idleTimer.unref?.();
  }

  private rejectPending(err: Error) {
    if (this.pendingRejecter) {
      const fn = this.pendingRejecter;
      this.pendingReqId = null;
      this.pendingResolver = null;
      this.pendingRejecter = null;
      fn(err);
    }
  }

  shutdown(reason?: Error) {
    this.clearIdleTimer();
    const proc = this.child;
    this.child = null;
    this.readyPromise = null;
    this.rejectPending(reason ?? new Error("Transcription worker was shut down"));
    if (proc && proc.exitCode === null && proc.signalCode === null) {
      const killTree = (sig: NodeJS.Signals) => {
        if (process.platform !== "win32" && typeof proc.pid === "number" && proc.pid > 0) {
          try {
            process.kill(-proc.pid, sig);
            return;
          } catch {
            // Fall through to direct child signal if process group already exited
          }
        }
        try {
          proc.kill(sig);
        } catch {}
      };
      try {
        proc.stdin?.end();
      } catch {}
      killTree("SIGTERM");
      const killTimer = setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) {
          killTree("SIGKILL");
        }
      }, 3_000);
      killTimer.unref?.();
      proc.once("exit", () => clearTimeout(killTimer));
    }
  }

  private ensureStarted(): Promise<void> {
    if (this.isProcessRunning() && this.readyPromise) {
      return this.readyPromise;
    }
    this.shutdown();

    const workerScript = path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      "scripts",
      "phonon_worker.py",
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ workerScript)) {
      return Promise.reject(
        new Error("Speech transcription runtime is not available on this server."),
      );
    }

    const py = resolvePhononPythonExecutable();
    if (!py) {
      return Promise.reject(
        new Error("Speech transcription runtime is not installed on this server."),
      );
    }

    const modelName =
      process.env.ASR_MODEL_NAME || process.env.PHONON_MODEL_NAME || DEFAULT_ASR_MODEL_NAME;
    const quantization = process.env.ASR_QUANTIZATION || DEFAULT_ASR_QUANTIZATION;
    const language = process.env.ASR_LANGUAGE || DEFAULT_ASR_LANGUAGE;
    const vadMaxSpeechSec = process.env.ASR_VAD_MAX_SPEECH_SEC || DEFAULT_ASR_VAD_MAX_SPEECH_SEC;
    const vadMinSilenceMs = process.env.ASR_VAD_MIN_SILENCE_MS || DEFAULT_ASR_VAD_MIN_SILENCE_MS;
    const vadMergeGapSec = process.env.ASR_VAD_MERGE_GAP_SEC || DEFAULT_ASR_VAD_MERGE_GAP_SEC;
    const hasBakedAsrModels = fs.existsSync(/*turbopackIgnore: true*/ ASR_MODELS_ROOT);
    const hfHome = process.env.HF_HOME || (hasBakedAsrModels ? "/opt/asr-models/hf" : undefined);
    const xdgCacheHome =
      process.env.XDG_CACHE_HOME || (hasBakedAsrModels ? "/opt/asr-models/xdg" : undefined);
    const hostCpus = Math.max(1, os.cpus().length || 3);
    const defaultThreads = String(
      this.maxConcurrency >= 2 ? Math.min(2, hostCpus) : Math.min(3, hostCpus),
    );
    const cpuThreads = process.env.PHONON_CPU_THREADS || defaultThreads;
    const slotLabel = String(this.slotIndex + 1);

    const workerEnv: NodeJS.ProcessEnv = {
      ...process.env,
      PHONON_WORKER_SLOT: slotLabel,
      PHONON_CPU_THREADS: cpuThreads,
      ASR_MODEL_NAME: modelName,
      ASR_QUANTIZATION: quantization,
      ASR_LANGUAGE: language,
      ASR_VAD_MAX_SPEECH_SEC: vadMaxSpeechSec,
      ASR_VAD_MIN_SILENCE_MS: vadMinSilenceMs,
      ASR_VAD_MERGE_GAP_SEC: vadMergeGapSec,
      OMP_NUM_THREADS: cpuThreads,
      OPENBLAS_NUM_THREADS: cpuThreads,
      MKL_NUM_THREADS: cpuThreads,
      OMP_WAIT_POLICY: process.env.OMP_WAIT_POLICY || "PASSIVE",
      PYTHONUTF8: "1",
      PYTHONIOENCODING: "utf-8",
    };
    if (hfHome) {
      workerEnv.HF_HOME = hfHome;
    }
    if (xdgCacheHome) {
      workerEnv.XDG_CACHE_HOME = xdgCacheHome;
    }

    const proc = spawn(/*turbopackIgnore: true*/ py, [workerScript, modelName], {
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
      windowsHide: true,
      env: workerEnv,
    });
    this.child = proc;

    let stderrBuf = "";
    proc.stderr?.on("data", (chunk) => {
      stderrBuf = (stderrBuf + String(chunk)).slice(-2000);
    });

    proc.stdin?.on("error", (err) => {
      if (this.child !== proc) return;
      this.shutdown(err);
    });

    const rl = readline.createInterface({ input: proc.stdout! });

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const startTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          if (this.child === proc) this.shutdown();
          reject(new Error(`Transcription worker startup timed out. ${stderrBuf.trim()}`));
        }
      }, 90_000);

      rl.on("line", (line) => {
        if (this.child !== proc) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(line) as Record<string, unknown>;
        } catch {
          return;
        }
        if (!settled) {
          if (msg.ready) {
            settled = true;
            clearTimeout(startTimeout);
            console.info(
              `[ASR#${slotLabel}] Worker ready: model=${String(msg.model ?? modelName)} quantization=${String(msg.quantization ?? quantization)} runtime="${String(msg.runtime ?? "unknown")}" threads=${String(msg.threads ?? cpuThreads)} load=${String(msg.loadSec ?? "?")}s diarAvailable=${String(msg.diarAvailable ?? false)}`,
            );
            resolve();
          }
          return;
        }
        if (
          this.pendingResolver &&
          (!this.pendingReqId || msg.reqId === undefined || msg.reqId === this.pendingReqId)
        ) {
          const fn = this.pendingResolver;
          this.pendingReqId = null;
          this.pendingResolver = null;
          this.pendingRejecter = null;
          fn(msg);
        }
      });

      proc.on("error", (err) => {
        clearTimeout(startTimeout);
        rl.close();
        if (!settled) {
          settled = true;
          reject(err);
        }
        if (this.child !== proc) return;
        this.child = null;
        this.readyPromise = null;
        this.rejectPending(err);
      });

      proc.on("close", (code) => {
        clearTimeout(startTimeout);
        rl.close();
        const err = new Error(stderrBuf.trim() || `Transcription worker exited with code ${code}`);
        if (!settled) {
          settled = true;
          reject(err);
        }
        if (this.child !== proc) return;
        this.child = null;
        this.readyPromise = null;
        this.rejectPending(err);
      });
    });

    return this.readyPromise;
  }

  async transcribeFilePath(
    audioPath: string,
    timeoutMs = PHONON_JOB_TIMEOUT_MS,
    options?: { diarize?: boolean; verbatim?: boolean; language?: string },
  ): Promise<PhononRawResult> {
    this.clearIdleTimer();
    try {
      await this.ensureStarted();
      const proc = this.child;
      if (
        !proc ||
        !proc.stdin ||
        proc.stdin.destroyed ||
        proc.exitCode !== null ||
        proc.signalCode !== null
      ) {
        throw new Error("Transcription worker is unavailable");
      }

      const reqId = crypto.randomUUID().slice(0, 12);
      const diarize = Boolean(options?.diarize);
      const verbatim = Boolean(options?.verbatim);
      const language = options?.language ?? (process.env.ASR_LANGUAGE || DEFAULT_ASR_LANGUAGE);
      const parsed = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const reqTimeout = setTimeout(() => {
          this.shutdown(new Error("Transcription timed out"));
        }, timeoutMs);

        this.pendingReqId = reqId;
        this.pendingResolver = (msg) => {
          clearTimeout(reqTimeout);
          resolve(msg);
        };
        this.pendingRejecter = (err) => {
          clearTimeout(reqTimeout);
          reject(err);
        };

        try {
          proc.stdin!.write(
            JSON.stringify({
              reqId,
              audioPath,
              chunkSec: PHONON_CHUNK_SEC,
              diarize,
              verbatim,
              language,
            }) + "\n",
          );
        } catch (writeErr) {
          const err =
            writeErr instanceof Error
              ? writeErr
              : new Error("Failed writing to transcription worker");
          this.shutdown(err);
        }
      });

      if (!parsed.ok) {
        throw new Error(String(parsed.error || "Transcription failed"));
      }

      const text = typeof parsed.text === "string" ? parsed.text.trim() : "";
      const rawWords = Array.isArray(parsed.words) ? (parsed.words as TranscriptWord[]) : [];
      const durationSec =
        typeof parsed.durationSec === "number" && Number.isFinite(parsed.durationSec)
          ? parsed.durationSec
          : null;

      const rawTurns = Array.isArray(parsed.speaker_turns) ? parsed.speaker_turns : [];
      const speakerTurns: SpeakerTurn[] = [];
      for (const item of rawTurns) {
        if (!item || typeof item !== "object") continue;
        const t = item as Record<string, unknown>;
        const start = Number(t.start);
        const end = Number(t.end);
        const spk = t.speaker;
        if (
          !Number.isFinite(start) ||
          !Number.isFinite(end) ||
          (typeof spk !== "number" && typeof spk !== "string")
        ) {
          continue;
        }
        speakerTurns.push({ start, end, speaker: spk });
      }

      if (parsed.metrics && typeof parsed.metrics === "object") {
        const m = parsed.metrics as Record<string, unknown>;
        const diarPart =
          typeof m.diarSec === "number" && m.diarSec > 0 ? `, diar=${String(m.diarSec)}s` : "";
        const chunksPart =
          typeof m.chunks === "number" && Number.isFinite(m.chunks)
            ? `, chunks=${String(m.chunks)}`
            : "";
        console.info(
          `[ASR#${this.slotIndex + 1}] Transcribed ${durationSec ?? "?"}s audio in ${String(m.totalSec ?? "?")}s (extract=${String(m.extractSec ?? "?")}s, decode=${String(m.decodeSec ?? "?")}s${diarPart}${chunksPart}, rtf=${String(m.rtf ?? "?")}, runtime="${String(m.runtime ?? "unknown")}", threads=${String(m.threads ?? "?")})`,
        );
      }

      return { text, words: rawWords, durationSec, speakerTurns };
    } finally {
      if (this.isProcessRunning()) {
        this.scheduleIdleShutdown();
      }
    }
  }
}

/**
 * Lazy-started, idle-unloading concurrent speech transcription worker pool
 * (default PHONON_CONCURRENCY=2). Keeps RAM at 0 MB when idle, reuses the
 * primary warm worker for single jobs, spawns burst Worker 2 only when ≥ 2 jobs
 * overlap (unloading it quickly after 120s idle), and overlaps Drive downloads
 * with decoding across slots.
 */
export class PhononWorkerPool {
  readonly maxConcurrency: number;
  private readonly slots: PhononWorkerSlot[];
  private stopping = false;
  private queue: Array<{ fileAssetId: string; diarize?: boolean }> = [];
  private ephemeralQueue: EphemeralPhononJob[] = [];
  private activeFileIds = new Set<string>();
  private cancelledFileIds = new Set<string>();
  private requeueOnComplete = new Map<string, { diarize?: boolean }>();
  private hasDbBacklog = false;
  private dbPumpInFlight = false;
  private dbPumpConsecutiveFailures = 0;
  private dbPumpRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private activeFileJobs = new Map<
    string,
    { abortController: AbortController; slot: PhononWorkerSlot | null }
  >();
  private slotWaiters: Array<{
    fileAssetId: string;
    resolve: (slot: PhononWorkerSlot) => void;
    reject: (err: Error) => void;
  }> = [];

  constructor(maxConcurrency = PHONON_CONCURRENCY) {
    this.maxConcurrency = Math.min(4, Math.max(1, Math.floor(maxConcurrency) || 2));
    this.slots = Array.from(
      { length: this.maxConcurrency },
      (_, idx) => new PhononWorkerSlot(idx, this.maxConcurrency),
    );
  }

  private clearDbPumpRetryTimer(): void {
    if (this.dbPumpRetryTimer) {
      clearTimeout(this.dbPumpRetryTimer);
      this.dbPumpRetryTimer = null;
    }
  }

  shutdown(reason?: Error) {
    this.clearDbPumpRetryTimer();
    this.dbPumpConsecutiveFailures = 0;
    for (const slot of this.slots) {
      slot.shutdown(reason);
    }
  }

  /**
   * Stops all worker processes, aborts in-flight downloads, and clears pending jobs (used on SIGTERM/SIGINT).
   */
  stop(reason?: Error): void {
    this.stopping = true;
    this.clearDbPumpRetryTimer();
    this.hasDbBacklog = false;
    this.dbPumpConsecutiveFailures = 0;
    this.requeueOnComplete.clear();
    const err = reason ?? new Error("Transcription worker stopped");
    this.queue.length = 0;
    for (const fileId of this.activeFileJobs.keys()) {
      this.cancelledFileIds.add(fileId);
    }
    this.activeFileIds.clear();
    for (const job of this.activeFileJobs.values()) {
      job.abortController.abort(err);
    }
    this.activeFileJobs.clear();
    while (this.slotWaiters.length > 0) {
      const w = this.slotWaiters.shift()!;
      w.reject(err);
    }
    while (this.ephemeralQueue.length > 0) {
      const ej = this.ephemeralQueue.shift()!;
      ej.reject(err);
    }
    for (const slot of this.slots) {
      slot.busy = false;
      slot.currentFileAssetId = null;
      slot.currentKind = null;
      slot.shutdown(err);
    }
  }

  isFileActive(fileAssetId: string): boolean {
    return this.activeFileIds.has(fileAssetId);
  }

  hasPendingDbBacklog(): boolean {
    return this.hasDbBacklog || this.dbPumpInFlight;
  }

  isQueueFull(): boolean {
    return this.queue.length >= MAX_PHONON_QUEUE_SIZE;
  }

  getQueueSnapshot(): PhononQueueSnapshot {
    const runningWorkers = this.slots.filter((s) => s.isProcessRunning()).length;
    const activeWorkers = this.slots.filter((s) => s.busy).length;
    const processingFileIds = Array.from(this.activeFileJobs.keys());

    return {
      runtimeConfigured: isPhononRuntimeConfigured(),
      workerRunning: runningWorkers > 0,
      runningWorkers,
      activeWorkers,
      maxConcurrency: this.maxConcurrency,
      processingFileId: processingFileIds[0] ?? null,
      processingFileIds,
      queuedFileIds: this.queue.map((q) => q.fileAssetId),
      ephemeralQueued: this.ephemeralQueue.length,
      queueLength: this.queue.length + processingFileIds.length,
    };
  }

  cancelQueuedFile(fileAssetId: string): boolean {
    this.requeueOnComplete.delete(fileAssetId);
    const idx = this.queue.findIndex((q) => q.fileAssetId === fileAssetId);
    if (idx >= 0) {
      this.queue.splice(idx, 1);
      this.activeFileIds.delete(fileAssetId);
      return true;
    }

    const activeJob = this.activeFileJobs.get(fileAssetId);
    if (activeJob) {
      const cancelErr = new Error("Cancelled by administrator.");
      this.cancelledFileIds.add(fileAssetId);
      activeJob.abortController.abort(cancelErr);
      if (activeJob.slot) {
        activeJob.slot.shutdown(cancelErr);
      }
      return true;
    }

    const activeSlot = this.slots.find((s) => s.currentFileAssetId === fileAssetId);
    if (activeSlot) {
      this.cancelledFileIds.add(fileAssetId);
      activeSlot.shutdown(new Error("Cancelled by administrator."));
      return true;
    }

    return false;
  }

  enqueue(fileAssetId: string, options?: { diarize?: boolean; force?: boolean }): boolean {
    if (this.stopping) return false;
    if (this.activeFileIds.has(fileAssetId)) {
      const queuedItem = this.queue.find((q) => q.fileAssetId === fileAssetId);
      if (queuedItem) {
        if (options?.diarize !== undefined) {
          queuedItem.diarize = options.diarize;
        }
        return true;
      }
      if (options?.force) {
        this.requeueOnComplete.set(fileAssetId, { diarize: options.diarize });
        const activeJob = this.activeFileJobs.get(fileAssetId);
        if (activeJob) {
          const supplantErr = new Error("Superseded by forced re-transcription.");
          this.cancelledFileIds.add(fileAssetId);
          activeJob.abortController.abort(supplantErr);
          if (activeJob.slot) {
            activeJob.slot.shutdown(supplantErr);
          }
        }
      }
      return true;
    }
    if (this.queue.length >= MAX_PHONON_QUEUE_SIZE) return false;
    this.cancelledFileIds.delete(fileAssetId);
    this.requeueOnComplete.delete(fileAssetId);
    this.activeFileIds.add(fileAssetId);
    this.queue.push({ fileAssetId, diarize: options?.diarize });
    this.dispatchNext();
    return true;
  }

  /**
   * Enqueues a batch of fileAssetIds (e.g. Admin mass regeneration).
   * Fills available in-memory slots immediately and flags DB-backed backlog
   * draining so batches exceeding MAX_PHONON_QUEUE_SIZE complete smoothly.
   */
  enqueueBatch(
    fileAssetIds: readonly string[],
    options?: { diarize?: boolean },
  ): { enqueuedImmediately: number; deferredToDbBacklog: number } {
    if (this.stopping || fileAssetIds.length === 0) {
      return { enqueuedImmediately: 0, deferredToDbBacklog: 0 };
    }
    const seen = new Set<string>();
    let enqueuedImmediately = 0;
    let deferredToDbBacklog = 0;

    for (const fileAssetId of fileAssetIds) {
      if (!fileAssetId || seen.has(fileAssetId)) continue;
      seen.add(fileAssetId);
      if (this.activeFileIds.has(fileAssetId)) continue;
      if (this.queue.length < MAX_PHONON_QUEUE_SIZE) {
        this.cancelledFileIds.delete(fileAssetId);
        this.requeueOnComplete.delete(fileAssetId);
        this.activeFileIds.add(fileAssetId);
        this.queue.push({ fileAssetId, diarize: options?.diarize });
        enqueuedImmediately += 1;
      } else {
        deferredToDbBacklog += 1;
      }
    }

    if (deferredToDbBacklog > 0) {
      this.hasDbBacklog = true;
      this.dbPumpConsecutiveFailures = 0;
      this.clearDbPumpRetryTimer();
    }
    if (enqueuedImmediately > 0) {
      this.dispatchNext();
    }
    return { enqueuedImmediately, deferredToDbBacklog };
  }

  private pumpDatabaseQueue(): void {
    if (
      !this.hasDbBacklog ||
      this.dbPumpInFlight ||
      this.dbPumpRetryTimer !== null ||
      this.stopping ||
      this.queue.length >= MAX_PHONON_QUEUE_SIZE ||
      !isPhononRuntimeConfigured()
    ) {
      return;
    }
    const capacity = MAX_PHONON_QUEUE_SIZE - this.queue.length;
    if (capacity <= 0) return;

    this.dbPumpInFlight = true;
    let pumpErrored = false;
    const excludeIds = Array.from(this.activeFileIds);
    void prisma.audioTranscript
      .findMany({
        where: {
          status: "QUEUED",
          ...(excludeIds.length > 0 ? { fileAssetId: { notIn: excludeIds } } : {}),
        },
        orderBy: { updatedAt: "asc" },
        take: capacity,
        select: { fileAssetId: true },
      })
      .then((rows) => {
        this.dbPumpConsecutiveFailures = 0;
        if (this.stopping) return;
        if (rows.length < capacity) {
          this.hasDbBacklog = false;
        }
        let added = 0;
        for (const row of rows) {
          if (this.activeFileIds.has(row.fileAssetId)) continue;
          if (this.queue.length >= MAX_PHONON_QUEUE_SIZE) {
            this.hasDbBacklog = true;
            break;
          }
          this.cancelledFileIds.delete(row.fileAssetId);
          this.activeFileIds.add(row.fileAssetId);
          this.queue.push({ fileAssetId: row.fileAssetId });
          added += 1;
        }
        if (added > 0) {
          this.dispatchNext();
        }
      })
      .catch((err) => {
        pumpErrored = true;
        this.dbPumpConsecutiveFailures += 1;
        console.error(
          `[ASR] Failed to refill queued transcripts from database (attempt ${this.dbPumpConsecutiveFailures}/${MAX_DB_PUMP_FAILURES}):`,
          err,
        );
        if (this.stopping) return;
        if (this.dbPumpConsecutiveFailures >= MAX_DB_PUMP_FAILURES) {
          console.error(
            "[ASR] Pausing database queue backlog drain after repeated failures.",
          );
          this.hasDbBacklog = false;
          return;
        }
        const delayMs = Math.min(60_000, 2000 * 2 ** (this.dbPumpConsecutiveFailures - 1));
        this.clearDbPumpRetryTimer();
        this.dbPumpRetryTimer = setTimeout(() => {
          this.dbPumpRetryTimer = null;
          this.pumpDatabaseQueue();
        }, delayMs);
        this.dbPumpRetryTimer.unref?.();
      })
      .finally(() => {
        this.dbPumpInFlight = false;
        if (
          !pumpErrored &&
          this.hasDbBacklog &&
          !this.stopping &&
          this.queue.length === 0 &&
          this.activeFileJobs.size < this.maxConcurrency
        ) {
          this.pumpDatabaseQueue();
        }
      });
  }

  /**
   * High-priority short audio transcription (e.g. Vocabulary Shadowing pronunciation check).
   * Runs ahead of queued background file jobs on whichever worker slot is available first.
   */
  transcribeEphemeralAudio(audioPath: string, timeoutMs = 30_000): Promise<PhononRawResult> {
    if (this.stopping) {
      return Promise.reject(
        new AuthError(409, "Speech service is restarting. Please try again shortly."),
      );
    }
    if (this.ephemeralQueue.length >= 6) {
      return Promise.reject(
        new AuthError(409, "Speech check is busy right now. Please try again in a few seconds."),
      );
    }
    return new Promise<PhononRawResult>((resolve, reject) => {
      this.ephemeralQueue.push({ audioPath, timeoutMs, resolve, reject });
      this.dispatchNext();
    });
  }

  /**
   * Picks an idle worker slot, strongly preferring an already-warm process
   * so single jobs never wake burst workers unnecessarily.
   */
  private acquireIdleSlot(): PhononWorkerSlot | null {
    const warm = this.slots.find((s) => !s.busy && s.isProcessRunning());
    if (warm) return warm;
    return this.slots.find((s) => !s.busy) ?? null;
  }

  private busyEphemeralCount(): number {
    return this.slots.filter((s) => s.busy && s.currentKind === "ephemeral").length;
  }

  private waitForIdleSlot(
    fileAssetId: string,
    signal: AbortSignal,
  ): Promise<PhononWorkerSlot> {
    if (signal.aborted) {
      return Promise.reject(
        signal.reason instanceof Error ? signal.reason : new Error("Transcription cancelled."),
      );
    }
    if (this.ephemeralQueue.length === 0) {
      const immediate = this.acquireIdleSlot();
      if (immediate) {
        immediate.busy = true;
        immediate.currentKind = "file";
        immediate.currentFileAssetId = fileAssetId;
        return Promise.resolve(immediate);
      }
    }
    return new Promise<PhononWorkerSlot>((resolve, reject) => {
      const waiter = {
        fileAssetId,
        resolve: (slot: PhononWorkerSlot) => {
          signal.removeEventListener("abort", onAbort);
          resolve(slot);
        },
        reject: (err: Error) => {
          signal.removeEventListener("abort", onAbort);
          reject(err);
        },
      };
      const onAbort = () => {
        const idx = this.slotWaiters.indexOf(waiter);
        if (idx >= 0) {
          this.slotWaiters.splice(idx, 1);
        }
        reject(
          signal.reason instanceof Error ? signal.reason : new Error("Transcription cancelled."),
        );
      };
      signal.addEventListener("abort", onAbort, { once: true });
      this.slotWaiters.push(waiter);
      this.dispatchNext();
    });
  }

  private dispatchNext(): void {
    if (this.stopping) return;
    // 1. Prioritize interactive ephemeral shadowing checks on any free worker slot.
    while (this.ephemeralQueue.length > 0) {
      const slot = this.acquireIdleSlot();
      if (!slot) break;
      const eJob = this.ephemeralQueue.shift()!;
      slot.busy = true;
      slot.currentKind = "ephemeral";
      slot.currentFileAssetId = null;
      void this.runEphemeralOnSlot(slot, eJob);
    }

    // 2. Wake any already-materialized file job waiting for a worker slot.
    while (this.slotWaiters.length > 0) {
      const slot = this.acquireIdleSlot();
      if (!slot) break;
      const waiter = this.slotWaiters.shift()!;
      slot.busy = true;
      slot.currentKind = "file";
      slot.currentFileAssetId = waiter.fileAssetId;
      waiter.resolve(slot);
    }

    // 3. Start queued file jobs up to maxConcurrency without pinning a burst Python worker
    //    until remote Drive downloads finish materializing on local disk.
    while (
      this.queue.length > 0 &&
      this.activeFileJobs.size + this.busyEphemeralCount() < this.maxConcurrency
    ) {
      const job = this.queue.shift()!;
      const abortController = new AbortController();
      this.activeFileJobs.set(job.fileAssetId, { abortController, slot: null });
      void this.runFileJob(job.fileAssetId, abortController, job.diarize);
    }

    // 4. Refill in-memory queue from persisted DB backlog when mass-regenerating > MAX_PHONON_QUEUE_SIZE.
    if (this.hasDbBacklog && this.queue.length < MAX_PHONON_QUEUE_SIZE) {
      this.pumpDatabaseQueue();
    }
  }

  private async runEphemeralOnSlot(
    slot: PhononWorkerSlot,
    eJob: EphemeralPhononJob,
  ): Promise<void> {
    try {
      // Vocab shadowing clips are short single-speaker checks: never run speaker diarization or verbatim fillers.
      const res = await slot.transcribeFilePath(eJob.audioPath, eJob.timeoutMs, {
        diarize: false,
        verbatim: false,
      });
      eJob.resolve(res);
    } catch (err) {
      if (err instanceof AuthError) {
        eJob.reject(err);
      } else {
        console.error(`[ASR#${slot.slotIndex + 1}] Ephemeral transcription failed:`, err);
        const rawMsg = err instanceof Error ? err.message : "Transcription failed";
        eJob.reject(new Error(sanitizeTranscriptionError(rawMsg)));
      }
    } finally {
      slot.busy = false;
      slot.currentKind = null;
      slot.currentFileAssetId = null;
      this.dispatchNext();
    }
  }

  private async runFileJob(
    fileAssetId: string,
    abortController: AbortController,
    diarizeOverride?: boolean,
  ): Promise<void> {
    try {
      await this.processJob(fileAssetId, abortController, diarizeOverride);
    } finally {
      const activeJob = this.activeFileJobs.get(fileAssetId);
      if (activeJob?.slot) {
        activeJob.slot.busy = false;
        activeJob.slot.currentKind = null;
        activeJob.slot.currentFileAssetId = null;
        activeJob.slot = null;
      }
      this.activeFileJobs.delete(fileAssetId);
      this.activeFileIds.delete(fileAssetId);
      this.cancelledFileIds.delete(fileAssetId);
      const pendingRequeue = this.requeueOnComplete.get(fileAssetId);
      if (pendingRequeue) {
        this.requeueOnComplete.delete(fileAssetId);
        if (!this.stopping) {
          this.activeFileIds.add(fileAssetId);
          this.queue.push({ fileAssetId, diarize: pendingRequeue.diarize });
        }
      }
      this.dispatchNext();
    }
  }

  private async processJob(
    fileAssetId: string,
    abortController: AbortController,
    diarizeOverride?: boolean,
  ): Promise<void> {
    let cleanup: (() => Promise<void>) | null = null;
    let slot: PhononWorkerSlot | null = null;
    try {
      const [asset, currentRow] = await Promise.all([
        prisma.fileAsset.findUnique({
          where: { id: fileAssetId },
          select: {
            id: true,
            category: true,
            storageProvider: true,
            storageKey: true,
            originalName: true,
            durationSec: true,
          },
        }),
        prisma.audioTranscript.findUnique({
          where: { fileAssetId },
          select: { editedByTeacher: true, status: true },
        }),
      ]);
      if (!asset) return;

      if (
        this.stopping ||
        this.cancelledFileIds.has(fileAssetId) ||
        abortController.signal.aborted
      ) {
        return;
      }

      // Never clobber manual teacher edits if a teacher saved edits while this job was queued.
      if (currentRow?.editedByTeacher && currentRow.status === "READY") {
        return;
      }

      if (currentRow) {
        const marked = await prisma.audioTranscript.updateMany({
          where: { fileAssetId, status: "QUEUED", editedByTeacher: false },
          data: { status: "PROCESSING", errorMessage: null },
        });
        if (marked.count === 0) return;
      } else {
        await prisma.audioTranscript.create({
          data: {
            fileAssetId,
            status: "PROCESSING",
            errorMessage: null,
            editedByTeacher: false,
          },
        });
      }

      // Materialize remote Drive assets BEFORE claiming/waking a burst Python worker so if
      // the primary warm worker finishes in the meantime, we reuse it with zero extra RAM.
      const materialized = await materializeFileAssetForAsr(asset, {
        signal: abortController.signal,
      });
      cleanup = materialized.cleanup;

      if (this.stopping || this.cancelledFileIds.has(fileAssetId) || abortController.signal.aborted) return;

      slot = await this.waitForIdleSlot(fileAssetId, abortController.signal);
      const jobEntry = this.activeFileJobs.get(fileAssetId);
      if (jobEntry) {
        jobEntry.slot = slot;
      }

      if (this.stopping || this.cancelledFileIds.has(fileAssetId) || abortController.signal.aborted) return;

      let diarize = false;
      if (diarizeOverride !== undefined) {
        diarize = diarizeOverride;
      } else if (shouldDiarizeFileAsset(asset)) {
        const siteSettings = await getSiteSettings().catch(() => null);
        diarize = siteSettings ? siteSettings.enableSpeakerDiarization : true;
      }
      const verbatim = shouldUseVerbatimMode(asset);
      const raw = await slot.transcribeFilePath(materialized.localPath, PHONON_JOB_TIMEOUT_MS, {
        diarize,
        verbatim,
      });
      if (this.stopping || this.cancelledFileIds.has(fileAssetId) || abortController.signal.aborted) return;

      const baseSegments = buildSegmentsFromWords(
        raw.words,
        raw.text,
        raw.durationSec ?? asset.durationSec,
      );
      const segments =
        diarize && raw.speakerTurns && raw.speakerTurns.length > 0
          ? applySpeakerTurnsToSegments(baseSegments, raw.speakerTurns)
          : baseSegments;
      const fullText = raw.text || segments.map((s) => s.text).join(" ");

      // Guard against overwriting teacher edits, admin cancellations, or forced requeues.
      await prisma.audioTranscript.updateMany({
        where: { fileAssetId, status: "PROCESSING", editedByTeacher: false },
        data: {
          status: "READY",
          fullText,
          segmentsJson: JSON.stringify(segments),
          durationSec: raw.durationSec ?? asset.durationSec ?? null,
          errorMessage: null,
          editedByTeacher: false,
        },
      });

      if (raw.durationSec && !asset.durationSec) {
        await prisma.fileAsset
          .update({ where: { id: fileAssetId }, data: { durationSec: raw.durationSec } })
          .catch(() => {});
      }
    } catch (err) {
      if (this.stopping || this.cancelledFileIds.has(fileAssetId)) {
        return;
      }
      const slotLabel = slot ? `#${slot.slotIndex + 1}` : "";
      console.error(`[ASR${slotLabel}] Transcription failed for file ${fileAssetId}:`, err);
      const rawMsg = err instanceof Error ? err.message : "Transcription failed";
      const safeMsg = sanitizeTranscriptionError(rawMsg);
      const existing = await prisma.audioTranscript
        .findUnique({
          where: { fileAssetId },
          select: { editedByTeacher: true, status: true },
        })
        .catch(() => null);
      if (existing?.editedByTeacher && existing.status === "READY") {
        return;
      }
      if (existing) {
        await prisma.audioTranscript
          .updateMany({
            where: {
              fileAssetId,
              status: { in: ["QUEUED", "PROCESSING"] },
              editedByTeacher: false,
            },
            data: { status: "FAILED", errorMessage: safeMsg },
          })
          .catch(() => {});
      } else {
        await prisma.audioTranscript
          .create({
            data: {
              fileAssetId,
              status: "FAILED",
              errorMessage: safeMsg,
            },
          })
          .catch(() => {});
      }
    } finally {
      if (slot) {
        slot.busy = false;
        slot.currentKind = null;
        slot.currentFileAssetId = null;
        const jobEntry = this.activeFileJobs.get(fileAssetId);
        if (jobEntry && jobEntry.slot === slot) {
          jobEntry.slot = null;
        }
        this.dispatchNext();
      }
      if (cleanup) {
        await cleanup().catch(() => {});
      }
    }
  }
}

export function sanitizeTranscriptionError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("not installed") || lower.includes("not available") || lower.includes("enoent")) {
    return "Automatic transcription is not available in this server environment.";
  }
  if (lower.includes("no audio track")) {
    return "No audio track was detected in this file.";
  }
  if (lower.includes("timed out")) {
    return "Transcription timed out. Please try again with a shorter recording.";
  }
  if (lower.includes("missing on server")) {
    return "The media file could not be found on server storage.";
  }
  return "Unable to transcribe this media file right now. Please try again later.";
}

const globalForPhonon = globalThis as typeof globalThis & {
  __vibelmsPhononPool?: PhononWorkerPool;
};

export const phononPool =
  globalForPhonon.__vibelmsPhononPool ??
  (globalForPhonon.__vibelmsPhononPool = new PhononWorkerPool());

/**
 * Recovers orphaned QUEUED/PROCESSING AudioTranscript rows left behind by an
 * unclean container restart (invoked on server boot from `src/instrumentation.ts`).
 */
export async function recoverOrphanedAsrJobs(): Promise<number> {
  const stuck = await prisma.audioTranscript.findMany({
    where: { status: { in: ["QUEUED", "PROCESSING"] } },
    select: { fileAssetId: true },
  });
  const orphanedIds = stuck
    .map((r) => r.fileAssetId)
    .filter((id) => !phononPool.isFileActive(id));
  if (orphanedIds.length === 0) return 0;

  const res = await prisma.audioTranscript.updateMany({
    where: {
      fileAssetId: { in: orphanedIds },
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    data: {
      status: "FAILED",
      errorMessage: "Transcription was interrupted by a server restart. Please try again.",
    },
  });
  return res.count;
}

export function serializeAudioTranscript(row: {
  id: string;
  fileAssetId: string;
  status: string;
  fullText: string;
  segmentsJson: string;
  durationSec: number | null;
  errorMessage: string | null;
  editedByTeacher: boolean;
  updatedAt: Date;
}): SerializedAudioTranscript {
  const status =
    row.status === "QUEUED" ||
    row.status === "PROCESSING" ||
    row.status === "READY" ||
    row.status === "FAILED"
      ? (row.status as TranscriptStatus)
      : "FAILED";
  return {
    id: row.id,
    fileAssetId: row.fileAssetId,
    status,
    fullText: row.fullText,
    segments: parseSegmentsJson(row.segmentsJson),
    durationSec: row.durationSec,
    errorMessage: row.errorMessage,
    editedByTeacher: row.editedByTeacher,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Fetches an existing AudioTranscript and marks stale in-progress jobs
 * (e.g. from a container restart) as FAILED so teachers can retry cleanly.
 */
export async function getAudioTranscriptForFile(
  fileAssetId: string,
): Promise<SerializedAudioTranscript | null> {
  const row = await prisma.audioTranscript.findUnique({ where: { fileAssetId } });
  if (!row) return null;

  const isDeferredQueuedBacklog =
    row.status === "QUEUED" && phononPool.hasPendingDbBacklog();

  const isStaleInProgress =
    (row.status === "QUEUED" || row.status === "PROCESSING") &&
    !isDeferredQueuedBacklog &&
    !phononPool.isFileActive(fileAssetId) &&
    Date.now() - row.updatedAt.getTime() > STALE_PROCESSING_MS;

  if (isStaleInProgress) {
    const recovered = await prisma.audioTranscript.update({
      where: { fileAssetId },
      data: {
        status: "FAILED",
        errorMessage: "Transcription was interrupted by a server restart. Please try again.",
      },
    });
    return serializeAudioTranscript(recovered);
  }

  return serializeAudioTranscript(row);
}

/**
 * Enqueues an on-demand transcription job for a FileAsset.
 */
export async function enqueueFileTranscription(
  fileAssetId: string,
  options?: { force?: boolean; diarize?: boolean },
): Promise<SerializedAudioTranscript> {
  const [asset, existing] = await Promise.all([
    prisma.fileAsset.findUnique({
      where: { id: fileAssetId },
      select: { id: true, category: true, mimeType: true },
    }),
    prisma.audioTranscript.findUnique({ where: { fileAssetId } }),
  ]);

  if (!asset) {
    throw new AuthError(404, "File not found.");
  }
  if (!isTranscribableMediaAsset(asset)) {
    throw new AuthError(400, "Only audio and video files can be transcribed.");
  }

  if (existing) {
    const active = phononPool.isFileActive(fileAssetId);
    if (
      active &&
      !options?.force &&
      (existing.status === "QUEUED" || existing.status === "PROCESSING")
    ) {
      return serializeAudioTranscript(existing);
    }
    if (!options?.force && existing.status === "READY" && existing.fullText.trim()) {
      return serializeAudioTranscript(existing);
    }
  }

  const queueFullMsg =
    "The transcription queue is currently full. Please try again in a few minutes.";
  if (!phononPool.isFileActive(fileAssetId) && phononPool.isQueueFull()) {
    throw new AuthError(409, queueFullMsg);
  }

  const row = await prisma.audioTranscript.upsert({
    where: { fileAssetId },
    create: {
      fileAssetId,
      status: "QUEUED",
      errorMessage: null,
      editedByTeacher: false,
    },
    update: {
      status: "QUEUED",
      errorMessage: null,
      ...(options?.force ? { editedByTeacher: false } : {}),
    },
  });

  const shouldForceRequeue = Boolean(options?.force || existing?.status === "FAILED");
  const accepted = phononPool.enqueue(fileAssetId, {
    diarize: options?.diarize,
    force: shouldForceRequeue,
  });
  if (!accepted) {
    await prisma.audioTranscript
      .updateMany({
        where: { fileAssetId, status: "QUEUED", editedByTeacher: false },
        data: { status: "FAILED", errorMessage: queueFullMsg },
      })
      .catch(() => {});
    throw new AuthError(409, queueFullMsg);
  }

  return serializeAudioTranscript(row);
}

/**
 * Re-queues eligible READY and FAILED transcripts for mass regeneration (e.g. after
 * upgrading timestamp or speaker-label extraction), leaving currently QUEUED or
 * PROCESSING jobs undisturbed and preserving manually teacher-edited transcripts
 * unless `includeTeacherEdited: true` is explicitly requested.
 */
export async function regenerateAllTranscripts(options?: {
  includeTeacherEdited?: boolean;
}): Promise<{
  queued: number;
  queuedCount: number;
  skippedActive: number;
  skippedEdited: number;
  enqueuedImmediately: number;
  deferredToDbBacklog: number;
}> {
  if (!isPhononRuntimeConfigured()) {
    throw new AuthError(
      503 as unknown as AuthError["status"],
      "Automatic transcription service is currently unavailable.",
    );
  }

  const includeTeacherEdited = options?.includeTeacherEdited === true;
  const rows = await prisma.audioTranscript.findMany({
    orderBy: { updatedAt: "asc" },
    select: {
      fileAssetId: true,
      status: true,
      editedByTeacher: true,
      fileAsset: {
        select: { category: true, mimeType: true },
      },
    },
  });

  const targetIds: string[] = [];
  let skippedActive = 0;
  let skippedEdited = 0;

  for (const row of rows) {
    if (!row.fileAsset || !isTranscribableMediaAsset(row.fileAsset)) continue;
    if (row.status === "QUEUED" || row.status === "PROCESSING") {
      skippedActive += 1;
      continue;
    }
    if (row.status === "READY" || row.status === "FAILED") {
      if (!includeTeacherEdited && row.editedByTeacher) {
        skippedEdited += 1;
        continue;
      }
      targetIds.push(row.fileAssetId);
    }
  }

  if (targetIds.length === 0) {
    return {
      queued: 0,
      queuedCount: 0,
      skippedActive,
      skippedEdited,
      enqueuedImmediately: 0,
      deferredToDbBacklog: 0,
    };
  }

  const updated = await prisma.audioTranscript.updateMany({
    where: {
      fileAssetId: { in: targetIds },
      status: { in: ["READY", "FAILED"] },
      ...(includeTeacherEdited ? {} : { editedByTeacher: false }),
    },
    data: {
      status: "QUEUED",
      errorMessage: null,
      ...(includeTeacherEdited ? { editedByTeacher: false } : {}),
    },
  });

  const queued = typeof updated?.count === "number" ? updated.count : targetIds.length;
  const { enqueuedImmediately, deferredToDbBacklog } =
    queued > 0
      ? phononPool.enqueueBatch(targetIds)
      : { enqueuedImmediately: 0, deferredToDbBacklog: 0 };

  return {
    queued,
    queuedCount: queued,
    skippedActive,
    skippedEdited,
    enqueuedImmediately,
    deferredToDbBacklog,
  };
}

/**
 * Best-effort automatic background transcription right after a teacher/admin
 * uploads an audio or video asset. Never throws or fails the upload response.
 */
export async function maybeAutoEnqueueFileTranscription(
  fileAssetId: string,
  options: {
    category: string;
    autoTranscribe: boolean;
    transcriptionEnabled: boolean;
  },
): Promise<boolean> {
  if (!options.autoTranscribe || !options.transcriptionEnabled) return false;
  if (options.category !== "AUDIO" && options.category !== "VIDEO") return false;
  if (!isPhononRuntimeConfigured()) return false;
  if (!phononPool.isFileActive(fileAssetId) && phononPool.isQueueFull()) return false;
  try {
    await enqueueFileTranscription(fileAssetId);
    return true;
  } catch (err) {
    console.error("[ASR] Auto-transcription enqueue failed:", err);
    return false;
  }
}
