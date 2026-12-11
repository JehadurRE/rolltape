import { describe, expect, it } from "vitest";
import { buildZoomSpans, cameraAt, clampCamera, sourceRect } from "./camera.js";
import { cursorAt, ripplesAt } from "./cursor.js";
import { EASE_OUT, cubicBezier } from "./easing.js";
import { parseLinearGradient } from "./gradient.js";

describe("easing", () => {
  it("is pinned at the ends and monotonic", () => {
    expect(EASE_OUT(0)).toBe(0);
    expect(EASE_OUT(1)).toBe(1);
    let previous = 0;
    for (let step = 1; step <= 20; step++) {
      const value = EASE_OUT(step / 20);
      expect(value).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = value;
    }
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.35)).toBeCloseTo(0.35, 5);
  });
});

describe("cursor", () => {
  it("hits keyframe endpoints and eases between them", () => {
    const keys = [
      { t: 0, x: 0, y: 10 },
      { t: 400, x: 200, y: 10 },
    ];
    expect(cursorAt(keys, -10)).toEqual({ x: 0, y: 10 });
    expect(cursorAt(keys, 0)).toEqual({ x: 0, y: 10 });
    const end = cursorAt(keys, 400);
    expect(end.x).toBeCloseTo(200, 4);
    expect(end.y).toBeCloseTo(10, 4);
    const mid = cursorAt(keys, 200);
    expect(mid.x).toBeGreaterThan(0);
    expect(mid.x).toBeLessThan(200);
    expect(cursorAt(keys, 500).x).toBeCloseTo(200, 4);
  });

  it("fades the click ripple", () => {
    const early = ripplesAt([{ t: 100, x: 5, y: 5 }], 120)[0];
    const late = ripplesAt([{ t: 100, x: 5, y: 5 }], 500)[0];
    expect(early).toBeDefined();
    expect(late).toBeDefined();
    expect(late!.radius).toBeGreaterThan(early!.radius);
    expect(late!.alpha).toBeLessThan(early!.alpha);
    expect(ripplesAt([{ t: 100, x: 5, y: 5 }], 2000)).toEqual([]);
  });
});

describe("camera", () => {
  const viewport = { width: 800, height: 600 };

  it("never pans the source rectangle off the page", () => {
    const spans = buildZoomSpans(
      {
        clicks: [{ t: 400, x: 2, y: 2 }],
        zooms: [{ t: 1200, durationMs: 800, scale: 3.2, x: 790, y: 590 }],
        captions: [],
        durationMs: 3000,
      },
      true,
      2,
    );
    for (let t = 0; t <= 3000; t += 50) {
      const camera = cameraAt(spans, t, viewport);
      const rect = sourceRect(camera, viewport);
      expect(camera.scale).toBeGreaterThanOrEqual(1);
      expect(camera.scale).toBeLessThanOrEqual(4);
      expect(rect.x).toBeGreaterThanOrEqual(-0.01);
      expect(rect.y).toBeGreaterThanOrEqual(-0.01);
      expect(rect.x + rect.w).toBeLessThanOrEqual(viewport.width + 0.01);
      expect(rect.y + rect.h).toBeLessThanOrEqual(viewport.height + 0.01);
    }
  });

  it("holds an explicit zoom through a following caption", () => {
    const spans = buildZoomSpans(
      {
        clicks: [],
        zooms: [{ t: 0, durationMs: 1000, scale: 1.8, x: 400, y: 300 }],
        captions: [{ t: 1000, text: "Charts", durationMs: 2000 }],
        durationMs: 3000,
      },
      false,
      1.5,
    );
    const duringCaption = cameraAt(spans, 1800, viewport);
    expect(duringCaption.scale).toBeGreaterThan(1.7);
    const clamped = clampCamera({ cx: -100, cy: 10_000, scale: 9 }, viewport);
    expect(clamped.scale).toBe(4);
    expect(clamped.cx).toBeGreaterThan(0);
    expect(clamped.cy).toBeLessThan(viewport.height);
  });

  it("is continuous across a span boundary", () => {
    const spans = buildZoomSpans(
      {
        clicks: [{ t: 600, x: 400, y: 300 }],
        zooms: [],
        captions: [],
        durationMs: 2000,
      },
      true,
      1.5,
    );
    const span = spans[0]!;
    const before = cameraAt(spans, span.tIn - 1, viewport);
    const after = cameraAt(spans, span.tIn + 1, viewport);
    expect(Math.abs(before.scale - after.scale)).toBeLessThan(0.05);
    expect(Math.abs(before.cx - after.cx)).toBeLessThan(8);
  });
});

describe("gradients", () => {
  it("parses angles and percentage stops", () => {
    const gradient = parseLinearGradient("linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)");
    expect(gradient?.angle).toBe(145);
    expect(gradient?.stops.map((stop) => stop.at)).toEqual([0, 0.46, 1]);
  });
});
