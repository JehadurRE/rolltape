import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { recordingCacheKey } from "./cache.js";
import { deviceContextOptions, toFrameBox } from "./record.js";
import { expectedStateCount, simulateTimeline } from "./simulate.js";

function tape(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("cards/chapters on the virtual clock", () => {
  it("offsets marks by the title card and extends duration with the outro", () => {
    const config = tape(
      'TitleCard "Hi" 2s\nGoto https://example.com\nChapter "Start"\nCaption "Yo" 1s\nType "#n" "ab" 10ms\nOutroCard "Bye" 1.5s\n',
    );
    const states = Array.from({ length: expectedStateCount(config.actions) }, (_, i) => `s${i}.png`);
    const timeline = simulateTimeline({ config, boxes: { "#n": { x: 0, y: 0, width: 10, height: 10 } }, states });
    expect(timeline.titleCard).toMatchObject({ title: "Hi", durationMs: 2000 });
    expect(timeline.outroCard).toMatchObject({ title: "Bye", durationMs: 1500 });
    // Goto hold is 420ms after the 2s title card.
    expect(timeline.chapters).toEqual([{ t: 2420, name: "Start" }]);
    expect(timeline.captions[0]?.t).toBe(2420);
    expect(timeline.typed).toHaveLength(2);
    expect(timeline.typed![0]!.t).toBeGreaterThan(3420);
    const contentEnd = timeline.durationMs - 1500;
    expect(contentEnd).toBeGreaterThanOrEqual(timeline.typed![1]!.t);
  });

  it("chapter/audio/card edits reuse the capture cache; device busts it", () => {
    const base = tape("Goto https://example.com\nClick \"Save\"\n");
    const styled = tape(
      'TitleCard "Hi"\nAudio music.mp3\nCompare before.png\nSet Sound on\nSet Motion spring\nGoto https://example.com\nChapter "A"\nClick "Save"\nOutroCard "Bye"\n',
    );
    expect(recordingCacheKey(styled)).toBe(recordingCacheKey(base));
    const device = tape("Set Device iphone-15\nGoto https://example.com\nClick \"Save\"\n");
    expect(recordingCacheKey(device)).not.toBe(recordingCacheKey(base));
  });
});

describe("device context", () => {
  it("takes mobile UA/touch from Playwright devices", () => {
    const iphone = deviceContextOptions(tape("Set Device iphone-15\nGoto https://example.com\n"), "dark");
    expect(iphone.userAgent).toContain("iPhone");
    expect(iphone.hasTouch).toBe(true);
    expect(iphone.isMobile).toBe(true);
    expect(iphone.viewport).toEqual({ width: 393, height: 852 });
    const pixel = deviceContextOptions(tape("Set Device pixel-8\nGoto https://example.com\n"), "dark");
    expect(pixel.userAgent).toContain("Pixel 8");
    const desktop = deviceContextOptions(tape("Goto https://example.com\n"), "dark");
    expect(desktop.userAgent).toBeUndefined();
    expect(desktop.hasTouch).toBeUndefined();
  });

  it("maps layout boxes into frame coordinates by the visual viewport scale", () => {
    // iphone-15 page without a viewport meta: layout is 980px wide,
    // scaled into the 393px frame, so a layout box at x=700,y=1000
    // (center 800,1050) lands inside the 393x852 frame.
    const frame = toFrameBox({ x: 700, y: 1000, width: 200, height: 100 }, 393 / 980);
    expect(frame.x).toBeCloseTo(280.7, 1);
    expect(frame.y).toBeCloseTo(401.0, 1);
    expect(frame.x + frame.width / 2).toBeCloseTo(320.8, 1);
    expect(frame.y + frame.height / 2).toBeCloseTo(421.1, 1);
    expect(frame.x + frame.width).toBeLessThan(393);
    expect(frame.y + frame.height).toBeLessThan(852);
    // Desktop / viewport-meta pages report scale 1: box unchanged.
    expect(toFrameBox({ x: 10, y: 20, width: 30, height: 40 }, 1)).toEqual({ x: 10, y: 20, width: 30, height: 40 });
    // A missing/garbage scale must not corrupt the box.
    expect(toFrameBox({ x: 10, y: 20, width: 30, height: 40 }, Number.NaN)).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
    });
  });
});
