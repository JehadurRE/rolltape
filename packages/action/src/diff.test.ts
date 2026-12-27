import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { compareBuffers } from "./diff.js";

const require = createRequire(import.meta.url);
const { PNG } = require("pngjs") as {
  PNG: {
    new (options: { width: number; height: number }): { width: number; height: number; data: Buffer };
    sync: { write(png: { width: number; height: number; data: Buffer }): Buffer };
  };
};

function image(
  width: number,
  height: number,
  fill: [number, number, number, number],
  edits: Array<{ index: number; color: [number, number, number, number] }> = [],
): Buffer {
  const png = new PNG({ width, height });
  for (let index = 0; index < width * height; index++) {
    const color = edits.find((edit) => edit.index === index)?.color ?? fill;
    png.data[index * 4] = color[0];
    png.data[index * 4 + 1] = color[1];
    png.data[index * 4 + 2] = color[2];
    png.data[index * 4 + 3] = color[3];
  }
  return PNG.sync.write(png);
}

describe("diff detection", () => {
  it("treats a missing baseline as added", () => {
    const after = image(4, 4, [0, 0, 0, 255]);
    expect(compareBuffers(undefined, after, 0.001)).toMatchObject({ status: "added", method: "missing-baseline", ratio: 1 });
  });

  it("treats identical bytes as unchanged before decoding pixels", () => {
    const png = image(4, 4, [10, 20, 30, 255]);
    expect(compareBuffers(png, Buffer.from(png), 0)).toMatchObject({ status: "unchanged", method: "hash", ratio: 0 });
  });

  it("ignores a pixel change under the threshold and flags one over it", () => {
    const before = image(10, 10, [255, 255, 255, 255]);
    const after = image(10, 10, [255, 255, 255, 255], [{ index: 0, color: [0, 0, 0, 255] }]);
    const under = compareBuffers(before, after, 0.02);
    expect(under.status).toBe("unchanged");
    expect(under.method).toBe("pixels");
    expect(under.ratio).toBeCloseTo(0.01, 5);
    expect(compareBuffers(before, after, 0.001).status).toBe("changed");
  });

  it("reports a dimension mismatch and a non-png byte change", () => {
    expect(compareBuffers(image(2, 2, [0, 0, 0, 255]), image(3, 3, [0, 0, 0, 255]), 0.5)).toMatchObject({
      status: "changed",
      method: "dimensions",
      ratio: 1,
    });
    const gif = Buffer.from("GIF89a-demo");
    expect(compareBuffers(gif, Buffer.from("GIF89a-other"), 0.5)).toMatchObject({ status: "changed", method: "hash", ratio: 1 });
    expect(compareBuffers(gif, Buffer.from(gif), 0)).toMatchObject({ status: "unchanged", method: "hash" });
  });
});

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { compareMedia, resolveFfmpeg } from "./diff.js";

function renderClip(color: string, file: string, crf = "20"): Buffer {
  execFileSync(resolveFfmpeg(), [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `color=c=${color}:s=160x90:r=10:d=1`,
    ...(file.endsWith(".gif")
      ? ["-vf", "fps=10", file]
      : ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", crf, file]),
  ]);
  return readFileSync(file);
}

describe("frame-sampled visual regression", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "rolltape-diff-test-"));

  it("byte-identical video takes the hash fast-path", async () => {
    const clip = renderClip("red", path.join(dir, "a.mp4"));
    await expect(compareMedia(clip, Buffer.from(clip), 0, { fileName: "demo.mp4" })).resolves.toMatchObject({
      status: "unchanged",
      method: "hash",
      ratio: 0,
    });
  }, 30_000);

  it("visually identical re-encode stays below threshold", async () => {
    const before = renderClip("blue", path.join(dir, "b1.mp4"), "18");
    const after = renderClip("blue", path.join(dir, "b2.mp4"), "28");
    const result = await compareMedia(before, after, 0.01, { fileName: "demo.mp4" });
    expect(result.method).toBe("frames");
    expect(result.status).toBe("unchanged");
    expect(result.framesCompared).toBe(5);
    expect(result.maxRatio).toBeLessThanOrEqual(0.01);
    expect(result.meanRatio).toBeLessThanOrEqual(result.maxRatio!);
  }, 30_000);

  it("visually changed video and gif flag above threshold", async () => {
    const before = renderClip("red", path.join(dir, "c1.mp4"));
    const after = renderClip("green", path.join(dir, "c2.mp4"));
    const result = await compareMedia(before, after, 0.001, { fileName: "demo.mp4" });
    expect(result).toMatchObject({ status: "changed", method: "frames", changedFrames: 5 });
    expect(result.maxRatio).toBeGreaterThan(0.5);

    const gifBefore = renderClip("red", path.join(dir, "c1.gif"));
    const gifAfter = renderClip("green", path.join(dir, "c2.gif"));
    await expect(
      compareMedia(gifBefore, gifAfter, 0.001, { fileName: "demo.gif" }),
    ).resolves.toMatchObject({ status: "changed", method: "frames" });
  }, 30_000);

  it("missing baseline and dimension mismatch report without crashing", async () => {
    const clip = renderClip("red", path.join(dir, "d.mp4"));
    await expect(compareMedia(undefined, clip, 0.001, { fileName: "demo.mp4" })).resolves.toMatchObject({
      status: "added",
      method: "missing-baseline",
    });
    const small = path.join(dir, "small.mp4");
    execFileSync(resolveFfmpeg(), [
      "-y", "-hide_banner", "-loglevel", "error",
      "-f", "lavfi", "-i", "color=c=red:s=80x45:r=10:d=1",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", small,
    ]);
    await expect(
      compareMedia(clip, readFileSync(small), 0.5, { fileName: "demo.mp4" }),
    ).resolves.toMatchObject({ status: "changed", method: "dimensions" });
    await expect(
      compareMedia(Buffer.from("not a video"), clip, 0.5, { fileName: "demo.mp4" }),
    ).resolves.toMatchObject({ status: "changed", method: "hash" });
  }, 30_000);
});
