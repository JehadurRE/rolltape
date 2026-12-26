import { describe, expect, it } from "vitest";
import { parseTape, validateTape, type BBox } from "@rolltape/core";
import { recordingCacheKey } from "./cache.js";
import { expectedStateCount, simulateTimeline } from "./simulate.js";

const card: BBox = { x: 40, y: 40, width: 80, height: 40 };
const done: BBox = { x: 600, y: 40, width: 120, height: 80 };
const chart: BBox = { x: 100, y: 200, width: 400, height: 160 };

function tape(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("highlight and drag timeline", () => {
  it("holds a highlight mark with the measured box and no new frame", () => {
    const config = tape('Set Width 800\nSet Height 500\nGoto https://example.com\nHighlight "#chart" 1.6s\n');
    expect(expectedStateCount(config.actions)).toBe(1);
    const timeline = simulateTimeline({ config, boxes: { "#chart": chart }, states: ["only.png"] });
    expect(timeline.highlights).toHaveLength(1);
    expect(timeline.highlights[0]).toMatchObject({ durationMs: 1600, box: chart });
    expect(timeline.scale).toBe(2);
    // Cursor glides onto the highlighted target.
    const last = timeline.pointer[timeline.pointer.length - 1]!;
    expect(last.x).toBe(300);
    expect(last.y).toBe(280);
    expect(timeline.durationMs).toBeGreaterThan(1600);
  });

  it("drags between centers with intermediate keyframes and one new frame", () => {
    const config = tape('Set Width 800\nSet Height 500\nGoto https://example.com\nDrag "#card" "#done" 900ms\n');
    expect(expectedStateCount(config.actions)).toBe(2);
    const timeline = simulateTimeline({
      config,
      boxes: { "#card": card, "#done": done },
      states: ["before.png", "after.png"],
    });
    expect(timeline.drags).toHaveLength(1);
    expect(timeline.drags[0]).toMatchObject({
      durationMs: 900,
      from: { x: 80, y: 60 },
      to: { x: 660, y: 80 },
    });
    const during = timeline.pointer.filter(
      (key) => key.t > timeline.drags[0]!.t && key.t < timeline.drags[0]!.t + 900,
    );
    expect(during.length).toBeGreaterThan(2);
    const end = timeline.pointer[timeline.pointer.length - 1]!;
    expect(end.x).toBe(660);
    expect(end.y).toBe(80);
    expect(timeline.frames.map((frame) => frame.file)).toEqual(["before.png", "after.png"]);
  });

  it("keys the capture cache on scale, highlight target, and drag endpoints", () => {
    const base = tape('Goto https://example.com\nHighlight "#chart" 1s\nDrag "#card" "#done" 900ms\n');
    const retina = tape('Set Scale 3\nGoto https://example.com\nHighlight "#chart" 1s\nDrag "#card" "#done" 900ms\n');
    const longer = tape('Goto https://example.com\nHighlight "#chart" 3s\nDrag "#card" "#done" 2s\n');
    const otherTarget = tape('Goto https://example.com\nHighlight "#table" 1s\nDrag "#card" "#done" 900ms\n');
    const otherDrop = tape('Goto https://example.com\nHighlight "#chart" 1s\nDrag "#card" "#todo" 900ms\n');
    expect(recordingCacheKey(retina)).not.toBe(recordingCacheKey(base));
    expect(recordingCacheKey(longer)).toBe(recordingCacheKey(base));
    expect(recordingCacheKey(otherTarget)).not.toBe(recordingCacheKey(base));
    expect(recordingCacheKey(otherDrop)).not.toBe(recordingCacheKey(base));
  });
});
