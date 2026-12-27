import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";

export function resolveFfmpeg(): string {
  const fromEnv = process.env.ROLLTAPE_FFMPEG;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  try {
    const require = createRequire(import.meta.url);
    const binary = require("ffmpeg-static") as string | null;
    if (binary && existsSync(binary)) return binary;
  } catch {
    // Fall through to the system ffmpeg.
  }
  return "ffmpeg";
}

export interface RunFfmpegOptions {
  /** Kill ffmpeg and reject after this many ms (tests fail fast on a hang). */
  timeoutMs?: number;
  /** AbortSignal that kills the ffmpeg child when aborted. */
  signal?: AbortSignal;
}

/** Live ffmpeg children, so none outlive the parent process. */
const children = new Set<ChildProcess>();
let cleanupInstalled = false;

function installCleanup(): void {
  if (cleanupInstalled) return;
  cleanupInstalled = true;
  const killAll = () => {
    for (const child of children) {
      try {
        child.kill("SIGKILL");
      } catch {
        // Already gone.
      }
    }
  };
  process.once("exit", killAll);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      killAll();
      // Re-raise with the default disposition now that children are dead.
      process.kill(process.pid, signal);
    });
  }
}

export async function runFfmpeg(args: string[], options: RunFfmpegOptions = {}): Promise<void> {
  const bin = resolveFfmpeg();
  installCleanup();
  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    children.add(child);
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-64 * 1024);
    });
    child.stdout.resume();

    let timer: NodeJS.Timeout | undefined;
    const onAbort = () => {
      child.kill("SIGKILL");
      reject(new Error(`ffmpeg aborted (${bin}).`));
    };
    const cleanup = () => {
      children.delete(child);
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
    };
    if (options.timeoutMs && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        child.kill("SIGKILL");
        cleanup();
        reject(new Error(`ffmpeg timed out after ${options.timeoutMs}ms (${bin}). ${stderr.trim().slice(-1800)}`));
      }, options.timeoutMs);
      timer.unref?.();
    }
    if (options.signal) {
      if (options.signal.aborted) {
        child.kill("SIGKILL");
        cleanup();
        reject(new Error(`ffmpeg aborted (${bin}).`));
        return;
      }
      options.signal.addEventListener("abort", onAbort, { once: true });
    }
    child.on("error", (error) => {
      cleanup();
      reject(new Error(`ffmpeg failed (${bin}). ${error.message}`));
    });
    child.on("close", (code, signal) => {
      cleanup();
      if (code === 0) resolve();
      else
        reject(
          new Error(
            `ffmpeg failed (${bin}). ${stderr.trim().slice(-1800) || `exit code ${code ?? signal ?? "unknown"}`}`,
          ),
        );
    });
  });
}
