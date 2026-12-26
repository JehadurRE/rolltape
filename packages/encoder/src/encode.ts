import { copyFile, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { OutputFormat } from "@rolltape/core";
import { runFfmpeg } from "./ffmpeg.js";

export interface EncodeOutput {
  file: string;
  format: OutputFormat;
}

export interface EncodeRequest {
  framesDir: string;
  frameCount: number;
  fps: number;
  width: number;
  height: number;
  outputs: EncodeOutput[];
  maxGifSize: number;
  posterIndex: number;
}

export interface EncodedFile {
  file: string;
  format: OutputFormat;
  bytes: number;
  withinBudget?: boolean;
}

export async function encodeOutputs(request: EncodeRequest): Promise<EncodedFile[]> {
  if (request.frameCount < 1) throw new Error("encoder received no frames.");
  const written: EncodedFile[] = [];
  for (const output of request.outputs) {
    await mkdir(path.dirname(output.file), { recursive: true });
    if (output.format === "png") {
      await encodePoster(request, output.file);
      written.push({ file: output.file, format: "png", bytes: await sizeOf(output.file) });
      continue;
    }
    if (output.format === "gif") {
      const withinBudget = await encodeGif(request, output.file);
      written.push({ file: output.file, format: "gif", bytes: await sizeOf(output.file), withinBudget });
      continue;
    }
    if (output.format === "mp4") await encodeMp4(request, output.file);
    else if (output.format === "webm") await encodeWebm(request, output.file);
    else if (output.format === "webp") await encodeWebp(request, output.file);
    else throw new Error(`unsupported format ${output.format}`);
    written.push({ file: output.file, format: output.format, bytes: await sizeOf(output.file) });
  }
  return written;
}

function inputArgs(request: EncodeRequest): string[] {
  return [
    "-y",
    "-framerate",
    String(request.fps),
    "-start_number",
    "1",
    "-i",
    path.join(request.framesDir, "frame_%05d.png"),
    "-frames:v",
    String(request.frameCount),
  ];
}

async function encodeMp4(request: EncodeRequest, file: string): Promise<void> {
  await runFfmpeg([
    ...inputArgs(request),
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "20",
    "-preset",
    "medium",
    "-movflags",
    "+faststart",
    file,
  ]);
}

async function encodeWebm(request: EncodeRequest, file: string): Promise<void> {
  await runFfmpeg([
    ...inputArgs(request),
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v",
    "libvpx-vp9",
    "-pix_fmt",
    "yuv420p",
    "-b:v",
    "0",
    "-crf",
    "34",
    "-row-mt",
    "1",
    file,
  ]);
}

async function encodeWebp(request: EncodeRequest, file: string): Promise<void> {
  await runFfmpeg([
    ...inputArgs(request),
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v",
    "libwebp_anim",
    "-pix_fmt",
    "yuva420p",
    "-quality",
    "78",
    "-loop",
    "0",
    "-an",
    file,
  ]);
}

async function encodePoster(request: EncodeRequest, file: string): Promise<void> {
  const index = Math.min(request.frameCount, Math.max(1, request.posterIndex + 1));
  const source = path.join(request.framesDir, `frame_${String(index).padStart(5, "0")}.png`);
  await copyFile(source, file);
}

/**
 * Two-pass palette GIF. If the file is over maxGifSize, lower fps and width
 * until it fits or the floor (8 fps, 480px) is reached.
 */
export interface GifAttempt {
  fps: number;
  width: number;
}

/**
 * The fps/width ladder the GIF encoder walks until the file fits
 * maxGifSize. Width is capped at 1200px, so retina (Scale 2/3) frames
 * downscale into the same budget instead of blowing past it.
 */
export function gifAttempts(sourceWidth: number, sourceFps: number): GifAttempt[] {
  let fps = Math.min(sourceFps, 15);
  let width = even(Math.min(sourceWidth, 1200));
  const attempts: GifAttempt[] = [{ fps, width }];
  for (let attempt = 1; attempt < 6; attempt++) {
    if (fps > 8) fps = Math.max(8, Math.round(fps * 0.75));
    else if (width > 480) width = even(Math.max(480, Math.round(width * 0.82)));
    else break;
    attempts.push({ fps, width });
  }
  return attempts;
}

export async function encodeGif(request: EncodeRequest, file: string): Promise<boolean> {
  let best: { path: string; bytes: number } | null = null;
  const work = path.join(path.dirname(file), `.gif-work-${process.pid}-${Date.now()}`);
  await mkdir(work, { recursive: true });
  try {
    const attempts = gifAttempts(request.width, request.fps);
    for (let attempt = 0; attempt < attempts.length; attempt++) {
      const { fps, width } = attempts[attempt]!;
      const candidate = path.join(work, `try-${attempt}.gif`);
      await twoPassGif(request.framesDir, request.frameCount, request.fps, fps, width, candidate);
      const bytes = await sizeOf(candidate);
      if (!best || bytes < best.bytes) best = { path: candidate, bytes };
      if (bytes <= request.maxGifSize) {
        await copyFile(candidate, file);
        return true;
      }
    }
    if (!best) throw new Error("GIF encode produced no file.");
    await copyFile(best.path, file);
    return best.bytes <= request.maxGifSize;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function twoPassGif(
  framesDir: string,
  frameCount: number,
  sourceFps: number,
  targetFps: number,
  width: number,
  file: string,
): Promise<void> {
  const palette = `${file}.palette.png`;
  const filter = `fps=${targetFps},scale=${width}:-2:flags=lanczos`;
  const frames = path.join(framesDir, "frame_%05d.png");
  await runFfmpeg([
    "-y",
    "-framerate",
    String(sourceFps),
    "-start_number",
    "1",
    "-i",
    frames,
    "-frames:v",
    String(frameCount),
    "-vf",
    `${filter},palettegen=max_colors=128:stats_mode=diff`,
    palette,
  ]);
  await runFfmpeg([
    "-y",
    "-framerate",
    String(sourceFps),
    "-start_number",
    "1",
    "-i",
    frames,
    "-i",
    palette,
    "-frames:v",
    String(frameCount),
    "-lavfi",
    `${filter}[x];[x][1:v]paletteuse=dither=sierra2_4a:diff_mode=rectangle`,
    file,
  ]);
  await rm(palette, { force: true });
}

async function sizeOf(file: string): Promise<number> {
  const info = await stat(file);
  return info.size;
}

export function even(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}
