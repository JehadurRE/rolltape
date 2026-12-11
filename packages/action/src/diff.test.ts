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
