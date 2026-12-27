import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CaptionMark, ChapterMark, OutputFormat, QualityName, WebmCodecName } from "@rolltape/core";
import { buildAudioGraph, mp4Chapters, renderFfmetadata, type AudioRequest } from "./audio.js";
import { renderSrt, renderVtt } from "./captions.js";
import { runFfmpeg } from "./ffmpeg.js";
import { renderHtmlPlayer, type PlayerHotspot } from "./player.js";

/** CRF per Set Quality level. "standard" is the pre-0.4.0 behaviour. */
export const QUALITY_CRF: Record<QualityName, { h264: number; vp9: number }> = {
  draft: { h264: 26, vp9: 40 },
  standard: { h264: 20, vp9: 34 },
  high: { h264: 17, vp9: 28 },
};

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
  quality?: QualityName;
  webmCodec?: WebmCodecName;
  webpQuality?: number;
  /** Burned-in caption marks, for .srt/.vtt sidecar outputs. */
  captions?: readonly CaptionMark[];
  /** Chapter marks: MP4 metadata plus VTT chapter cues. */
  chapters?: readonly ChapterMark[];
  /** Name for the MP4 lead-in chapter before the first declared chapter. */
  chapterLeadIn?: string;
  /** Video duration, for audio trim/fade and chapter ends. */
  durationMs?: number;
  /**
   * Music/voiceover tracks and SFX events. MP4 gets AAC, WebM gets
   * Opus; GIF, WebP, APNG, and PNG ignore audio cleanly.
   */
  audio?: AudioRequest;
  /** Kill an ffmpeg encode after this many ms (regression tests). */
  ffmpegTimeoutMs?: number;
  /** HTML player: page title (title card or recorded page title). */
  title?: string;
  /** HTML player: dark/light styling matching Set Theme. */
  theme?: "dark" | "light";
  /** HTML player: click hotspots as canvas fractions. */
  hotspots?: readonly PlayerHotspot[];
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
    if (output.format === "srt" || output.format === "vtt") {
      const captions = request.captions ?? [];
      await writeFile(
        output.file,
        output.format === "srt"
          ? renderSrt(captions)
          : renderVtt(captions, request.chapters ?? [], request.durationMs ?? 0),
        "utf8",
      );
    } else if (output.format === "mp4") await encodeMp4(request, output.file);
    else if (output.format === "webm") await encodeWebm(request, output.file);
    else if (output.format === "webp") await encodeWebp(request, output.file);
    else if (output.format === "apng") await encodeApng(request, output.file);
    else if (output.format === "html") await encodeHtml(request, output.file);
    else throw new Error(`unsupported format ${output.format}`);
    written.push({ file: output.file, format: output.format, bytes: await sizeOf(output.file) });
  }
  return written;
}

/**
 * Interactive HTML embed player: encode an MP4 + poster to a temp dir,
 * embed both as base64 data URIs with the chapter/caption/hotspot
 * timeline, and write one self-contained .html file.
 */
async function encodeHtml(request: EncodeRequest, file: string): Promise<void> {
  const work = await mkdtemp(path.join(tmpdir(), "rolltape-html-"));
  try {
    const videoFile = path.join(work, "demo.mp4");
    const posterFile = path.join(work, "poster.png");
    await encodeMp4(request, videoFile);
    await encodePoster(request, posterFile);
    const [video, poster] = await Promise.all([readFile(videoFile), readFile(posterFile)]);
    await writeFile(
      file,
      renderHtmlPlayer({
        title: request.title ?? "rolltape demo",
        theme: request.theme ?? "dark",
        durationMs: request.durationMs ?? (request.frameCount / request.fps) * 1000,
        width: request.width,
        height: request.height,
        videoBase64: video.toString("base64"),
        posterBase64: poster.toString("base64"),
        chapters: request.chapters ?? [],
        chapterLeadIn: request.chapterLeadIn,
        captions: request.captions ?? [],
        hotspots: request.hotspots ?? [],
      }),
      "utf8",
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }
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
  ];
}

/** Output-side frame cap (must not sit between inputs). */
function frameCap(request: EncodeRequest): string[] {
  return ["-frames:v", String(request.frameCount)];
}

function audioArgs(request: EncodeRequest): { inputs: string[]; filter?: string } {
  if (!request.audio) return { inputs: [] };
  const graph = buildAudioGraph(request.audio, request.durationMs ?? (request.frameCount / request.fps) * 1000);
  if (!graph) return { inputs: [] };
  return { inputs: graph.inputs.flatMap((file) => ["-i", file]), filter: graph.filter };
}

async function encodeMp4(request: EncodeRequest, file: string): Promise<void> {
  const audio = audioArgs(request);
  const chapters = request.chapters ?? [];
  let metadataFile: string | undefined;
  let metadataDir: string | undefined;
  const extraInputs = [...audio.inputs];
  if (chapters.length > 0) {
    metadataDir = await mkdtemp(path.join(tmpdir(), "rolltape-chapters-"));
    metadataFile = path.join(metadataDir, "chapters.ffmeta");
    await writeFile(
      metadataFile,
      renderFfmetadata(
        mp4Chapters(chapters, request.chapterLeadIn),
        request.durationMs ?? (request.frameCount / request.fps) * 1000,
      ),
      "utf8",
    );
    extraInputs.push("-i", metadataFile);
  }
  try {
    await runFfmpeg([
      ...inputArgs(request),
      ...extraInputs,
      ...(audio.filter
        ? ["-filter_complex", `[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2[vout];${audio.filter}`, "-map", "[vout]", "-map", "[aout]"]
        : ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]),
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      String(QUALITY_CRF[request.quality ?? "standard"].h264),
      "-preset",
      "medium",
      ...(audio.filter ? ["-c:a", "aac", "-b:a", "160k", "-ar", "48000"] : ["-an"]),
      ...(metadataFile ? ["-map_metadata", String(1 + audio.inputs.length / 2)] : []),
      "-movflags",
      "+faststart",
      ...frameCap(request),
      file,
    ], { timeoutMs: request.ffmpegTimeoutMs });
  } finally {
    if (metadataDir) await rm(metadataDir, { recursive: true, force: true });
  }
}

async function encodeWebm(request: EncodeRequest, file: string): Promise<void> {
  const crf = String(QUALITY_CRF[request.quality ?? "standard"].vp9);
  const audio = audioArgs(request);
  const codecArgs =
    (request.webmCodec ?? "vp9") === "av1"
      ? // libaom-av1 ships in the bundled ffmpeg-static build. AV1 is much
        // slower to encode than VP9; cpu-used 5 keeps demos practical
        // while the files come out smaller at the same CRF.
        ["-c:v", "libaom-av1", "-pix_fmt", "yuv420p", "-b:v", "0", "-crf", crf, "-cpu-used", "5", "-row-mt", "1"]
      : ["-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-b:v", "0", "-crf", crf, "-row-mt", "1"];
  await runFfmpeg([
    ...inputArgs(request),
    ...audio.inputs,
    ...(audio.filter
      ? ["-filter_complex", `[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2[vout];${audio.filter}`, "-map", "[vout]", "-map", "[aout]"]
      : ["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]),
    ...codecArgs,
    ...(audio.filter ? ["-c:a", "libopus", "-b:a", "128k", "-ar", "48000"] : ["-an"]),
    ...frameCap(request),
    file,
  ], { timeoutMs: request.ffmpegTimeoutMs });
}

async function encodeApng(request: EncodeRequest, file: string): Promise<void> {
  await runFfmpeg([
    ...inputArgs(request),
    "-c:v",
    "apng",
    "-pix_fmt",
    "rgba",
    "-plays",
    "0",
    ...frameCap(request),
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
    String(request.webpQuality ?? 78),
    "-loop",
    "0",
    "-an",
    ...frameCap(request),
    file,
  ]);
}

async function encodePoster(request: EncodeRequest, file: string): Promise<void> {
  const index = Math.min(request.frameCount, Math.max(1, request.posterIndex + 1));
  const source = path.join(request.framesDir, `frame_${String(index).padStart(5, "0")}.png`);
  await copyFile(source, file);
}

/**
 * Two-pass palette GIF. If the file is over maxGifSize, drop palette
 * colours (256, then 128, then 64) before lowering fps and width, until it
 * fits or the floor (8 fps, 480px, 64 colours) is reached.
 */
export interface GifAttempt {
  fps: number;
  width: number;
  maxColors: number;
}

/**
 * The fps/width ladder the GIF encoder walks until the file fits
 * maxGifSize. Width is capped at 1200px, so retina (Scale 2/3) frames
 * downscale into the same budget instead of blowing past it.
 */
export function gifAttempts(sourceWidth: number, sourceFps: number): GifAttempt[] {
  let fps = Math.min(sourceFps, 15);
  let width = even(Math.min(sourceWidth, 1200));
  // Colour depth first: a 256-colour palette at full fps beats a choppy
  // 128-colour one. Only when 64 colours still bust the budget do fps and
  // then width come down.
  const attempts: GifAttempt[] = [
    { fps, width, maxColors: 256 },
    { fps, width, maxColors: 128 },
    { fps, width, maxColors: 64 },
  ];
  for (let attempt = 0; attempt < 6; attempt++) {
    if (fps > 8) fps = Math.max(8, Math.round(fps * 0.75));
    else if (width > 480) width = even(Math.max(480, Math.round(width * 0.82)));
    else break;
    attempts.push({ fps, width, maxColors: 64 });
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
      const { fps, width, maxColors } = attempts[attempt]!;
      const candidate = path.join(work, `try-${attempt}.gif`);
      await twoPassGif(request.framesDir, request.frameCount, request.fps, fps, width, maxColors, candidate);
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
  maxColors: number,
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
    `${filter},palettegen=max_colors=${maxColors}:stats_mode=diff`,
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
