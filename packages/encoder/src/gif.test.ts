import { describe, expect, it } from "vitest";
import { gifAttempts } from "./encode.js";

describe("gif budget ladder", () => {
  it("caps retina widths at 1200px so Scale 2/3 still fits MaxGifSize", () => {
    // 1280 CSS px at Scale 2 composites to ~2848px wide with padding.
    const attempts = gifAttempts(2848, 24);
    expect(attempts[0]).toEqual({ fps: 15, width: 1200 });
    expect(attempts.every((attempt) => attempt.width <= 1200)).toBe(true);
    expect(attempts[attempts.length - 1]!.fps).toBe(8);
  });

  it("keeps small outputs at native width and walks fps down first", () => {
    const attempts = gifAttempts(800, 12);
    expect(attempts[0]).toEqual({ fps: 12, width: 800 });
    expect(attempts.map((attempt) => attempt.fps)).toEqual([12, 9, 8, 8, 8, 8]);
    expect(attempts[attempts.length - 1]!.width).toBeLessThan(800);
    expect(attempts[attempts.length - 1]!.width).toBeGreaterThanOrEqual(480);
  });
});
