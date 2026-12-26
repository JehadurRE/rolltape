import { createServer } from "node:http";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { compositeRecording, outputSize, styleFromConfig } from "@rolltape/compositor";
import { encodeOutputs } from "@rolltape/encoder";
import { applyMasks, launchBrowser, recordToTape } from "@rolltape/recorder";
import { renderTape } from "../packages/cli/src/render.ts";

const fixtureRoot = path.resolve("examples/fixture");

describe("end to end", () => {
  it("masks secrets, reuses the capture cache, and renders every format", async () => {
    const server = await serve(fixtureRoot);
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-e2e-"));
    try {
      await expectMasked(server.url);
      const tape = path.join(dir, "demo.tape");
      const source = `Output ${path.join(dir, "out.gif")} ${path.join(dir, "out.png")} ${path.join(dir, "out.mp4")} ${path.join(dir, "out.webm")} ${path.join(dir, "out.webp")}
Set Width 800
Set Height 500
Set Fps 8
Set Padding 24
Set Watermark false
Set MaxGifSize 2MB
Mask "[data-private]"
Goto ${server.url}
Click "New project"
Type "#project-name" "Hi" 10ms
Caption "Hello" 400ms
`;
      const { writeFile } = await import("node:fs/promises");
      await writeFile(tape, source);
      const cacheDir = path.join(dir, "cache");
      const summary = await renderTape({ file: tape, cacheDir, verbose: false });
      expect(summary.fromCache).toEqual([false]);
      for (const output of summary.outputs) {
        const info = await stat(output.file);
        expect(info.size).toBeGreaterThan(32);
      }
      const gif = summary.outputs.find((output) => output.format === "gif");
      const png = summary.outputs.find((output) => output.format === "png");
      const mp4 = summary.outputs.find((output) => output.format === "mp4");
      expect(gif?.bytes).toBeLessThanOrEqual(2 * 1024 * 1024);
      expect(gif?.withinBudget).toBe(true);
      const pngBytes = await readFile(png!.file);
      expect(pngBytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      const mp4Bytes = await readFile(mp4!.file);
      expect(mp4Bytes.subarray(4, 8).toString()).toBe("ftyp");
      const webp = await readFile(summary.outputs.find((output) => output.format === "webp")!.file);
      expect(webp.subarray(0, 4).toString()).toBe("RIFF");
      const webm = await readFile(summary.outputs.find((output) => output.format === "webm")!.file);
      expect(webm.subarray(0, 4).toString("hex")).toBe("1a45dfa3");

      const again = await renderTape({ file: tape, cacheDir });
      expect(again.fromCache).toEqual([true]);

      const styled = source.replace('Set Padding 24', 'Set Padding 48\nSet Background #111827\nSet Cursor smooth');
      await writeFile(tape, styled);
      const restyled = await renderTape({ file: tape, cacheDir });
      expect(restyled.fromCache).toEqual([true]);

      const recorded = await recordToTape({
        url: server.url,
        output: path.join(dir, "recorded.tape"),
        headless: true,
        width: 800,
        height: 500,
        script: async (page) => {
          await page.getByText("New project", { exact: true }).click();
          await page.locator("#project-name").pressSequentially("Acme");
          await page.keyboard.press("Enter");
        },
      });
      expect(recorded).toContain('Click "New project"');
      expect(recorded).toContain("Acme");
      expect(recorded).toContain("Key Enter");
    } finally {
      await server.close();
    }
  });

  it("renders retina Scale, Highlight, and Drag, with the GIF inside budget", async () => {
    const server = await serve(fixtureRoot);
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v030-"));
    try {
      const { writeFile } = await import("node:fs/promises");
      const tape = path.join(dir, "drag.tape");
      await writeFile(
        tape,
        `Output ${path.join(dir, "drag.gif")} ${path.join(dir, "drag.png")}
Set Width 800
Set Height 900
Set Fps 8
Set Padding 24
Set Scale 2
Set Watermark false
Set MaxGifSize 1MB
Goto ${server.url}
Highlight "#chart" 600ms
Drag "#drag-card" "#drop-zone" 700ms
Screenshot
Caption "Dropped" 500ms
`,
      );
      const summary = await renderTape({ file: tape, cacheDir: path.join(dir, "cache") });
      const png = summary.outputs.find((output) => output.format === "png")!;
      const gif = summary.outputs.find((output) => output.format === "gif")!;
      // (800 + 48) x (900 + 48 + 42 chrome), doubled by Scale 2.
      expect(png.width).toBe(1696);
      expect(png.height).toBe(1980);
      const image = await loadImage(png.file);
      expect(image.width).toBe(1696);
      expect(image.height).toBe(1980);
      expect(gif.withinBudget).toBe(true);
      expect(gif.bytes).toBeLessThanOrEqual(1024 * 1024);

      // The drag really dropped the card: the status bar turned green in
      // the captured state. Measure its box on a same-size page, then
      // sample the poster (Screenshot after the drop, before the caption
      // covers the bottom of the window).
      const browser = await launchBrowser(true);
      try {
        const page = await browser.newPage({ viewport: { width: 800, height: 900 } });
        await page.goto(server.url, { waitUntil: "load" });
        const status = await page.locator("#drag-status").boundingBox();
        expect(status).toBeTruthy();
        const canvas = createCanvas(image.width, image.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        // Page CSS px -> composite px: +padding, +chrome, x Scale.
        const x = Math.floor((24 + status!.x + status!.width / 2) * 2);
        const y = Math.floor((24 + 42 + status!.y + status!.height / 2) * 2);
        const pixel = ctx.getImageData(x, y, 1, 1).data;
        expect(pixel[1]!).toBeGreaterThan(pixel[0]! + 40);
        expect(pixel[1]!).toBeGreaterThan(pixel[2]! + 40);
      } finally {
        await browser.close();
      }
    } finally {
      await server.close();
    }
  });

  it("composites a window frame around a raw frame", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-frame-"));
    const raw = path.join(dir, "raw.png");
    const canvas = createCanvas(320, 200);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = "#ffffff";
    ctx.font = "24px sans-serif";
    ctx.fillText("Northstar", 24, 48);
    const { writeFile } = await import("node:fs/promises");
    await writeFile(raw, canvas.toBuffer("image/png"));
    const config = validateTape(
      parseTape("Output out.png\nSet Width 320\nSet Height 200\nSet Padding 20\nSet Fps 10\nSet Scale 1\nGoto https://example.com\n", "t.tape"),
    );
    const style = styleFromConfig(config);
    const size = outputSize(style);
    const result = await compositeRecording({
      timeline: {
        version: 1,
        url: "https://example.com",
        title: "Northstar",
        width: 320,
        height: 200,
        durationMs: 200,
        frames: [{ t: 0, file: raw }],
        pointer: [
          { t: 0, x: 20, y: 20 },
          { t: 200, x: 180, y: 100 },
        ],
        clicks: [{ t: 200, x: 180, y: 100 }],
        captions: [{ t: 0, text: "Hello", durationMs: 200 }],
        zooms: [],
        highlights: [],
        drags: [],
        scale: 2,
        keys: [{ t: 0, combo: "Meta+K" }],
        posterTimes: [],
        locale: "en-US",
        colorScheme: "dark",
      },
      style,
      outDir: path.join(dir, "frames"),
    });
    expect(result.width).toBe(size.width);
    expect(result.height).toBe(size.height);
    expect(result.frameCount).toBeGreaterThan(0);
    const social = await compositeRecording({
      timeline: {
        version: 1,
        url: "https://example.com",
        title: "Northstar",
        width: 320,
        height: 200,
        durationMs: 200,
        frames: [{ t: 0, file: raw }],
        pointer: [
          { t: 0, x: 20, y: 20 },
          { t: 200, x: 180, y: 100 },
        ],
        clicks: [],
        captions: [],
        zooms: [],
        highlights: [],
        drags: [],
        scale: 2,
        keys: [],
        posterTimes: [],
        locale: "en-US",
        colorScheme: "dark",
      },
      style,
      outDir: path.join(dir, "social-native"),
      social: true,
    });
    expect(social.social?.width).toBe(720);
    expect(social.social?.height).toBe(1280);
    const image = await loadImage(path.join(result.framesDir, "frame_00001.png"));
    expect(image.width).toBe(size.width);
    expect(image.height).toBe(size.height);

    const framesDir = path.join(dir, "solid");
    await writeFile(path.join(dir, "keep"), "");
    const { mkdir } = await import("node:fs/promises");
    await mkdir(framesDir, { recursive: true });
    for (let index = 1; index <= 4; index++) {
      const frame = createCanvas(640, 360);
      const context = frame.getContext("2d");
      context.fillStyle = index % 2 === 0 ? "#111827" : "#f97316";
      context.fillRect(0, 0, 640, 360);
      await writeFile(path.join(framesDir, `frame_${String(index).padStart(5, "0")}.png`), frame.toBuffer("image/png"));
    }
    const encoded = await encodeOutputs({
      framesDir,
      frameCount: 4,
      fps: 8,
      width: 640,
      height: 360,
      outputs: [{ file: path.join(dir, "tiny.gif"), format: "gif" }],
      maxGifSize: 80_000,
      posterIndex: 0,
    });
    expect(encoded[0]?.bytes).toBeLessThanOrEqual(80_000);
    expect(encoded[0]?.withinBudget).toBe(true);
  });
});

async function expectMasked(url: string): Promise<void> {
  const browser = await launchBrowser(true);
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: "load" });
    await applyMasks(page, ["[data-private]"]);
    const regions = await page.locator("[data-rolltape-masked]").evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, text: element.textContent ?? "" };
      }),
    );
    expect(regions.length).toBeGreaterThanOrEqual(4);
    const shot = await page.screenshot({ type: "png" });
    const image = await loadImage(shot);
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, 0);
    for (const region of regions) {
      if (region.width < 8 || region.height < 8) continue;
      const sample = ctx.getImageData(
        Math.floor(region.x + region.width / 2),
        Math.floor(region.y + region.height / 2),
        2,
        2,
      ).data;
      const red = sample[0] ?? 0;
      const green = sample[1] ?? 0;
      const blue = sample[2] ?? 0;
      expect(Math.abs(red - 107)).toBeLessThan(48);
      expect(Math.abs(green - 114)).toBeLessThan(48);
      expect(Math.abs(blue - 128)).toBeLessThan(48);
    }
    const heading = await page.locator("h1").boundingBox();
    expect(heading).toBeTruthy();
    const headingData = ctx.getImageData(heading!.x + 4, heading!.y + 8, 80, 18).data;
    expect(channelVariance(headingData, 0)).toBeGreaterThan(200);
  } finally {
    await browser.close();
  }
}

function channelVariance(data: Uint8ClampedArray, channel: number): number {
  const samples = data.length / 4;
  let sum = 0;
  for (let index = channel; index < data.length; index += 4) sum += data[index] ?? 0;
  const mean = sum / samples;
  let variance = 0;
  for (let index = channel; index < data.length; index += 4) {
    const delta = (data[index] ?? 0) - mean;
    variance += delta * delta;
  }
  return variance / samples;
}

function serve(root: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const relative = url.pathname === "/" ? "/index.html" : url.pathname;
    const file = path.join(root, relative);
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end("missing");
    }
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}
