import { describe, expect, it } from "vitest";
import { buildZoomSpans, cameraAt } from "./camera.js";

const viewport = { width: 1000, height: 600 };

describe("v0.7.0 continuous overlapping zoom", () => {
  it("never snaps back to center between back-to-back clicks", () => {
    const spans = buildZoomSpans(
      {
        clicks: [
          { t: 1000, x: 200, y: 200 },
          { t: 1400, x: 820, y: 180 },
          { t: 1800, x: 780, y: 220 },
        ],
        zooms: [],
        captions: [],
        durationMs: 4000,
      },
      true,
      1.5,
    );
    let previous = cameraAt(spans, 0, viewport);
    let maxStep = 0;
    for (let t = 10; t <= 4000; t += 10) {
      const camera = cameraAt(spans, t, viewport);
      maxStep = Math.max(maxStep, Math.hypot(camera.cx - previous.cx, camera.cy - previous.cy));
      previous = camera;
    }
    // 10ms steps: a recenter snap would jump hundreds of px at once.
    expect(maxStep).toBeLessThan(60);
    // Mid-overlap the camera is between the two targets, not at center.
    const mid = cameraAt(spans, 1500, viewport);
    expect(Math.hypot(mid.cx - 500, mid.cy - 300)).toBeGreaterThan(80);
    // It settles on the last click and returns to rest at the end.
    const settled = cameraAt(spans, 2300, viewport);
    expect(settled.scale).toBeGreaterThan(1.2);
    expect(cameraAt(spans, 4000, viewport)).toMatchObject({ cx: 500, cy: 300, scale: 1 });
  });

  it("single span still lands exactly on target at full weight", () => {
    const spans = buildZoomSpans(
      { clicks: [{ t: 1000, x: 250, y: 200 }], zooms: [], captions: [], durationMs: 3000 },
      true,
      1.5,
    );
    const hold = cameraAt(spans, 1300, viewport);
    expect(hold.scale).toBeCloseTo(1.5, 5);
  });
});
