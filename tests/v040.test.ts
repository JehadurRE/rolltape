import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { encodeOutputs, resolveFfmpeg } from "@rolltape/encoder";
import { renderTape } from "../packages/cli/src/render.ts";

const exec = promisify(execFile);

async function probe(file: string): Promise<string> {
  try {
    const { stderr } = await exec(resolveFfmpeg(), ["-hide_banner", "-i", file]);
    return stderr;
  } catch (error) {
    return String((error as { stderr?: string }).stderr ?? "");
  }
}

function serve(root: string): Promise<{ url: string; close: () => Promise<void> }> {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const relative = url.pathname === "/" ? "/index.html" : url.pathname;
    try {
      const body = await readFile(path.join(root, relative));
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

describe("v0.4.0 end to end", () => {
  it("uploads into a hidden file input and writes a caption sidecar", async () => {
    const server = await serve(path.resolve("examples/upload"));
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v040-upload-"));
    try {
      await writeFile(path.join(dir, "sample.txt"), "আমার সোনার বাংলা\n");
      const tape = path.join(dir, "upload.tape");
      await writeFile(
        tape,
        `Output ${path.join(dir, "out.gif")} ${path.join(dir, "out.png")} ${path.join(dir, "out.srt")}
Set Viewport 800x500
Set Fps 8
Set Padding 24
Set Scale 1
Set Watermark false
Goto ${server.url}
Wait "DocConvert"
Caption "Pick a document" 600ms
Upload "#file-input" sample.txt
Wait "Ready to convert"
Caption "The hidden input has the file" 600ms
`,
      );
      const summary = await renderTape({ file: tape, cacheDir: path.join(dir, "cache") });
      expect(summary.outputs.map((output) => output.format).sort()).toEqual(["gif", "png", "srt"]);
      const srt = await readFile(path.join(dir, "out.srt"), "utf8");
      expect(srt).toContain("Pick a document");
      expect(srt).toContain("The hidden input has the file");
      expect(srt).toMatch(/00:00:\d\d,\d{3} --> 00:00:\d\d,\d{3}/);
      const gif = summary.outputs.find((output) => output.format === "gif")!;
      expect(gif.bytes).toBeGreaterThan(100);
    } finally {
      await server.close();
    }
  });

  it("serves a Mock fixture while the real API host does not exist", async () => {
    const server = await serve(path.resolve("examples/mock"));
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v040-mock-"));
    try {
      await mkdir(path.join(dir, "fixtures"), { recursive: true });
      await writeFile(
        path.join(dir, "fixtures", "convert.json"),
        JSON.stringify({ converted: "converted by the fixture" }),
      );
      const tape = path.join(dir, "mock.tape");
      await writeFile(
        tape,
        `Output ${path.join(dir, "out.png")} ${path.join(dir, "out.vtt")}
Set Viewport 800x500
Set Fps 8
Set Padding 24
Set Scale 1
Set Watermark false
Mock POST "**/api/convert/**" 200 fixtures/convert.json delay=100ms
Mock * "**/analytics/**" 204
Goto ${server.url}
Wait "Convert API demo"
Click "#convert"
Wait "converted by the fixture"
Caption "Deterministic and offline" 600ms
`,
      );
      const summary = await renderTape({ file: tape, cacheDir: path.join(dir, "cache") });
      expect(summary.fromCache).toEqual([false]);
      const vtt = await readFile(path.join(dir, "out.vtt"), "utf8");
      expect(vtt.startsWith("WEBVTT\n")).toBe(true);
      expect(vtt).toContain("Deterministic and offline");

      // Changing the fixture busts the capture cache.
      await writeFile(
        path.join(dir, "fixtures", "convert.json"),
        JSON.stringify({ converted: "converted by the fixture, again" }),
      );
      const again = await renderTape({ file: tape, cacheDir: path.join(dir, "cache") });
      expect(again.fromCache).toEqual([false]);
      const third = await renderTape({ file: tape, cacheDir: path.join(dir, "cache") });
      expect(third.fromCache).toEqual([true]);
    } finally {
      await server.close();
    }
  });

  it("renders aspect extras, social, APNG, and variant-suffixed sidecars in one run", async () => {
    const server = await serve(path.resolve("examples/formats"));
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v040-aspect-"));
    try {
      const tape = path.join(dir, "formats.tape");
      await writeFile(
        tape,
        `Output ${path.join(dir, "out.mp4")} ${path.join(dir, "out.apng")} ${path.join(dir, "out.srt")}
Set Viewport 800x500
Set Fps 8
Set Padding 24
Set Scale 1
Set Watermark false
Set Quality draft
Set Aspect 16:9
Set Aspects 1:1,9:16
Set Social true
Goto ${server.url}
Wait "One tape, every format"
Caption "Every format" 500ms
`,
      );
      const summary = await renderTape({ file: tape, cacheDir: path.join(dir, "cache") });
      const byName = new Map(summary.outputs.map((output) => [path.basename(output.file), output]));
      expect(byName.get("out.mp4")).toMatchObject({ width: 1920, height: 1080 });
      expect(byName.get("out-1x1.mp4")).toMatchObject({ width: 1080, height: 1080 });
      expect(byName.get("out-9x16-1080x1920.mp4")).toMatchObject({ width: 1080, height: 1920 });
      // Set Social keeps its own 720x1280 file and name.
      expect(byName.get("out-9x16.mp4")).toMatchObject({ width: 720, height: 1280 });
      expect(byName.get("out-1x1.apng")).toBeTruthy();
      // Sidecars are written once, not per aspect.
      expect([...byName.keys()].filter((name) => name.endsWith(".srt"))).toEqual(["out.srt"]);

      const apng = await readFile(path.join(dir, "out.apng"));
      expect(apng.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(apng.includes(Buffer.from("acTL"))).toBe(true);

      const mp4 = await readFile(path.join(dir, "out.mp4"));
      const moov = mp4.indexOf(Buffer.from("moov"));
      const mdat = mp4.indexOf(Buffer.from("mdat"));
      expect(moov).toBeGreaterThan(-1);
      expect(moov).toBeLessThan(mdat);
      expect(await probe(path.join(dir, "out.mp4"))).toMatch(/Video: h264.*yuv420p/);
    } finally {
      await server.close();
    }
  });

  it("encodes VP9 and AV1 WebM, quality WebP, and a budgeted GIF from raw frames", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v040-encode-"));
    const framesDir = path.join(dir, "frames");
    await mkdir(framesDir, { recursive: true });
    for (let index = 1; index <= 6; index++) {
      const frame = createCanvas(320, 180);
      const ctx = frame.getContext("2d");
      ctx.fillStyle = index % 2 === 0 ? "#111827" : "#7c3aed";
      ctx.fillRect(0, 0, 320, 180);
      ctx.fillStyle = "#ffffff";
      ctx.font = "28px sans-serif";
      ctx.fillText(`frame ${index}`, 24, 96);
      await writeFile(
        path.join(framesDir, `frame_${String(index).padStart(5, "0")}.png`),
        frame.toBuffer("image/png"),
      );
    }
    const base = {
      framesDir,
      frameCount: 6,
      fps: 8,
      width: 320,
      height: 180,
      maxGifSize: 200_000,
      posterIndex: 0,
    };
    const vp9 = await encodeOutputs({
      ...base,
      outputs: [{ file: path.join(dir, "vp9.webm"), format: "webm" }],
      webmCodec: "vp9",
      quality: "standard",
    });
    expect(vp9[0]!.bytes).toBeGreaterThan(100);
    expect(await probe(path.join(dir, "vp9.webm"))).toMatch(/Video: vp9/);

    const av1 = await encodeOutputs({
      ...base,
      outputs: [{ file: path.join(dir, "av1.webm"), format: "webm" }],
      webmCodec: "av1",
      quality: "draft",
    });
    expect(av1[0]!.bytes).toBeGreaterThan(100);
    expect(await probe(path.join(dir, "av1.webm"))).toMatch(/Video: av1/);

    const rest = await encodeOutputs({
      ...base,
      outputs: [
        { file: path.join(dir, "out.webp"), format: "webp" },
        { file: path.join(dir, "out.gif"), format: "gif" },
        { file: path.join(dir, "out.apng"), format: "apng" },
      ],
      webpQuality: 40,
    });
    const gif = rest.find((output) => output.format === "gif")!;
    expect(gif.withinBudget).toBe(true);
    expect(gif.bytes).toBeLessThanOrEqual(200_000);
    expect((await stat(path.join(dir, "out.webp"))).size).toBeGreaterThan(100);
    const apng = await readFile(path.join(dir, "out.apng"));
    expect(apng.includes(Buffer.from("acTL"))).toBe(true);
  });
});
