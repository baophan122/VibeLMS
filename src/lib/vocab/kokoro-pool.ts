import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";

const KOKORO_IDLE_TIMEOUT_MS =
  Math.max(30, Number(process.env.KOKORO_IDLE_TIMEOUT_SEC ?? "300")) * 1000;

export function resolvePythonExecutable(): string {
  if (process.env.PYTHON_BIN) return process.env.PYTHON_BIN;
  if (process.platform === "win32") {
    const winDefault = "C:\\Users\\Admin\\AppData\\Local\\Programs\\Python\\Python312\\python.exe";
    if (fs.existsSync(/*turbopackIgnore: true*/ winDefault)) return winDefault;
    return "python";
  }
  return "python3";
}

/**
 * Lazy-started, idle-unloading Kokoro-82M ONNX worker shared across
 * pronunciation synthesis (/api/tts) and UK/US IPA phonemization.
 */
class KokoroWorkerPool {
  private child: ChildProcess | null = null;
  private readyPromise: Promise<void> | null = null;
  private pendingLineResolver: ((line: string) => void) | null = null;
  private pendingLineRejecter: ((err: Error) => void) | null = null;
  private queue: Promise<void> = Promise.resolve();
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
    if (this.pendingLineRejecter) {
      const fn = this.pendingLineRejecter;
      this.pendingLineResolver = null;
      this.pendingLineRejecter = null;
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
        OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || cpuThreads,
        OPENBLAS_NUM_THREADS: process.env.OPENBLAS_NUM_THREADS || cpuThreads,
        MKL_NUM_THREADS: process.env.MKL_NUM_THREADS || cpuThreads,
        ORT_NUM_THREADS: process.env.ORT_NUM_THREADS || cpuThreads,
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
        if (!settled) {
          try {
            const msg = JSON.parse(line);
            if (msg.ready) {
              settled = true;
              clearTimeout(startTimeout);
              resolve();
              return;
            }
          } catch {
            // ignore non-JSON startup noise
          }
          return;
        }
        if (this.pendingLineResolver) {
          const fn = this.pendingLineResolver;
          this.pendingLineResolver = null;
          this.pendingLineRejecter = null;
          fn(line);
        }
      });

      proc.on("error", (err) => {
        clearTimeout(startTimeout);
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

  private sendRequest<T>(
    modelPath: string,
    voicesPath: string,
    payload: Record<string, unknown>,
  ): Promise<T> {
    const run = async (): Promise<T> => {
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
        const responseLine = await new Promise<string>((resolve, reject) => {
          const reqTimeout = setTimeout(() => {
            this.shutdown(new Error("Kokoro worker request timed out"));
          }, 30_000);

          this.pendingLineResolver = (line) => {
            clearTimeout(reqTimeout);
            resolve(line);
          };
          this.pendingLineRejecter = (err) => {
            clearTimeout(reqTimeout);
            reject(err);
          };

          try {
            proc.stdin!.write(JSON.stringify(payload) + "\n");
          } catch (writeErr) {
            const err =
              writeErr instanceof Error ? writeErr : new Error("Failed writing to Kokoro worker");
            this.shutdown(err);
          }
        });

        const parsed = JSON.parse(responseLine) as T & { ok?: boolean; error?: string };
        if (!parsed.ok) {
          throw new Error(parsed.error || "Kokoro worker request failed");
        }
        return parsed;
      } finally {
        if (this.child && this.child.exitCode === null && this.child.signalCode === null) {
          this.scheduleIdleShutdown();
        }
      }
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  synthesize(params: {
    modelPath: string;
    voicesPath: string;
    text: string;
    voice: string;
    lang: string;
    speed: number;
    outPath: string;
  }): Promise<void> {
    return this.sendRequest<{ ok: boolean }>(params.modelPath, params.voicesPath, {
      action: "synthesize",
      text: params.text,
      voice: params.voice,
      lang: params.lang,
      speed: params.speed,
      outPath: params.outPath,
    }).then(() => undefined);
  }

  phonemize(params: {
    modelPath: string;
    voicesPath: string;
    terms: string[];
  }): Promise<Array<{ gb: string | null; us: string | null }>> {
    return this.sendRequest<{
      ok: boolean;
      results?: Array<{ gb: string | null; us: string | null }>;
    }>(params.modelPath, params.voicesPath, {
      action: "phonemize",
      terms: params.terms,
    }).then((res) => res.results ?? []);
  }
}

const globalForKokoro = globalThis as typeof globalThis & {
  __vibelmsKokoroPool?: KokoroWorkerPool;
};

export const kokoroPool =
  globalForKokoro.__vibelmsKokoroPool ??
  (globalForKokoro.__vibelmsKokoroPool = new KokoroWorkerPool());
