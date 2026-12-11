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
  noCache?: boolean;
  variant?: string[];
  verbose?: boolean;
  cacheDir?: string;
  log?: (message: string) => void;
}

export interface RenderSummary {
  outputs: EncodedFile[];
  fromCache: boolean[];
  variants: string[];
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
  const outputs: EncodedFile[] = [];
  const fromCache: boolean[] = [];
  const variants: string[] = [];
  for (const item of resolved) {
    variants.push(item.label);
    options.log?.(`render ${item.label === "default" ? path.basename(options.file ?? "tape") : item.label}`);
    const recorded = await recordTape({
      config: item.config,
      cacheDir: options.cacheDir,
      noCache: options.noCache,
      verbose: options.verbose,
      log: options.log,
    });
    fromCache.push(recorded.fromCache);
    const work = path.join(path.dirname(options.cacheDir), "work", `${recorded.hash}-${item.id}`);
    await rm(work, { recursive: true, force: true });
    try {
      const composite = await compositeRecording({
        timeline: recorded.timeline,
        style: styleFromConfig(item.config),
        outDir: path.join(work, "frames"),
        social: item.config.social,
        log: options.verbose ? options.log : undefined,
      });
      const encoded = await encodeOutputs({
        framesDir: composite.framesDir,
        frameCount: composite.frameCount,
        fps: composite.fps,
        width: composite.width,
        height: composite.height,
        outputs: item.config.outputs,
        maxGifSize: item.config.maxGifSize,
        posterIndex: composite.posterIndex,
      });
      outputs.push(...encoded);

      if (item.config.social && composite.social) {
        const socialFile = socialMp4(item.config.outputs[0]?.file ?? "rolltape.mp4");
        const socialEncoded = await encodeOutputs({
          framesDir: composite.social.framesDir,
          frameCount: composite.social.frameCount,
          fps: composite.social.fps,
          width: composite.social.width,
          height: composite.social.height,
          outputs: [{ file: socialFile, format: "mp4" }],
          maxGifSize: item.config.maxGifSize,
          posterIndex: composite.social.posterIndex,
        });
        outputs.push(...socialEncoded);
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
        outputs.push({ file: destination, format: "png" satisfies OutputFormat, bytes: info.size });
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
