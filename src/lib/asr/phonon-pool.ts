import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";
import { prisma } from "@/lib/db";
import { materializeFileAssetForAsr } from "./file-materializer";
import {
  buildSegmentsFromWords,
  parseSegmentsJson,
  type SerializedAudioTranscript,
  type TranscriptStatus,
  type TranscriptWord,
} from "./segments";

const PHONON_IDLE_TIMEOUT_MS =
  Math.max(30, Number(process.env.PHONON_IDLE_TIMEOUT_SEC ?? "300")) * 1000;
const PHONON_JOB_TIMEOUT_MS =
  Math.max(60, Number(process.env.PHONON_JOB_TIMEOUT_SEC ?? "900")) * 1000;
const PHONON_CHUNK_SEC = Math.max(60, Number(process.env.PHONON_CHUNK_SEC ?? "480"));
const STALE_PROCESSING_MS = 20 * 60 * 1000;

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

interface PhononRawResult {
  text: string;
  words: TranscriptWord[];
  durationSec: number | null;
}

/**
 * Lazy-started, idle-unloading single-job speech transcription worker.
 * Keeps RAM at 0 MB when idle and serializes transcription jobs so CPU & RAM
 * stay bounded on a 3 vCPU / 6 GB VPS.
 */
class PhononWorkerPool {
  private child: ChildProcess | null = null;
  private readyPromise: Promise<void> | null = null;
  private pendingReqId: string | null = null;
  private pendingResolver: ((parsed: Record<string, unknown>) => void) | null = null;
  private pendingRejecter: ((err: Error) => void) | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  private queue: Array<{ fileAssetId: string }> = [];
  private activeFileIds = new Set<string>();
  private draining = false;

  private clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleShutdown() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.shutdown();
    }, PHONON_IDLE_TIMEOUT_MS);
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
      try {
        proc.stdin?.end();
      } catch {}
      try {
        proc.kill("SIGTERM");
      } catch {}
      const killTimer = setTimeout(() => {
        if (proc.exitCode === null && proc.signalCode === null) {
          try {
            proc.kill("SIGKILL");
          } catch {}
        }
      }, 3_000);
      killTimer.unref?.();
      proc.once("exit", () => clearTimeout(killTimer));
    }
  }

  isFileActive(fileAssetId: string): boolean {
    return this.activeFileIds.has(fileAssetId);
  }

  private ensureStarted(): Promise<void> {
    if (
      this.child &&
      this.child.exitCode === null &&
      this.child.signalCode === null &&
      this.readyPromise
    ) {
      return this.readyPromise;
    }
    this.shutdown();

    const workerScript = path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      "scripts",
      "phonon_worker.py",
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ workerScript)) {
      return Promise.reject(new Error("Speech transcription runtime is not available on this server."));
    }

    const py = resolvePhononPythonExecutable();
    if (!py) {
      return Promise.reject(new Error("Speech transcription runtime is not installed on this server."));
    }

    const modelName = process.env.PHONON_MODEL_NAME || "phonon-2.5-en";
    const cpuThreads = process.env.PHONON_CPU_THREADS || process.env.FERMION_CPU_THREADS || "2";
    const proc = spawn(/*turbopackIgnore: true*/ py, [workerScript, modelName], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: {
        ...process.env,
        PHONON_CPU_THREADS: cpuThreads,
        FERMION_CPU_THREADS: cpuThreads,
        OMP_NUM_THREADS: cpuThreads,
        OPENBLAS_NUM_THREADS: cpuThreads,
        MKL_NUM_THREADS: cpuThreads,
        TORCH_NUM_THREADS: cpuThreads,
      },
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

  private async transcribeFilePath(audioPath: string): Promise<PhononRawResult> {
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
      const parsed = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const reqTimeout = setTimeout(() => {
          this.shutdown(new Error("Transcription timed out"));
        }, PHONON_JOB_TIMEOUT_MS);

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
            JSON.stringify({ reqId, audioPath, chunkSec: PHONON_CHUNK_SEC }) + "\n",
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

      return { text, words: rawWords, durationSec };
    } finally {
      if (this.child && this.child.exitCode === null && this.child.signalCode === null) {
        this.scheduleIdleShutdown();
      }
    }
  }

  enqueue(fileAssetId: string): void {
    if (this.activeFileIds.has(fileAssetId)) return;
    this.activeFileIds.add(fileAssetId);
    this.queue.push({ fileAssetId });
    void this.drainQueue();
  }

  private async drainQueue(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const job = this.queue.shift()!;
        try {
          await this.processJob(job.fileAssetId);
        } finally {
          this.activeFileIds.delete(job.fileAssetId);
        }
      }
    } finally {
      this.draining = false;
    }
  }

  private async processJob(fileAssetId: string): Promise<void> {
    let cleanup: (() => Promise<void>) | null = null;
    try {
      const asset = await prisma.fileAsset.findUnique({
        where: { id: fileAssetId },
        select: {
          id: true,
          storageProvider: true,
          storageKey: true,
          originalName: true,
          durationSec: true,
        },
      });
      if (!asset) return;

      await prisma.audioTranscript.upsert({
        where: { fileAssetId },
        create: {
          fileAssetId,
          status: "PROCESSING",
          errorMessage: null,
        },
        update: {
          status: "PROCESSING",
          errorMessage: null,
        },
      });

      const materialized = await materializeFileAssetForAsr(asset);
      cleanup = materialized.cleanup;

      const raw = await this.transcribeFilePath(materialized.localPath);
      const segments = buildSegmentsFromWords(raw.words, raw.text, raw.durationSec ?? asset.durationSec);
      const fullText = raw.text || segments.map((s) => s.text).join(" ");

      await prisma.audioTranscript.update({
        where: { fileAssetId },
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
      const rawMsg = err instanceof Error ? err.message : "Transcription failed";
      const safeMsg = sanitizeTranscriptionError(rawMsg);
      await prisma.audioTranscript
        .upsert({
          where: { fileAssetId },
          create: {
            fileAssetId,
            status: "FAILED",
            errorMessage: safeMsg,
          },
          update: {
            status: "FAILED",
            errorMessage: safeMsg,
          },
        })
        .catch(() => {});
    } finally {
      if (cleanup) {
        await cleanup().catch(() => {});
      }
    }
  }
}

function sanitizeTranscriptionError(raw: string): string {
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

  const isStaleInProgress =
    (row.status === "QUEUED" || row.status === "PROCESSING") &&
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
  options?: { force?: boolean },
): Promise<SerializedAudioTranscript> {
  const existing = await prisma.audioTranscript.findUnique({ where: { fileAssetId } });
  if (existing) {
    const active = phononPool.isFileActive(fileAssetId);
    if (active && (existing.status === "QUEUED" || existing.status === "PROCESSING")) {
      return serializeAudioTranscript(existing);
    }
    if (!options?.force && existing.status === "READY" && existing.fullText.trim()) {
      return serializeAudioTranscript(existing);
    }
  }

  const row = await prisma.audioTranscript.upsert({
    where: { fileAssetId },
    create: {
      fileAssetId,
      status: "QUEUED",
      errorMessage: null,
    },
    update: {
      status: "QUEUED",
      errorMessage: null,
    },
  });

  phononPool.enqueue(fileAssetId);
  return serializeAudioTranscript(row);
}
