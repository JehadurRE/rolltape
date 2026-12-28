import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { compositeRecording, styleFromConfig } from "@rolltape/compositor";
import {
  TapeError,
  buildCueManifest,
  effectiveColorScheme,
  expandVariants,
  filterVariants,
  insertSuffix,
  isFontFile,
  overrideFormats,
  parseTape,
  relocateOutputs,
  resolveTapeFilePath,
  suffixOutputs,
  validateTape,
  type OutputFormat,
  type TapeConfig,
} from "@rolltape/core";
import { audioFingerprint, encodeOutputs, type AudioRequest, type EncodedFile, type SfxEvent } from "@rolltape/encoder";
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
  /** Write exported cue/chapter/action timestamps as JSON to this file. */
  cuesFile?: string;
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
  /** Effective browser color scheme, independent of Set Theme. */
  colorScheme?: string;
  camera?: string;
  attribution?: string;
}

/** One-line effective browser color scheme for the CLI run log. */
export function colorSchemeLog(config: TapeConfig): string {
  const scheme = effectiveColorScheme(config);
  const label = scheme === "no-preference" ? "neutral (no-preference)" : scheme;
  const source = config.colorSchemeExplicit
    ? "Set ColorScheme"
    : `independent of Set Theme ${config.theme}`;
  return `color scheme: ${label} (browser; ${source})`;
}

export interface RenderSummary {
  cueFiles?: string[];
  outputs: RenderedFile[];
  fromCache: boolean[];
  /** Encoded outputs reused without re-compositing visual frames. */
  encodedFromCache: boolean[];
  variants: string[];
}

interface FrameMeta {
  variant: string;
  frames: number;
  fps: number;
  width: number;
  height: number;
  durationMs: number;
  colorScheme?: string;
  camera?: string;
  attribution?: string;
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
    ...(meta.colorScheme !== undefined ? { colorScheme: meta.colorScheme } : {}),
    ...(meta.camera !== undefined ? { camera: meta.camera } : {}),
    ...(meta.attribution !== undefined ? { attribution: meta.attribution } : {}),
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
  const cueFiles: string[] = [];
  const fromCache: boolean[] = [];
  const encodedFromCache: boolean[] = [];
  const variants: string[] = [];
  for (const item of resolved) {
    variants.push(item.label);
    options.log?.(`render ${item.label === "default" ? path.basename(options.file ?? "tape") : item.label}`);
    options.log?.(colorSchemeLog(item.config));
    const recorded = await recordTape({
      config: item.config,
      cacheDir: options.cacheDir,
      noCache: options.noCache,
      allowOutsidePaths: options.allowOutsidePaths,
      verbose: options.verbose,
      log: options.log,
    });
    fromCache.push(recorded.fromCache);
    if (options.cuesFile) {
      const cuePath = path.resolve(
        resolved.length > 1 ? insertSuffix(options.cuesFile, item.id) : options.cuesFile,
      );
      await mkdir(path.dirname(cuePath), { recursive: true });
      await writeFile(
        cuePath,
        `${JSON.stringify(
          buildCueManifest(recorded.timeline, {
            colorScheme: effectiveColorScheme(item.config),
            camera: item.config.camera ?? "zoom",
            ...(item.config.attribution !== undefined ? { attribution: item.config.attribution } : {}),
          }),
          null,
          2,
        )}\n`,
      );
      cueFiles.push(cuePath);
    }

    const audio = resolveAudio(item.config, recorded.timeline, options.allowOutsidePaths);
    const compareFile = item.config.compare
      ? resolveTapeFilePath(item.config.file, item.config.compare.file, {
          allowOutsidePaths: options.allowOutsidePaths,
          label: "Compare file",
          loc: item.config.compare.loc,
        })
      : undefined;

    // Encoded-output cache: keyed by capture + full config + audio
    // fingerprint, so editing Audio/Sound/chapters/cards re-encodes
    // without re-recording, and an unchanged tape skips compositing
    // visual frames entirely. Social/aspect extras and Screenshot
    // files take the direct path.
    const cacheable =
      !options.noCache &&
      !item.config.social &&
      item.config.aspects.length === 0 &&
      !item.config.actions.some((action) => action.kind === "screenshot" && action.path);
    const encodedKey = cacheable
      ? await encodedCacheKey(item.config, recorded.hash, audio, recorded.timeline.chapters ?? [], compareFile, options)
      : undefined;
    if (encodedKey) {
      const hit = await readEncodedCache(options.cacheDir, encodedKey, item.config.outputs, item.label);
      if (hit) {
        encodedFromCache.push(true);
        outputs.push(...hit);
        continue;
      }
    }
    encodedFromCache.push(false);

    const compareImage = compareFile
      ? await resolveCompareImage(item.config, compareFile, options)
      : undefined;
    const work = path.join(path.dirname(options.cacheDir), "work", `${recorded.hash}-${item.id}`);
    await rm(work, { recursive: true, force: true });
    try {
      const style = styleFromConfig(item.config, { allowOutsidePaths: options.allowOutsidePaths });
      if (compareImage) style.compareImage = compareImage;
      const composite = await compositeRecording({
        timeline: recorded.timeline,
        style,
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
        chapters: recorded.timeline.chapters ?? [],
        chapterLeadIn: recorded.timeline.titleCard?.title,
        durationMs: recorded.timeline.durationMs,
        audio,
        title: recorded.timeline.titleCard?.title ?? recorded.timeline.title ?? "rolltape demo",
        theme: (item.config.theme === "light" ? "light" : "dark") as "light" | "dark",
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
        hotspots: composite.hotspots,
      });
      const settingsMeta = {
        colorScheme: effectiveColorScheme(item.config),
        camera: item.config.camera ?? "zoom",
        ...(item.config.attribution !== undefined ? { attribution: item.config.attribution } : {}),
      };
      const meta: FrameMeta = {
        variant: item.label,
        frames: composite.frameCount,
        fps: composite.fps,
        width: composite.width,
        height: composite.height,
        durationMs: recorded.timeline.durationMs,
        ...settingsMeta,
      };
      outputs.push(...encoded.map((file) => decorate(file, meta)));
      if (encodedKey) {
        await writeEncodedCache(options.cacheDir, encodedKey, encoded, meta).catch(() => undefined);
      }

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
          hotspots: social.hotspots,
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
              ...settingsMeta,
            }),
          ),
        );
      }

      for (const extra of composite.aspects ?? []) {
        const suffix = extra.aspect.replace(":", "x");
        const visual = item.config.outputs.filter(
          (output) => output.format !== "srt" && output.format !== "vtt" && output.format !== "html",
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
          hotspots: extra.result.hotspots,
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
              ...settingsMeta,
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
  return { outputs, fromCache, encodedFromCache, variants, ...(cueFiles.length ? { cueFiles } : {}) };
}

/** Audio tracks resolved/confined, plus SFX events when Set Sound is on. */
function resolveAudio(
  config: TapeConfig,
  timeline: {
    clicks: { t: number }[];
    typed?: { t: number }[];
    keys: { t: number }[];
    cues?: { t: number; name: string; kind: string }[];
    chapters?: { t: number; name: string }[];
  },
  allowOutsidePaths?: boolean,
): AudioRequest | undefined {
  const cueTime = (name: string): number => {
    const mark =
      timeline.cues?.find((cue) => cue.kind !== "action" && cue.name === name) ??
      timeline.chapters?.find((chapter) => chapter.name === name);
    if (!mark) throw new Error(`Audio at=${name} has no matching Cue or Chapter in the recording.`);
    return mark.t;
  };
  const tracks = (config.audio ?? []).map((track) => ({
    file: resolveTapeFilePath(config.file, track.file, {
      allowOutsidePaths,
      label: "Audio file",
      loc: track.loc,
    }),
    volume: track.volume,
    fadeMs: track.fadeMs,
    kind: track.kind,
    ...(track.atCue !== undefined ? { startMs: cueTime(track.atCue) } : {}),
  }));
  const sfx: SfxEvent[] = config.sound
    ? [
        ...timeline.clicks.map((click) => ({ tMs: click.t, kind: "click" as const })),
        ...(timeline.typed ?? []).map((typed) => ({ tMs: typed.t, kind: "key" as const })),
        ...timeline.keys.map((key) => ({ tMs: key.t, kind: "key" as const })),
      ]
    : [];
  if (tracks.length === 0 && sfx.length === 0) return undefined;
  return { tracks, sfx };
}

/**
 * Compare <before>: an image is used as-is; a .tape is recorded (capture
 * cache applies) and its last captured frame is the before state.
 */
async function resolveCompareImage(
  config: TapeConfig,
  compareFile: string,
  options: RenderOptions & { cacheDir: string },
): Promise<string> {
  if (/\.(png|jpe?g|webp)$/i.test(compareFile)) return compareFile;
  if (/\.tape$/i.test(compareFile)) {
    const source = await readFile(compareFile, "utf8");
    const beforeConfig = validateTape(parseTape(source, compareFile));
    const recorded = await recordTape({
      config: beforeConfig,
      cacheDir: options.cacheDir,
      noCache: options.noCache,
      allowOutsidePaths: options.allowOutsidePaths,
      log: options.log,
    });
    const last = recorded.timeline.frames[recorded.timeline.frames.length - 1];
    if (!last) throw new Error(`Compare tape ${compareFile} captured no frames.`);
    return last.file;
  }
  throw new TapeError(
    `Compare file must be a .png, .jpg, .webp image or a .tape. Got '${config.compare?.file}'.`,
    {
      file: config.file,
      line: config.compare?.loc.line ?? 1,
      column: config.compare?.loc.column ?? 1,
    },
  );
}

async function fileHash(file: string | undefined): Promise<string> {
  if (!file) return "";
  try {
    return createHash("sha256").update(await readFile(file)).digest("hex").slice(0, 24);
  } catch {
    return "missing";
  }
}

async function encodedCacheKey(
  config: TapeConfig,
  captureHash: string,
  audio: AudioRequest | undefined,
  chapters: readonly { t: number; name: string }[],
  compareFile: string | undefined,
  options: RenderOptions & { cacheDir: string },
): Promise<string> {
  const { outputs: _outputs, file: _file, ...rest } = config;
  const fontFile =
    config.font && isFontFile(config.font)
      ? resolveTapeFilePath(config.file, config.font, {
          allowOutsidePaths: options.allowOutsidePaths,
          label: "Set Font file",
          loc: config.fontLoc,
        })
      : undefined;
  const material = {
    // Bump when compositor/encoder output changes, so an upgraded
    // rolltape never serves stale encoded outputs from .rolltape.
    // v6: attribution footer safe area + Camera fit preset.
    v: 6,
    captureHash,
    config: rest,
    formats: config.outputs.map((output) => output.format),
    maxSize: options.maxSize ?? null,
    audio: audioFingerprint(audio, chapters),
    compare: await fileHash(compareFile),
    font: await fileHash(fontFile),
  };
  return createHash("sha256").update(JSON.stringify(material)).digest("hex").slice(0, 24);
}

interface EncodedCacheMeta {
  meta: FrameMeta;
  outputs: { format: OutputFormat; bytes: number; withinBudget?: boolean }[];
}

async function readEncodedCache(
  cacheDir: string,
  key: string,
  outputs: TapeConfig["outputs"],
  variant: string,
): Promise<RenderedFile[] | null> {
  const dir = path.join(path.dirname(cacheDir), "encoded", key);
  try {
    const meta = JSON.parse(await readFile(path.join(dir, "meta.json"), "utf8")) as EncodedCacheMeta;
    if (meta.outputs.length !== outputs.length) return null;
    const rendered: RenderedFile[] = [];
    for (let index = 0; index < outputs.length; index++) {
      const cached = meta.outputs[index]!;
      if (cached.format !== outputs[index]!.format) return null;
      const destination = outputs[index]!.file;
      await mkdir(path.dirname(path.resolve(destination)), { recursive: true });
      await copyFile(path.join(dir, `${index}.${cached.format}`), destination);
      const file: EncodedFile = { file: destination, format: cached.format, bytes: cached.bytes };
      if (cached.withinBudget !== undefined) file.withinBudget = cached.withinBudget;
      rendered.push(decorate(file, { ...meta.meta, variant }));
    }
    return rendered;
  } catch {
    return null;
  }
}

async function writeEncodedCache(
  cacheDir: string,
  key: string,
  encoded: EncodedFile[],
  meta: FrameMeta,
): Promise<void> {
  const dir = path.join(path.dirname(cacheDir), "encoded", key);
  await mkdir(dir, { recursive: true });
  for (let index = 0; index < encoded.length; index++) {
    await copyFile(encoded[index]!.file, path.join(dir, `${index}.${encoded[index]!.format}`));
  }
  const stored: EncodedCacheMeta = {
    meta,
    outputs: encoded.map((file) => ({
      format: file.format,
      bytes: file.bytes,
      ...(file.withinBudget !== undefined ? { withinBudget: file.withinBudget } : {}),
    })),
  };
  await writeFile(path.join(dir, "meta.json"), `${JSON.stringify(stored, null, 2)}\n`);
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
