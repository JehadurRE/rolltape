import { describe, expect, it } from "vitest";
import { parseTape, validateTape, type BBox } from "@rolltape/core";
import { expectedStateCount, simulateTimeline } from "./simulate.js";

const box: BBox = { x: 100, y: 80, width: 40, height: 20 };
const chart: BBox = { x: 200, y: 300, width: 400, height: 180 };

function tape(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("timeline simulation", () => {
  it("places the cursor on element centers and holds captions", () => {
    const config = tape(`
Set Width 800
Set Height 500
Goto https://example.com
Click "Save"
Type "#name" "Hi" 10ms
Zoom "#chart" 1.6 1s
Caption "Saved" 2s
`);
    const states = Array.from({ length: expectedStateCount(config.actions) }, (_, index) => `state-${index}.png`);
    const timeline = simulateTimeline({
      config,
      boxes: { Save: box, "#name": box, "#chart": chart },
      states,
      title: "Example",
    });
    expect(timeline.frames).toHaveLength(states.length);
    expect(timeline.pointer[0]).toMatchObject({ t: 0, x: 400, y: 250 });
    const click = timeline.clicks[0];
    expect(click?.x).toBe(120);
    expect(click?.y).toBe(90);
    expect(timeline.zooms[0]).toMatchObject({ x: 400, y: 390, scale: 1.6, durationMs: 1000 });
    expect(timeline.captions[0]).toMatchObject({ text: "Saved", durationMs: 2000 });
    expect(timeline.durationMs).toBeGreaterThan(3000);
    expect(timeline.frames.every((frame, index) => frame.file === states[index])).toBe(true);
  });

  it("does not require new frames when only a caption changes", () => {
    const first = tape('Set Width 640\nSet Height 400\nGoto https://example.com\nCaption "One" 1s\n');
    const second = tape('Set Width 640\nSet Height 400\nGoto https://example.com\nCaption "Two" 3s\n');
    expect(expectedStateCount(first.actions)).toBe(expectedStateCount(second.actions));
    const states = ["only.png"];
    const boxes = {};
    const a = simulateTimeline({ config: first, boxes, states, url: "https://example.com" });
    const b = simulateTimeline({ config: second, boxes, states, url: "https://example.com" });
    expect(a.frames).toEqual(b.frames);
    expect(b.captions[0]?.text).toBe("Two");
    expect(b.durationMs).toBeGreaterThan(a.durationMs);
  });
});
