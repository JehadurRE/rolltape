import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape, type RecordingTimeline } from "@rolltape/core";
import { dragPressed } from "./cursor.js";
import { drawFrame, highlightAlpha } from "./render.js";
import { outputSize, styleFromConfig } from "./style.js";

function timeline(): RecordingTimeline {
  return {
    version: 1,
    url: "https://example.com",
    title: "Example",
    width: 400,
    height: 300,
    durationMs: 2000,
    frames: [{ t: 0, file: "raw.png" }],
    pointer: [{ t: 0, x: 200, y: 150 }],
    clicks: [],
    captions: [],
    zooms: [],
    highlights: [{ t: 500, durationMs: 1000, box: { x: 150, y: 100, width: 100, height: 60 } }],
    drags: [{ t: 0, durationMs: 900, from: { x: 50, y: 50 }, to: { x: 300, y: 50 } }],
    scale: 2,
    keys: [],
    posterTimes: [],
    locale: "en-US",
    colorScheme: "dark",
  };
}

describe("highlight and scale compositing", () => {
  it("fades the highlight in and out", () => {
    const mark = timeline().highlights[0]!;
    expect(highlightAlpha(400, mark)).toBe(0);
    expect(highlightAlpha(500, mark)).toBe(0);
    expect(highlightAlpha(1000, mark)).toBe(1);
    expect(highlightAlpha(1500, mark)).toBe(0);
    expect(highlightAlpha(1600, mark)).toBe(0);
  });

  it("multiplies the output size by Scale", () => {
    const config = validateTape(
      parseTape("Set Width 400\nSet Height 300\nSet Padding 20\nSet Scale 2\nGoto https://example.com\n", "t.tape"),
    );
    const style = styleFromConfig(config);
    expect(style.scale).toBe(2);
    expect(outputSize(style)).toEqual({ width: 880, height: 764 });
    expect(outputSize({ ...style, scale: 1 })).toEqual({ width: 440, height: 382 });
    expect(outputSize({ ...style, scale: 3 })).toEqual({ width: 1320, height: 1146 });
  });

  it("dims outside the highlight and keeps the target lit, at retina density", () => {
    const config = validateTape(
      parseTape(
        "Set Width 400\nSet Height 300\nSet Padding 20\nSet Scale 2\nSet Cursor none\nSet Watermark false\nGoto https://example.com\n",
        "t.tape",
      ),
    );
    const style = styleFromConfig(config);
    const size = outputSize(style);
    // Raw capture at deviceScaleFactor 2: 800x600 solid white.
    const raw = createCanvas(800, 600);
    const rawCtx = raw.getContext("2d");
    rawCtx.fillStyle = "#ffffff";
    rawCtx.fillRect(0, 0, 800, 600);

    const canvas = createCanvas(size.width, size.height);
    const ctx = canvas.getContext("2d");
    drawFrame(ctx, { style, timeline: timeline(), image: raw as never, t: 1000, social: false, spans: [] });

    const sample = (cssX: number, cssY: number) => {
      const data = ctx.getImageData(cssX * 2, cssY * 2, 1, 1).data;
      return [data[0]!, data[1]!, data[2]!];
    };
    // Content starts at padding 20, chrome 42 -> (20, 62) CSS px.
    // Inside the highlight box (150..250, 100..160 page px): still white.
    const inside = sample(20 + 200, 62 + 130);
    expect(inside[0]).toBeGreaterThan(240);
    // Far corner of the page: dimmed by the spotlight.
    const outside = sample(20 + 20, 62 + 20);
    expect(outside[0]).toBeLessThan(200);
    // On the ring (8px pad around the box): amber, red channel dominant.
    const ring = sample(20 + 150 - 8, 62 + 130);
    expect(ring[0]).toBeGreaterThan(ring[2]! + 40);
  });

  it("reports the pointer as pressed during a drag", () => {
    const drags = timeline().drags;
    expect(dragPressed(drags, -1)).toBe(false);
    expect(dragPressed(drags, 450)).toBe(true);
    expect(dragPressed(drags, 901)).toBe(false);
  });
});
