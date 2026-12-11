import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { promisify } from "node:util";

const exec = promisify(execFile);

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

export async function runFfmpeg(args: string[]): Promise<void> {
  const bin = resolveFfmpeg();
  try {
    await exec(bin, args, { maxBuffer: 32 * 1024 * 1024 });
  } catch (error) {
    const stderr = error && typeof error === "object" && "stderr" in error ? String(error.stderr) : "";
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`ffmpeg failed (${bin}). ${stderr.trim().slice(-1800) || message}`);
  }
}
