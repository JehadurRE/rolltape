import { copyFile, mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { compositeRecording, styleFromConfig } from "@rolltape/compositor";
import {
  expandVariants,
  filterVariants,
  insertSuffix,
  overrideFormats,
  parseTape,
  relocateOutputs,
  suffixOutputs,
  validateTape,
  type OutputFormat,
  type TapeConfig,
} from "@rolltape/core";
import { encodeOutputs, type EncodedFile } from "@rolltape/encoder";
import { recordTape, withDevServer } from "@rolltape/recorder";

export interface RenderOptions {
  file: string;
  serve?: string;
  outDir?: string;
  format?: string;
  /** CLI --max-size: overrides Set MaxSize / Set MaxGifSize for GIFs. */
  maxSize?: number;
  noCache?: boolean;
  /** Trusted local opt-in (`--allow-outside-paths`): tape file paths may leave the tape directory. */
  allowOutsidePaths?: boolean;
  variant?: string[];
  verbose?: boolean;
  cacheDir?: string;
  log?: (message: string) => void;
}

export interface RenderedFile {
  file: string;
  format: OutputFormat;
  bytes: number;
  withinBudget?: boolean;
  variant: string;
  frames: number;
  fps: number;
  width: number;
  height: number;
  durationMs: number;
}

export interface RenderSummary {
  outputs: RenderedFile[];
  fromCache: boolean[];
  variants: string[];
}

interface FrameMeta {
  variant: string;
  frames: number;
  fps: number;
  width: number;
  height: number;
  durationMs: number;
}

function decorate(file: EncodedFile, meta: FrameMeta): RenderedFile {
  const rendered: RenderedFile = {
    file: file.file,
    format: file.format,
    bytes: file.bytes,
    variant: meta.variant,
    frames: meta.frames,
    fps: meta.fps,
    width: meta.width,
    height: meta.height,
    durationMs: meta.durationMs,
  };
  if (file.withinBudget !== undefined) rendered.withinBudget = file.withinBudget;
  return rendered;
}

export async function renderTape(options: RenderOptions): Promise<RenderSummary> {
  const absolute = path.resolve(options.file);
  const source = await readFile(absolute, "utf8");
  const validated = validateTape(parseTape(source, absolute));
  let resolved = expandVariants(validated);
  if (resolved.length > 1) {
    resolved = resolved.map((item) => ({
      ...item,
      config: suffixOutputs(item.config, item.id),
    }));
  }
  if (options.variant && options.variant.length > 0) {
    resolved = filterVariants(resolved, options.variant);
    if (resolved.length === 0) {
      throw new Error(`No variants matched ${options.variant.join(", ")}.`);
    }
  }
  if (options.format) {
    resolved = resolved.map((item) => ({ ...item, config: overrideFormats(item.config, options.format!) }));
  }
  if (options.outDir) {
    const directory = path.resolve(options.outDir);
    resolved = resolved.map((item) => ({ ...item, config: relocateOutputs(item.config, directory) }));
  }

  const cacheDir = options.cacheDir ?? path.join(process.cwd(), ".rolltape", "cache");
  const readyUrl = firstHttpUrl(resolved[0]?.config);

  const run = () => renderResolved(resolved, { ...options, cacheDir });
  if (options.serve) {
    if (!readyUrl) throw new Error("--serve needs a Goto http(s) URL to know when the server is ready.");
    let summary: RenderSummary | undefined;
    await withDevServer(options.serve, readyUrl, async () => {
      summary = await run();
    }, { verbose: options.verbose });
    if (!summary) throw new Error("render produced no output.");
    return summary;
  }
  return run();
}

async function renderResolved(
  resolved: ReturnType<typeof expandVariants>,
  options: RenderOptions & { cacheDir: string },
): Promise<RenderSummary> {
  const outputs: RenderedFile[] = [];
  const fromCache: boolean[] = [];
  const variants: string[] = [];
  for (const item of resolved) {
    variants.push(item.label);
    options.log?.(`render ${item.label === "default" ? path.basename(options.file ?? "tape") : item.label}`);
    const recorded = await recordTape({
      config: item.config,
      cacheDir: options.cacheDir,
      noCache: options.noCache,
      allowOutsidePaths: options.allowOutsidePaths,
      verbose: options.verbose,
      log: options.log,
    });
    fromCache.push(recorded.fromCache);
    const work = path.join(path.dirname(options.cacheDir), "work", `${recorded.hash}-${item.id}`);
    await rm(work, { recursive: true, force: true });
    try {
      const composite = await compositeRecording({
        timeline: recorded.timeline,
        style: styleFromConfig(item.config, { allowOutsidePaths: options.allowOutsidePaths }),
        outDir: path.join(work, "frames"),
        social: item.config.social,
        log: options.verbose ? options.log : undefined,
      });
      const encodeOptions = {
        maxGifSize: options.maxSize ?? item.config.maxGifSize,
        quality: item.config.quality,
        webmCodec: item.config.webmCodec,
        webpQuality: item.config.webpQuality,
        captions: recorded.timeline.captions,
      };
      const encoded = await encodeOutputs({
        framesDir: composite.framesDir,
        frameCount: composite.frameCount,
        fps: composite.fps,
        width: composite.width,
        height: composite.height,
        outputs: item.config.outputs,
        posterIndex: composite.posterIndex,
        ...encodeOptions,
      });
      const meta: FrameMeta = {
        variant: item.label,
        frames: composite.frameCount,
        fps: composite.fps,
        width: composite.width,
        height: composite.height,
        durationMs: recorded.timeline.durationMs,
      };
      outputs.push(...encoded.map((file) => decorate(file, meta)));

      const social = composite.social;
      if (item.config.social && social) {
        const socialFile = socialMp4(item.config.outputs[0]?.file ?? "rolltape.mp4");
        const socialEncoded = await encodeOutputs({
          framesDir: social.framesDir,
          frameCount: social.frameCount,
          fps: social.fps,
          width: social.width,
          height: social.height,
          outputs: [{ file: socialFile, format: "mp4" }],
          posterIndex: social.posterIndex,
          ...encodeOptions,
        });
        outputs.push(
          ...socialEncoded.map((file) =>
            decorate(file, {
              variant: item.label,
              frames: social.frameCount,
              fps: social.fps,
              width: social.width,
              height: social.height,
              durationMs: recorded.timeline.durationMs,
            }),
          ),
        );
      }

      for (const extra of composite.aspects ?? []) {
        const suffix = extra.aspect.replace(":", "x");
        const visual = item.config.outputs.filter(
          (output) => output.format !== "srt" && output.format !== "vtt",
        );
        const extraOutputs = visual.map((output) => {
          let file = insertSuffix(output.file, suffix);
          // Set Social already owns <stem>-9x16.mp4 at 720x1280; the
          // 1080x1920 aspect extra must not overwrite it.
          if (item.config.social && extra.aspect === "9:16" && output.format === "mp4") {
            file = insertSuffix(output.file, "9x16-1080x1920");
          }
          return { file, format: output.format };
        });
        if (extraOutputs.length === 0) continue;
        const extraEncoded = await encodeOutputs({
          framesDir: extra.result.framesDir,
          frameCount: extra.result.frameCount,
          fps: extra.result.fps,
          width: extra.result.width,
          height: extra.result.height,
          outputs: extraOutputs,
          posterIndex: extra.result.posterIndex,
          ...encodeOptions,
        });
        outputs.push(
          ...extraEncoded.map((file) =>
            decorate(file, {
              variant: item.label,
              frames: extra.result.frameCount,
              fps: extra.result.fps,
              width: extra.result.width,
              height: extra.result.height,
              durationMs: recorded.timeline.durationMs,
            }),
          ),
        );
      }

      let posterCursor = 0;
      for (const action of item.config.actions) {
        if (action.kind !== "screenshot") continue;
        const time = recorded.timeline.posterTimes[posterCursor] ?? recorded.timeline.durationMs;
        posterCursor += 1;
        const shotPath = action.path;
        if (!shotPath) continue;
        const index = nearestFrame(time, composite.fps, composite.frameCount, recorded.timeline.durationMs);
        const frame = path.join(composite.framesDir, `frame_${String(index + 1).padStart(5, "0")}.png`);
        const destination = path.resolve(shotPath);
        await mkdir(path.dirname(destination), { recursive: true });
        await copyFile(frame, destination);
        const info = await stat(destination);
        outputs.push(decorate({ file: destination, format: "png", bytes: info.size }, meta));
      }
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }
  return { outputs, fromCache, variants };
}

function nearestFrame(time: number, fps: number, frameCount: number, duration: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < frameCount; index++) {
    const t = Math.min(duration, (index / fps) * 1000);
    const distance = Math.abs(t - time);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

function socialMp4(file: string): string {
  return insertSuffix(file, "9x16").replace(/\.[^.]+$/, ".mp4");
}

function firstHttpUrl(config: TapeConfig | undefined): string | undefined {
  if (!config) return undefined;
  for (const action of config.actions) {
    if (action.kind === "goto" && /^https?:/i.test(action.url)) {
      const url = new URL(action.url);
      url.search = "";
      url.hash = "";
      return url.toString();
    }
  }
  return undefined;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
