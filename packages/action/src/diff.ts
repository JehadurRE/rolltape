import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import pixelmatch from "pixelmatch";

const require = createRequire(import.meta.url);

interface PngImage {
  width: number;
  height: number;
  data: Buffer;
}

const { PNG } = require("pngjs") as {
  PNG: {
    sync: {
      read(buffer: Buffer): PngImage;
    };
  };
};

export type DiffStatus = "added" | "changed" | "unchanged";
export type DiffMethod = "hash" | "pixels" | "frames" | "dimensions" | "missing-baseline";

export interface DiffResult {
  status: DiffStatus;
  /** Worst sampled-frame changed-pixel ratio (or the PNG ratio). */
  ratio: number;
  method: DiffMethod;
  diffPixels?: number;
  totalPixels?: number;
  /** Sampled-frame metrics for animated/video outputs. */
  framesCompared?: number;
  changedFrames?: number;
  maxRatio?: number;
  meanRatio?: number;
}

export function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function compareBuffers(before: Buffer | undefined, after: Buffer, threshold: number): DiffResult {
  if (!before) return { status: "added", ratio: 1, method: "missing-baseline" };
  if (sha256(before) === sha256(after)) return { status: "unchanged", ratio: 0, method: "hash" };
  if (!isPng(before) || !isPng(after)) return { status: "changed", ratio: 1, method: "hash" };

  let left: PngImage;
  let right: PngImage;
  try {
    left = PNG.sync.read(before);
    right = PNG.sync.read(after);
  } catch {
    return { status: "changed", ratio: 1, method: "hash" };
  }
  if (left.width !== right.width || left.height !== right.height || left.width === 0 || left.height === 0) {
    return { status: "changed", ratio: 1, method: "dimensions" };
  }
  const diffPixels = pixelmatch(left.data, right.data, null, left.width, left.height, { threshold: 0.1 });
  const totalPixels = left.width * left.height;
  const ratio = diffPixels / totalPixels;
  return {
    status: ratio > threshold ? "changed" : "unchanged",
    ratio,
    method: "pixels",
    diffPixels,
    totalPixels,
  };
}

const FRAME_FORMATS = new Set([".gif", ".mp4", ".webm", ".webp", ".apng"]);
const SAMPLE_WIDTH = 320;
const SAMPLE_HEIGHT = 180;

export interface CompareMediaOptions {
  /** Output file name, used to pick the decoder by extension. */
  fileName?: string;
  /** Evenly spaced frames to sample from each side. Default 5. */
  sampleFrames?: number;
  ffmpegPath?: string;
  timeoutMs?: number;
}

/**
 * Visual regression for every output format. Byte-identical files take
 * the hash fast-path. PNGs compare pixel by pixel. Animated/video
 * outputs (.gif/.mp4/.webm/.webp/.apng) decode evenly spaced sampled
 * frames with ffmpeg into raw RGBA and pixel-diff each pair; the worst
 * frame decides against `threshold`. A missing baseline, a dimension
 * mismatch, or an undecodable file reports as changed/added without
 * crashing.
 */
export async function compareMedia(
  before: Buffer | undefined,
  after: Buffer,
  threshold: number,
  options: CompareMediaOptions = {},
): Promise<DiffResult> {
  if (!before) return { status: "added", ratio: 1, method: "missing-baseline" };
  if (sha256(before) === sha256(after)) return { status: "unchanged", ratio: 0, method: "hash" };
  const ext = path.extname(options.fileName ?? "").toLowerCase();
  if (ext === ".png" || (isPng(before) && isPng(after))) {
    return compareBuffers(before, after, threshold);
  }
  if (!FRAME_FORMATS.has(ext)) return { status: "changed", ratio: 1, method: "hash" };

  const samples = Math.max(1, Math.min(12, options.sampleFrames ?? 5));
  const ffmpeg = options.ffmpegPath ?? resolveFfmpeg();
  const timeoutMs = options.timeoutMs ?? 30_000;
  const work = await mkdtemp(path.join(tmpdir(), "rolltape-diff-"));
  try {
    const beforeFile = path.join(work, `before${ext}`);
    const afterFile = path.join(work, `after${ext}`);
    await writeFile(beforeFile, before);
    await writeFile(afterFile, after);
    const [beforeInfo, afterInfo] = await Promise.all([
      probe(ffmpeg, beforeFile, timeoutMs),
      probe(ffmpeg, afterFile, timeoutMs),
    ]);
    if (!beforeInfo || !afterInfo) return { status: "changed", ratio: 1, method: "hash" };
    if (beforeInfo.width !== afterInfo.width || beforeInfo.height !== afterInfo.height) {
      return { status: "changed", ratio: 1, method: "dimensions" };
    }
    const ratios: number[] = [];
    for (let index = 0; index < samples; index++) {
      const fraction = (index + 0.5) / samples;
      const [left, right] = await Promise.all([
        sampleFrame(ffmpeg, beforeFile, beforeInfo.durationSec * fraction, timeoutMs),
        sampleFrame(ffmpeg, afterFile, afterInfo.durationSec * fraction, timeoutMs),
      ]);
      if (!left || !right) return { status: "changed", ratio: 1, method: "hash" };
      const diffPixels = pixelmatch(left, right, null, SAMPLE_WIDTH, SAMPLE_HEIGHT, { threshold: 0.1 });
      ratios.push(diffPixels / (SAMPLE_WIDTH * SAMPLE_HEIGHT));
    }
    const maxRatio = Math.max(...ratios);
    const meanRatio = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
    return {
      status: maxRatio > threshold ? "changed" : "unchanged",
      ratio: maxRatio,
      method: "frames",
      framesCompared: ratios.length,
      changedFrames: ratios.filter((ratio) => ratio > threshold).length,
      maxRatio,
      meanRatio,
    };
  } catch {
    return { status: "changed", ratio: 1, method: "hash" };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

interface ProbeInfo {
  width: number;
  height: number;
  durationSec: number;
}

async function probe(ffmpeg: string, file: string, timeoutMs: number): Promise<ProbeInfo | null> {
  // `ffmpeg -i` with no output exits non-zero and prints stream info to
  // stderr; that banner is the probe (no ffprobe in ffmpeg-static).
  const { stderr } = await run(ffmpeg, ["-hide_banner", "-i", file], timeoutMs).catch(
    (error: { stderr?: string }) => ({ stderr: error.stderr ?? "" }),
  );
  const video = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(stderr);
  if (!video) return null;
  const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  const durationSec = duration
    ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
    : 0;
  return { width: Number(video[1]), height: Number(video[2]), durationSec: Math.max(0, durationSec) };
}

async function sampleFrame(
  ffmpeg: string,
  file: string,
  atSec: number,
  timeoutMs: number,
): Promise<Buffer | null> {
  const expected = SAMPLE_WIDTH * SAMPLE_HEIGHT * 4;
  try {
    const { stdout } = await run(
      ffmpeg,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-ss",
        atSec.toFixed(3),
        "-i",
        file,
        "-frames:v",
        "1",
        "-vf",
        `scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT}`,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgba",
        "pipe:1",
      ],
      timeoutMs,
    );
    return stdout.length >= expected ? stdout.subarray(0, expected) : null;
  } catch {
    return null;
  }
}

function run(
  bin: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(Object.assign(new Error(`ffmpeg timed out after ${timeoutMs}ms`), { stderr }));
    }, timeoutMs);
    timer.unref?.();
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-64 * 1024);
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(Object.assign(error, { stderr }));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout: Buffer.concat(stdout), stderr });
      else reject(Object.assign(new Error(`ffmpeg exited ${code}`), { stderr }));
    });
  });
}

export function resolveFfmpeg(): string {
  const fromEnv = process.env.ROLLTAPE_FFMPEG;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  try {
    const binary = require("ffmpeg-static") as string | null;
    if (binary && existsSync(binary)) return binary;
  } catch {
    // Fall through to the system ffmpeg.
  }
  return "ffmpeg";
}

function isPng(buffer: Buffer): boolean {
  return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
}
