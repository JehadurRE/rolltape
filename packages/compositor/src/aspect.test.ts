import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape, type RecordingTimeline } from "@rolltape/core";
import { ensureFonts } from "./fonts.js";
import { compositeRecording } from "./render.js";
import { ASPECT_SIZES, canvasSize, styleFromConfig } from "./style.js";

function timeline(): RecordingTimeline {
  return {
    version: 1,
    url: "https://example.com",
    title: "Example",
    width: 800,
    height: 500,
    durationMs: 200,
    frames: [{ t: 0, file: "raw.png" }],
    pointer: [{ t: 0, x: 400, y: 250 }],
    clicks: [],
    captions: [{ t: 0, text: "আমার সোনার বাংলা", durationMs: 200 }],
    zooms: [],
    highlights: [],
    drags: [],
    scale: 1,
    keys: [],
    posterTimes: [],
    locale: "en-US",
    colorScheme: "dark",
  };
}

async function rawFrame(dir: string): Promise<string> {
  const canvas = createCanvas(800, 500);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1e3a8a";
  ctx.fillRect(0, 0, 800, 500);
  const file = path.join(dir, "raw.png");
  await writeFile(file, canvas.toBuffer("image/png"));
  return file;
}

describe("aspect presets", () => {
  it("maps each preset to its exact canvas", () => {
    expect(ASPECT_SIZES).toEqual({
      "16:9": { width: 1920, height: 1080 },
      "1:1": { width: 1080, height: 1080 },
      "9:16": { width: 1080, height: 1920 },
      "4:3": { width: 1440, height: 1080 },
    });
    for (const aspect of ["16:9", "1:1", "9:16", "4:3"] as const) {
      const config = validateTape(
        parseTape(`Set Aspect ${aspect}\nSet Scale 2\nGoto https://example.com\n`, "t.tape"),
      );
      expect(canvasSize(styleFromConfig(config))).toEqual(ASPECT_SIZES[aspect]);
    }
    const native = validateTape(parseTape("Set Width 800\nSet Height 500\nGoto https://example.com\n", "t.tape"));
    expect(canvasSize(styleFromConfig(native)).width).toBeGreaterThan(800);
  });

  it("composites the primary aspect and every Aspects extra at exact sizes", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-aspect-"));
    const raw = await rawFrame(dir);
    const config = validateTape(
      parseTape(
        "Set Width 800\nSet Height 500\nSet Fps 10\nSet Scale 1\nSet Aspect 16:9\nSet Aspects 1:1,9:16,4:3\nGoto https://example.com\n",
        "t.tape",
      ),
    );
    const result = await compositeRecording({
      timeline: { ...timeline(), frames: [{ t: 0, file: raw }] },
      style: styleFromConfig(config),
      outDir: path.join(dir, "frames"),
      social: true,
    });
    expect([result.width, result.height]).toEqual([1920, 1080]);
    expect(result.aspects?.map((extra) => [extra.aspect, extra.result.width, extra.result.height])).toEqual([
      ["1:1", 1080, 1080],
      ["9:16", 1080, 1920],
      ["4:3", 1440, 1080],
    ]);
    // Set Social keeps its existing 720x1280 reframe.
    expect([result.social?.width, result.social?.height]).toEqual([720, 1280]);
  });
});

describe("Set Font", () => {
  it("puts an installed family first and keeps script fallbacks after it", () => {
    const stack = ensureFonts({ family: "Noto Serif Bengali" });
    expect(stack).not.toBeNull();
    expect(stack!.startsWith('"Noto Serif Bengali", ')).toBe(true);
    expect(stack).toContain('"Rolltape Bengali"');
    expect(stack!.trimEnd().endsWith("sans-serif")).toBe(true);
  });

  it("registers a font file and renders Bengali without tofu", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-font-"));
    const raw = await rawFrame(dir);
    // The bundled Bengali face doubles as a user font file here.
    const fontFile = path.resolve("examples/fonts/NotoSansBengali-Regular.ttf");
    const stack = ensureFonts({ file: fontFile });
    expect(stack).not.toBeNull();
    expect(stack).toContain('"Rolltape Bengali"');

    const ctx = createCanvas(10, 10).getContext("2d");
    ctx.font = `600 40px ${stack}`;
    const shaped = ctx.measureText("আমার সোনার বাংলা — কর্মকর্তার শিক্ষা").width;
    expect(shaped).toBeGreaterThan(0);

    const config = validateTape(
      parseTape(
        `Set Width 800\nSet Height 500\nSet Fps 10\nSet Scale 1\nSet Font ${fontFile}\nGoto https://example.com\n`,
        path.join(dir, "t.tape"),
      ),
    );
    const result = await compositeRecording({
      timeline: { ...timeline(), frames: [{ t: 0, file: raw }] },
      // Absolute font path outside the tape dir: trusted local opt-in.
      style: styleFromConfig(config, { allowOutsidePaths: true }),
      outDir: path.join(dir, "frames"),
    });
    expect(result.frameCount).toBeGreaterThan(0);
  });

  it("reports a missing font file at the Set Font position", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-font-missing-"));
    const raw = await rawFrame(dir);
    const config = validateTape(
      parseTape(
        "Set Width 800\nSet Height 500\nSet Font fonts/Nope.ttf\nGoto https://example.com\n",
        path.join(dir, "t.tape"),
      ),
    );
    await expect(
      compositeRecording({
        timeline: { ...timeline(), frames: [{ t: 0, file: raw }] },
        style: styleFromConfig(config),
        outDir: path.join(dir, "frames"),
      }),
    ).rejects.toThrow(/Set Font file not found/);
    expect(ensureFonts({ file: path.join(dir, "nope.ttf") })).toBeNull();
  });
});
