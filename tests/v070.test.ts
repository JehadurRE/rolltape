import { copyFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { buildAudioGraph } from "@rolltape/encoder";
import { isNavigationError, recordTape, withNavigationRetry } from "@rolltape/recorder";
import { renderTape } from "../packages/cli/src/render.ts";

// Issue #18 minimal repro page: scheme probe, delayed Ready, nearby
// buttons, plus a real form that full-page redirects on submit.
const PAGE = `<!doctype html>
<title>Rolltape timing reproduction</title>
<p id="scheme"></p>
<button id="start">Start</button>
<button id="next">Next</button>
<p id="result" hidden>Ready</p>
<form action="/done" method="get"><button id="submit" type="submit">Submit form</button></form>
<script>
  document.querySelector('#scheme').textContent =
    'Browser prefers dark: ' + matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelector('#start').onclick = () => {
    setTimeout(() => { document.querySelector('#result').hidden = false; }, 1200);
  };
</script>`;
const DONE = `<!doctype html><title>Done</title><p>Landed</p><button id="after">After redirect</button>`;

async function serve() {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(request.url?.startsWith("/done") ? DONE : PAGE);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { url: `http://127.0.0.1:${port}/`, close: () => new Promise<void>((r) => server.close(() => r())) };
}

function config(source: string, dir: string) {
  return validateTape(parseTape(source, path.join(dir, "demo.tape")));
}
const HEAD = "Set Viewport 800x500\nSet Scale 1\nSet Fps 5\nSet Padding 24\nSet Watermark false\n";

describe("v0.7.0 issue #18", () => {
  it("default tape sees a neutral browser scheme; explicit dark opts in", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-scheme-"));
    try {
      const neutral = await recordTape({
        config: config(`${HEAD}Goto ${server.url}\nWait text="Browser prefers dark: false" 5s\n`, dir),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      expect(neutral.timeline.colorScheme).toBe("no-preference");
      const dark = await recordTape({
        config: config(
          `${HEAD}Set Theme light\nSet ColorScheme dark\nGoto ${server.url}\nWait text="Browser prefers dark: true" 5s\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache2"),
        noCache: true,
      });
      expect(dark.timeline.colorScheme).toBe("dark");
    } finally {
      await server.close();
    }
  });

  it("continuous capture keeps real wait pacing, intermediate frames, and cues", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-cont-"));
    try {
      const { timeline } = await recordTape({
        config: config(
          `${HEAD}Set Capture continuous\nGoto ${server.url}\nClick "Start"\nWait text="Ready" 5s\nCue "ready"\nClick "Next"\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      const cue = timeline.cues?.find((c) => c.kind === "cue" && c.name === "ready");
      expect(cue).toBeTruthy();
      // The 1.2s browser wait is preserved, not collapsed to a short hold.
      expect(cue!.t).toBeGreaterThan(1100);
      // Intermediate sampled frames exist between goto and the cue.
      const intermediate = timeline.frames.filter((f) => f.file.includes("cont-"));
      expect(intermediate.length).toBeGreaterThanOrEqual(2);
      expect(timeline.cues?.some((c) => c.kind === "action" && c.name.startsWith("wait:"))).toBe(true);
    } finally {
      await server.close();
    }
  });

  it("survives a click-triggered full-page form redirect", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-redirect-"));
    try {
      const { timeline } = await recordTape({
        config: config(
          `${HEAD}Goto ${server.url}\nClick "Submit form"\nWait text="Landed" 5s\nClick "After redirect"\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      expect(timeline.clicks).toHaveLength(2);
      expect(timeline.frames.length).toBeGreaterThanOrEqual(3);
    } finally {
      await server.close();
    }
  });

  it("navigation retry helper only retries navigation errors", async () => {
    expect(isNavigationError(new Error("page.evaluate: Execution context was destroyed, most likely because of a navigation"))).toBe(true);
    expect(isNavigationError(new Error("selector not found"))).toBe(false);
    const page = { waitForLoadState: async () => undefined, waitForTimeout: async () => undefined };
    let calls = 0;
    const value = await withNavigationRetry(page as never, async () => {
      calls += 1;
      if (calls < 3) throw new Error("Execution context was destroyed, most likely because of a navigation");
      return "ok";
    });
    expect(value).toBe("ok");
    await expect(
      withNavigationRetry(page as never, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });

  it("cue-aligned audio delays the track and --cues sidecar exports times", async () => {
    const graph = buildAudioGraph(
      { tracks: [{ file: "voice.wav", volume: 1, fadeMs: 200, kind: "voice", startMs: 2500 }] },
      6000,
    );
    expect(graph!.filter).toContain("adelay=2500|2500");
    expect(graph!.filter).toContain("afade=t=in:st=2.500");

    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-cues-"));
    try {
      await copyFile(path.resolve("packages/encoder/assets/sfx/click.wav"), path.join(dir, "voice.wav"));
      const tape = path.join(dir, "demo.tape");
      await writeFile(
        tape,
        `Output ${path.join(dir, "out.mp4")}\n${HEAD}Audio voice.wav kind=voice at=ready\nGoto ${server.url}\nClick "Start"\nWait text="Ready" 5s\nCue "ready"\nSleep 600ms\n`,
      );
      const cuesFile = path.join(dir, "cues.json");
      const summary = await renderTape({ file: tape, cacheDir: path.join(dir, "cache"), cuesFile });
      expect(summary.cueFiles).toEqual([cuesFile]);
      const manifest = JSON.parse(await readFile(cuesFile, "utf8")) as {
        durationMs: number;
        cues: { name: string; kind: string; startMs: number; endMs: number }[];
      };
      const ready = manifest.cues.find((c) => c.name === "ready");
      expect(ready?.kind).toBe("cue");
      expect(ready!.endMs).toBe(manifest.durationMs);
      expect(manifest.cues.some((c) => c.kind === "action")).toBe(true);
      expect(summary.outputs[0]?.bytes).toBeGreaterThan(1000);
    } finally {
      await server.close();
    }
  });
});
