import { createHash } from "node:crypto";
import { createRequire } from "node:module";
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
export type DiffMethod = "hash" | "pixels" | "dimensions" | "missing-baseline";

export interface DiffResult {
  status: DiffStatus;
  ratio: number;
  method: DiffMethod;
  diffPixels?: number;
  totalPixels?: number;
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

function isPng(buffer: Buffer): boolean {
  return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
}
