import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { BBox, TapeConfig, TapePathOptions } from "@rolltape/core";
import { TapeError, effectiveColorScheme, resolveTapeFilePath } from "@rolltape/core";

// Version 5: continuous capture also samples goto/click/scroll and
// Click wait=/wait-url= destinations; exact/nth occurrence targets
// keep separate boxes. Older captures must re-record once.
export const CACHE_VERSION = 5;

export interface CaptureManifest {
  version: number;
  hash: string;
  width: number;
  height: number;
  scale?: number;
  title: string;
  url: string;
  boxes: Record<string, BBox>;
  states: string[];
  continuous?: {
    waits: Record<number, { durationMs: number; frames: { offsetMs: number; file: string }[] }>;
  };
}

export function captureFingerprint(config: TapeConfig, options: TapePathOptions = {}): unknown {
  return {
    v: CACHE_VERSION,
    width: config.width,
    height: config.height,
    scale: config.scale,
    locale: config.locale,
    colorScheme: config.colorScheme ?? effectiveColorScheme(config),
    masks: config.masks,
    // Device preset changes the browser context (mobile UA, touch), so it
    // is part of the capture. Title/outro cards, chapters, Audio, Compare,
    // Sound, and Motion are composite/encode-only: changing them reuses
    // the capture (audio still busts the encoded-output cache in the CLI).
    device: config.device ?? null,
    capture: config.capture ?? "steps",
    actions: config.actions.flatMap((action): unknown[] => {
      switch (action.kind) {
        case "goto":
          return [{ kind: "goto", url: action.url }];
        case "click":
          return [
            {
              kind: "click",
              target: action.target,
              waitUrl: action.waitUrl ?? null,
              waitTarget: action.waitTarget ?? null,
              exact: action.exact ?? null,
              nth: action.nth ?? null,
            },
          ];
        case "type":
          return [{ kind: "type", target: action.target ?? null, text: action.text }];
        case "key":
          return [{ kind: "key", key: action.key }];
        case "hover":
          return [{ kind: "hover", target: action.target, exact: action.exact ?? null, nth: action.nth ?? null }];
        case "scroll":
          return [
            {
              kind: "scroll",
              target: action.target ?? null,
              direction: action.direction,
              amount: action.amount,
            },
          ];
        case "wait":
          if (!action.target && !action.text) return [];
          return [{ kind: "wait", target: action.target ?? null, text: action.text ?? null }];
        case "zoom":
          return [{ kind: "zoom", target: action.target }];
        case "highlight":
          return [{ kind: "highlight", target: action.target }];
        case "drag":
          return [{ kind: "drag", from: action.from, to: action.to }];
        case "upload":
          return [
            {
              kind: "upload",
              target: action.target,
              files: action.files.map((file) => ({ file, sha256: fileHash(config, file, options) })),
            },
          ];
        case "mock":
          return [
            {
              kind: "mock",
              method: action.method,
              pattern: action.pattern,
              status: action.status,
              delayMs: action.delayMs,
              body:
                action.body?.kind === "inline"
                  ? { kind: "inline", json: action.body.json }
                  : action.body?.kind === "file"
                    ? { kind: "file", file: action.body.file, sha256: fileHash(config, action.body.file, options) }
                    : null,
            },
          ];
        case "mockHar":
          return [{ kind: "mockHar", file: action.file, sha256: fileHash(config, action.file, options) }];
        default:
          return [];
      }
    }),
  };
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sortValue(item));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) sorted[key] = sortValue(record[key]);
    return sorted;
  }
  return value;
}

export function recordingCacheKey(config: TapeConfig, options: TapePathOptions = {}): string {
  return createHash("sha256").update(stableStringify(captureFingerprint(config, options))).digest("hex").slice(0, 24);
}

export async function readCapture(cacheDir: string, hash: string): Promise<CaptureManifest | null> {
  const dir = path.join(cacheDir, hash);
  const manifestPath = path.join(dir, "manifest.json");
  try {
    const raw = await readFile(manifestPath, "utf8");
    const manifest = JSON.parse(raw) as CaptureManifest;
    if (manifest.version !== CACHE_VERSION || manifest.hash !== hash) return null;
    for (const state of manifest.states) {
      await access(path.resolve(dir, state));
    }
    const continuous = manifest.continuous
      ? {
          waits: Object.fromEntries(
            Object.entries(manifest.continuous.waits).map(([index, wait]) => [
              index,
              {
                durationMs: wait.durationMs,
                frames: wait.frames.map((frame) => ({ offsetMs: frame.offsetMs, file: path.resolve(dir, frame.file) })),
              },
            ]),
          ),
        }
      : undefined;
    if (continuous) {
      for (const wait of Object.values(continuous.waits)) {
        for (const frame of wait.frames) await access(frame.file);
      }
    }
    return {
      ...manifest,
      states: manifest.states.map((state) => path.resolve(dir, state)),
      ...(continuous ? { continuous } : {}),
    };
  } catch {
    return null;
  }
}

export async function writeCapture(cacheDir: string, manifest: CaptureManifest): Promise<string> {
  const dir = path.join(cacheDir, manifest.hash);
  await mkdir(dir, { recursive: true });
  const relative: CaptureManifest = {
    ...manifest,
    states: manifest.states.map((state) => path.relative(dir, state)),
    ...(manifest.continuous
      ? {
          continuous: {
            waits: Object.fromEntries(
              Object.entries(manifest.continuous.waits).map(([index, wait]) => [
                index,
                {
                  durationMs: wait.durationMs,
                  frames: wait.frames.map((frame) => ({
                    offsetMs: frame.offsetMs,
                    file: path.relative(dir, frame.file),
                  })),
                },
              ]),
            ),
          },
        }
      : {}),
  };
  await writeFile(path.join(dir, "manifest.json"), `${JSON.stringify(relative, null, 2)}\n`);
  return dir;
}

export async function clearCapture(cacheDir: string, hash: string): Promise<void> {
  await rm(path.join(cacheDir, hash), { recursive: true, force: true });
}

/**
 * Resolve a tape-relative path (Upload file, Mock fixture, HAR, font),
 * confined to the tape directory unless `allowOutsidePaths` is set.
 */
export function resolveTapePath(
  config: Pick<TapeConfig, "file">,
  file: string,
  options: TapePathOptions = {},
): string {
  return resolveTapeFilePath(config.file, file, options);
}

function fileHash(config: TapeConfig, file: string, options: TapePathOptions): string {
  // A confinement escape is a positioned TapeError, not a missing file:
  // never hash (read) a file outside the tape directory by default.
  const resolved = resolveTapePath(config, file, options);
  try {
    return createHash("sha256").update(readFileSync(resolved)).digest("hex");
  } catch (error) {
    if (error instanceof TapeError) throw error;
    // Missing files hash as a marker: the key changes (so a warm cache is
    // not reused) and recordTape's preflight reports the positioned error.
    return "missing";
  }
}
