import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { resolveFfmpeg } from "@rolltape/encoder";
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

describe("v0.5.0 end to end", () => {
  it("renders device frame, Bangla title card, chapters, sound, compare, spring", async () => {
    const server = await serve(path.resolve("examples/device"));
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v050-"));
    try {
      await copyFile(path.resolve("examples/device/music.wav"), path.join(dir, "music.wav"));
      await copyFile(path.resolve("examples/device/before.png"), path.join(dir, "before.png"));
      const tape = path.join(dir, "device.tape");
      const source = (volume: number) => `Output ${path.join(dir, "out.mp4")} ${path.join(dir, "out.png")} ${path.join(dir, "out.vtt")}
Set Device iphone-15
Set Scale 1
Set Fps 12
Set Motion spring
Set FollowCursor true
Set Sound on
Set Compare slider
TitleCard "আমার সোনার বাংলা" "Mobile first" 1s
Audio music.wav volume=${volume} fade=500ms
Compare before.png
Goto ${server.url}
Chapter "Intro"
Type "#name" "Hi" 20ms
Chapter "Save"
Click "Save"
Caption "Saved" 800ms
OutroCard "Try it" 800ms
`;
      await writeFile(tape, source(0.25));
      const cacheDir = path.join(dir, "cache");
      const summary = await renderTape({ file: tape, cacheDir });
      expect(summary.fromCache).toEqual([false]);
      expect(summary.encodedFromCache).toEqual([false]);
      const mp4 = summary.outputs.find((output) => output.format === "mp4")!;
      // 393 + 96 padding + 24 bezel, 852 + 96 + 24 (Scale 1).
      expect([mp4.width, mp4.height]).toEqual([514, 972]);
      expect(mp4.durationMs).toBeGreaterThan(3000);
      const info = await probe(mp4.file);
      expect(info).toContain("Audio: aac");
      expect(info).toContain("Chapter #0:0");
      expect(info).toContain("Intro");
      expect(info).toContain("Save");
      const vtt = await readFile(path.join(dir, "out.vtt"), "utf8");
      expect(vtt).toContain("chapter-1");
      // Chapter time accounts for the 1s title card.
      expect(vtt).toMatch(/chapter-1\n00:00:01\.\d{3} -->/);

      // Unchanged tape: capture and encoded outputs both reused.
      const again = await renderTape({ file: tape, cacheDir });
      expect(again.fromCache).toEqual([true]);
      expect(again.encodedFromCache).toEqual([true]);

      // Audio edit: re-encodes, but the visual capture is reused.
      await writeFile(tape, source(0.5));
      const remixed = await renderTape({ file: tape, cacheDir });
      expect(remixed.fromCache).toEqual([true]);
      expect(remixed.encodedFromCache).toEqual([false]);
    } finally {
      await server.close();
    }
  });

  it("confines Audio and Compare paths to the tape directory", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v050-confine-"));
    const tape = path.join(dir, "demo.tape");
    await writeFile(
      tape,
      `Output ${path.join(dir, "out.mp4")}\nAudio ../outside.wav\nGoto https://example.com\n`,
    );
    await expect(renderTape({ file: tape, cacheDir: path.join(dir, "cache") })).rejects.toThrow(
      /Audio file path escapes the tape directory/,
    );
    await writeFile(
      tape,
      `Output ${path.join(dir, "out.mp4")}\nCompare ../outside.png\nGoto https://example.com\n`,
    );
    await expect(renderTape({ file: tape, cacheDir: path.join(dir, "cache") })).rejects.toThrow(
      /Compare file path escapes the tape directory/,
    );
  });

  it("device example tape parses and its file references exist", async () => {
    const { access } = await import("node:fs/promises");
    const { parseTape, tapeFileRefs, validateTape } = await import("@rolltape/core");
    const absolute = path.resolve("examples/device/device.tape");
    const config = validateTape(parseTape(await readFile(absolute, "utf8"), absolute));
    expect(config.device).toBe("iphone-15");
    expect(config.titleCard?.title).toContain("বাংলা");
    for (const ref of tapeFileRefs(config)) {
      await expect(access(path.resolve(path.dirname(absolute), ref.file))).resolves.toBeUndefined();
    }
  });
});
