import { describe, expect, it } from "vitest";
import { gifAttempts } from "./encode.js";

describe("gif budget ladder", () => {
  it("caps retina widths at 1200px so Scale 2/3 still fits MaxGifSize", () => {
    // 1280 CSS px at Scale 2 composites to ~2848px wide with padding.
    const attempts = gifAttempts(2848, 24);
    expect(attempts[0]).toEqual({ fps: 15, width: 1200, maxColors: 256 });
    expect(attempts.every((attempt) => attempt.width <= 1200)).toBe(true);
    expect(attempts[attempts.length - 1]!.fps).toBe(8);
  });

  it("tries 256, then 128, then 64 colours before lowering fps", () => {
    const attempts = gifAttempts(800, 12);
    expect(attempts.slice(0, 3)).toEqual([
      { fps: 12, width: 800, maxColors: 256 },
      { fps: 12, width: 800, maxColors: 128 },
      { fps: 12, width: 800, maxColors: 64 },
    ]);
    expect(attempts[3]!.fps).toBeLessThan(12);
    expect(attempts.slice(3).every((attempt) => attempt.maxColors === 64)).toBe(true);
    expect(attempts[attempts.length - 1]!.width).toBeLessThan(800);
    expect(attempts[attempts.length - 1]!.width).toBeGreaterThanOrEqual(480);
  });

  it("caps GIF fps at 15 even when the tape runs at 60", () => {
    expect(gifAttempts(1280, 60)[0]!.fps).toBe(15);
  });
});
