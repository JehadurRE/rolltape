import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape, type RecordingTimeline } from "@rolltape/core";
import { buildZoomSpans, cameraAt, springStep } from "./camera.js";
import { activeCard, compareFraction, compositeRecording } from "./render.js";
import { chromeHeight, frameInsets, outputSize, styleFromConfig } from "./style.js";

function timeline(overrides: Partial<RecordingTimeline> = {}): RecordingTimeline {
  return {
    version: 1,
    url: "https://example.com",
    title: "Example",
    width: 393,
    height: 852,
    durationMs: 4000,
    frames: [{ t: 0, file: "raw.png" }],
    pointer: [{ t: 0, x: 196, y: 426 }],
    clicks: [],
    captions: [],
    zooms: [],
    highlights: [],
    drags: [],
    scale: 1,
    keys: [],
    posterTimes: [],
    locale: "en-US",
    colorScheme: "dark",
    ...overrides,
  };
}

async function solidPng(dir: string, name: string, w: number, h: number, color: string): Promise<string> {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const file = path.join(dir, name);
  await writeFile(file, canvas.toBuffer("image/png"));
  return file;
}

describe("device frame layout", () => {
  it("bezels wrap the screen; window chrome is unchanged", () => {
    expect(chromeHeight("macos")).toBe(42);
    expect(chromeHeight("browser")).toBe(58);
    expect(chromeHeight("none")).toBe(0);
    expect(frameInsets("iphone")).toEqual({ top: 12, right: 12, bottom: 12, left: 12 });
    expect(frameInsets("tablet")).toEqual({ top: 20, right: 20, bottom: 20, left: 20 });
    const config = validateTape(parseTape("Set Device iphone-15\nSet Scale 1\nGoto https://example.com\n", "t.tape"));
    // 393 + 2*48 padding + 2*12 bezel; 852 + 96 + 24.
    expect(outputSize(styleFromConfig(config))).toEqual({ width: 514, height: 972 });
    const mac = validateTape(
      parseTape("Set Width 800\nSet Height 500\nSet Padding 24\nSet Scale 1\nGoto https://example.com\n", "t.tape"),
    );
    expect(outputSize(styleFromConfig(mac))).toEqual({ width: 848, height: 590 });
  });

  it("composites an iPhone frame with a dark bezel and dynamic island", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-device-"));
    const raw = await solidPng(dir, "raw.png", 393, 852, "#2563eb");
    const config = validateTape(
      parseTape("Set Device iphone-15\nSet Scale 1\nSet Fps 10\nSet Watermark false\nGoto https://example.com\n", "t.tape"),
    );
    const result = await compositeRecording({
      timeline: { ...timeline({ durationMs: 200 }), frames: [{ t: 0, file: raw }] },
      style: styleFromConfig(config),
      outDir: path.join(dir, "frames"),
    });
    const image = await loadImage(path.join(result.framesDir, "frame_00001.png"));
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    // Bezel at padding 48 + 6 in; screen centre is the page blue;
    // dynamic island (screen top centre) is black.
    expect(pixel(54, 486)).toEqual([11, 11, 14]);
    expect(pixel(257, 486)).toEqual([37, 99, 235]);
    expect(pixel(257, 48 + 12 + 23)).toEqual([0, 0, 0]);
  });
});

describe("title/outro cards", () => {
  it("activeCard covers prepend/append windows only", () => {
    const tl = timeline({
      titleCard: { title: "Hi", durationMs: 2000 },
      outroCard: { title: "Bye", durationMs: 1000 },
      durationMs: 5000,
    });
    expect(activeCard(tl, 0)?.kind).toBe("title");
    expect(activeCard(tl, 1999)?.kind).toBe("title");
    expect(activeCard(tl, 2000)).toBeNull();
    expect(activeCard(tl, 4500)?.kind).toBe("outro");
  });

  it("composites a Bangla title card frame with real glyphs", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-card-"));
    const raw = await solidPng(dir, "raw.png", 800, 500, "#111827");
    const config = validateTape(
      parseTape(
        'Set Width 800\nSet Height 500\nSet Scale 1\nSet Fps 10\nSet Watermark false\nTitleCard "আমার সোনার বাংলা" "Launch day" 1s\nGoto https://example.com\n',
        "t.tape",
      ),
    );
    const result = await compositeRecording({
      timeline: {
        ...timeline({ width: 800, height: 500, durationMs: 1200 }),
        frames: [{ t: 1000, file: raw }],
        titleCard: { title: "আমার সোনার বাংলা", subtitle: "Launch day", durationMs: 1000 },
      },
      style: styleFromConfig(config),
      outDir: path.join(dir, "frames"),
    });
    // Frame at t=500ms is mid-card: bright title pixels near the centre.
    const image = await loadImage(path.join(result.framesDir, "frame_00006.png"));
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const data = ctx.getImageData(0, 0, image.width, image.height).data;
    let bright = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > 220 && data[i + 1]! > 220 && data[i + 2]! > 220) bright += 1;
    }
    expect(bright).toBeGreaterThan(500);
  });
});

describe("spring camera", () => {
  it("springStep is critically damped: no overshoot, settles", () => {
    let state = { value: 0, velocity: 0 };
    let max = 0;
    for (let i = 0; i < 200; i++) {
      state = springStep(state, 100, 0.01);
      max = Math.max(max, state.value);
    }
    expect(max).toBeLessThanOrEqual(100);
    expect(state.value).toBeGreaterThan(99.9);
  });

  it("spring camera zooms in and returns to rest; smooth is unchanged by default", () => {
    const tl = timeline({
      width: 800,
      height: 500,
      durationMs: 4000,
      clicks: [{ t: 1000, x: 200, y: 150 }],
    });
    const spans = buildZoomSpans(tl, true, 1.5);
    const viewport = { width: 800, height: 500 };
    const springMid = cameraAt(spans, 1500, viewport, { motion: "spring" });
    expect(springMid.scale).toBeGreaterThan(1.3);
    const springEnd = cameraAt(spans, 3900, viewport, { motion: "spring" });
    expect(springEnd.scale).toBeCloseTo(1, 1);
    // Deterministic in any sampling order.
    const again = cameraAt(spans, 1500, viewport, { motion: "spring" });
    expect(again).toEqual(springMid);
    // Default (smooth) hold phase is exactly the span.
    expect(cameraAt(spans, 1500, viewport).scale).toBe(1.5);
  });

  it("FollowCursor keeps the zoomed camera on the pointer", () => {
    const tl = timeline({
      width: 800,
      height: 500,
      durationMs: 4000,
      zooms: [{ t: 500, durationMs: 2000, scale: 2, x: 400, y: 250 }],
      pointer: [
        { t: 0, x: 400, y: 250 },
        { t: 1500, x: 600, y: 250 },
        { t: 2500, x: 600, y: 250 },
      ],
    });
    const spans = buildZoomSpans(tl, false, 1.5);
    const viewport = { width: 800, height: 500 };
    const followed = cameraAt(spans, 2000, viewport, { followCursor: true, pointer: tl.pointer });
    expect(followed.cx).toBeGreaterThan(550);
    const fixed = cameraAt(spans, 2000, viewport, { pointer: tl.pointer });
    expect(fixed.cx).toBe(400);
  });
});

describe("compare", () => {
  it("split is fixed, slider sweeps", () => {
    const tl = timeline({ durationMs: 4000 });
    expect(compareFraction("split", tl, 1000)).toBe(0.5);
    const fractions = [0, 1000, 2000, 3000].map((t) => compareFraction("slider", tl, t));
    expect(Math.min(...fractions)).toBeLessThan(0.3);
    expect(Math.max(...fractions)).toBeGreaterThan(0.7);
  });

  it("composites before on the left and after on the right", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-compare-"));
    const after = await solidPng(dir, "after.png", 800, 500, "#16a34a");
    const before = await solidPng(dir, "before.png", 800, 500, "#dc2626");
    const config = validateTape(
      parseTape(
        "Set Width 800\nSet Height 500\nSet Scale 1\nSet Fps 10\nSet Padding 24\nSet WindowFrame none\nSet Cursor none\nSet Watermark false\nCompare before.png\nGoto https://example.com\n",
        path.join(dir, "t.tape"),
      ),
    );
    const style = styleFromConfig(config);
    style.compareImage = before;
    const result = await compositeRecording({
      timeline: { ...timeline({ width: 800, height: 500, durationMs: 200 }), frames: [{ t: 0, file: after }] },
      style,
      outDir: path.join(dir, "frames"),
    });
    const image = await loadImage(path.join(result.framesDir, "frame_00001.png"));
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
    expect(pixel(100, 274)).toEqual([220, 38, 38]);
    expect(pixel(748, 274)).toEqual([22, 163, 74]);
  });
});
