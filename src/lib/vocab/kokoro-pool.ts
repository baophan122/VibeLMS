import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";

export const DEFAULT_KOKORO_IDLE_TIMEOUT_SEC = 600;
export const MIN_KOKORO_IDLE_TIMEOUT_SEC = 30;

export function parseKokoroIdleTimeoutMs(raw: string | undefined): number {
  const trimmed = raw?.trim();
  const parsed = trimmed ? Number(trimmed) : Number.NaN;
  const seconds =
    Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_KOKORO_IDLE_TIMEOUT_SEC;
  return Math.max(MIN_KOKORO_IDLE_TIMEOUT_SEC, seconds) * 1000;
}

const KOKORO_IDLE_TIMEOUT_MS = parseKokoroIdleTimeoutMs(
  process.env.KOKORO_IDLE_TIMEOUT_SEC,
);
const MAX_HIGH_QUEUE_SIZE = 64;
const MAX_LOW_QUEUE_SIZE = 200;

export function resolvePythonExecutable(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      for (const ver of ["Python313", "Python312", "Python311"]) {
        const candidate = path.join(localAppData, "Programs", "Python", ver, "python.exe");
        if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) return candidate;
      }
    }
    return "python";
  }
  return "python3";
}

interface QueuedTask {
  priority: "high" | "low";
  run: () => Promise<void>;
  reject: (err: Error) => void;
}

/**
 * Lazy-started, idle-unloading Kokoro-82M ONNX worker shared across
 * pronunciation synthesis (/api/tts) and UK/US IPA phonemization.
 */
class KokoroWorkerPool {
  private child: ChildProcess | null = null;
  private readyPromise: Promise<void> | null = null;
  private pendingReqId: string | null = null;
  private pendingResolver: ((parsed: Record<string, unknown>) => void) | null = null;
  private pendingRejecter: ((err: Error) => void) | null = null;
  private highQueue: QueuedTask[] = [];
  private lowQueue: QueuedTask[] = [];
  private draining = false;
  private stopping = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private modelKey = "";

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
    }, KOKORO_IDLE_TIMEOUT_MS);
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

  private shutdown(reason?: Error) {
    this.clearIdleTimer();
    const proc = this.child;
    this.child = null;
    this.readyPromise = null;
    this.modelKey = "";
    this.rejectPending(reason ?? new Error("Kokoro worker was shut down"));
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

  /**
   * Stops the worker process and rejects all queued tasks (used on SIGTERM/SIGINT).
   */
  stop(reason?: Error): void {
    this.stopping = true;
    const err = reason ?? new Error("Kokoro worker stopped");
    const queued = [...this.highQueue, ...this.lowQueue];
    this.highQueue.length = 0;
    this.lowQueue.length = 0;
    for (const task of queued) {
      task.reject(err);
    }
    this.shutdown(err);
  }

  private ensureStarted(modelPath: string, voicesPath: string): Promise<void> {
    const key = `${modelPath}|${voicesPath}`;
    if (
      this.child &&
      this.child.exitCode === null &&
      this.child.signalCode === null &&
      this.readyPromise &&
      this.modelKey === key
    ) {
      return this.readyPromise;
    }
    this.shutdown();

    const workerScript = path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      "scripts",
      "kokoro_worker.py",
    );
    if (!fs.existsSync(/*turbopackIgnore: true*/ workerScript)) {
      return Promise.reject(new Error("Kokoro worker script not found"));
    }

    const py = resolvePythonExecutable();
    const cpuThreads = process.env.KOKORO_CPU_THREADS || "2";
    const proc = spawn(/*turbopackIgnore: true*/ py, [workerScript, modelPath, voicesPath], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: {
        ...process.env,
        KOKORO_CPU_THREADS: cpuThreads,
        OMP_NUM_THREADS: cpuThreads,
        OPENBLAS_NUM_THREADS: cpuThreads,
        MKL_NUM_THREADS: cpuThreads,
        ORT_NUM_THREADS: cpuThreads,
        OMP_WAIT_POLICY: process.env.OMP_WAIT_POLICY || "PASSIVE",
        PYTHONUTF8: "1",
        PYTHONIOENCODING: "utf-8",
      },
    });
    this.child = proc;
    this.modelKey = key;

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
          if (this.child === proc) {
            this.shutdown();
          }
          reject(new Error(`Kokoro worker startup timed out. ${stderrBuf.trim()}`));
        }
      }, 30_000);

      rl.on("line", (line) => {
        if (this.child !== proc) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(line) as Record<string, unknown>;
        } catch {
          // Ignore stray non-JSON stdout lines from native libraries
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
        // Correlate by reqId so stray or stale messages can never desynchronize responses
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
        this.modelKey = "";
        this.rejectPending(err);
      });

      proc.on("close", (code) => {
        clearTimeout(startTimeout);
        rl.close();
        const err = new Error(stderrBuf.trim() || `Kokoro worker exited with code ${code}`);
        if (!settled) {
          settled = true;
          reject(err);
        }
        if (this.child !== proc) return;
        this.child = null;
        this.readyPromise = null;
        this.modelKey = "";
        this.rejectPending(err);
      });
    });

    return this.readyPromise;
  }

  private async drainQueue() {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.highQueue.length > 0 || this.lowQueue.length > 0) {
        const next = this.highQueue.shift() ?? this.lowQueue.shift();
        if (!next) break;
        await next.run();
      }
    } finally {
      this.draining = false;
    }
  }

  private sendRequest<T>(
    modelPath: string,
    voicesPath: string,
    payload: Record<string, unknown>,
    priority: "high" | "low",
  ): Promise<T> {
    if (this.stopping) {
      return Promise.reject(new Error("Kokoro worker is shutting down."));
    }
    if (priority === "high" && this.highQueue.length >= MAX_HIGH_QUEUE_SIZE) {
      return Promise.reject(new Error("Pronunciation queue is busy. Please try again shortly."));
    }
    if (priority === "low" && this.lowQueue.length >= MAX_LOW_QUEUE_SIZE) {
      return Promise.reject(new Error("Background pronunciation queue is full."));
    }

    return new Promise<T>((outerResolve, outerReject) => {
      const task: QueuedTask = {
        priority,
        reject: outerReject,
        run: async () => {
          this.clearIdleTimer();
          try {
            await this.ensureStarted(modelPath, voicesPath);
            const proc = this.child;
            if (
              !proc ||
              !proc.stdin ||
              proc.stdin.destroyed ||
              proc.exitCode !== null ||
              proc.signalCode !== null
            ) {
              throw new Error("Kokoro worker is unavailable");
            }
            const reqId = crypto.randomUUID().slice(0, 12);
            const parsed = await new Promise<Record<string, unknown>>((resolve, reject) => {
              const reqTimeout = setTimeout(() => {
                this.shutdown(new Error("Kokoro worker request timed out"));
              }, 30_000);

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
                proc.stdin!.write(JSON.stringify({ ...payload, reqId }) + "\n");
              } catch (writeErr) {
                const err =
                  writeErr instanceof Error
                    ? writeErr
                    : new Error("Failed writing to Kokoro worker");
                this.shutdown(err);
              }
            });

            if (!parsed.ok) {
              throw new Error(String(parsed.error || "Kokoro worker request failed"));
            }
            outerResolve(parsed as T);
          } catch (err) {
            outerReject(err);
          } finally {
            if (this.child && this.child.exitCode === null && this.child.signalCode === null) {
              this.scheduleIdleShutdown();
            }
          }
        },
      };

      if (priority === "high") this.highQueue.push(task);
      else this.lowQueue.push(task);
      void this.drainQueue();
    });
  }

  synthesize(params: {
    modelPath: string;
    voicesPath: string;
    text: string;
    voice: string;
    lang: string;
    speed: number;
    outPath: string;
    priority?: "high" | "low";
  }): Promise<void> {
    return this.sendRequest<{ ok: boolean }>(
      params.modelPath,
      params.voicesPath,
      {
        action: "synthesize",
        text: params.text,
        voice: params.voice,
        lang: params.lang,
        speed: params.speed,
        outPath: params.outPath,
      },
      params.priority ?? "high",
    ).then(() => undefined);
  }

  phonemize(params: {
    modelPath: string;
    voicesPath: string;
    terms: string[];
  }): Promise<Array<{ gb: string | null; us: string | null }>> {
    return this.sendRequest<{
      ok: boolean;
      results?: Array<{ gb: string | null; us: string | null }>;
    }>(
      params.modelPath,
      params.voicesPath,
      {
        action: "phonemize",
        terms: params.terms,
      },
      "low",
    ).then((res) => res.results ?? []);
  }
}

const globalForKokoro = globalThis as typeof globalThis & {
  __vibelmsKokoroPool?: KokoroWorkerPool;
};

export const kokoroPool =
  globalForKokoro.__vibelmsKokoroPool ??
  (globalForKokoro.__vibelmsKokoroPool = new KokoroWorkerPool());
