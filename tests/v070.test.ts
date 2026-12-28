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
<button id="slow">Slow</button>
<p id="slow-result" hidden>Slow ready</p>
<div style="height:1600px"></div>
<p id="bottom">Bottom</p>
<form action="/done" method="get"><button id="submit" type="submit">Submit form</button></form>
<script>
  document.querySelector('#scheme').textContent =
    'Browser prefers dark: ' + matchMedia('(prefers-color-scheme: dark)').matches;
  document.querySelector('#start').onclick = () => {
    setTimeout(() => { document.querySelector('#result').hidden = false; }, 1200);
  };
  document.querySelector('#slow').onclick = () => {
    setTimeout(() => { document.querySelector('#slow-result').hidden = false; }, 2500);
  };
</script>`;
const DONE = `<!doctype html><title>Done</title><p>Landed</p><button id="after">After redirect</button>`;
const CONTROLS = `<!doctype html><title>Controls</title>
<button>Save</button><button>Save draft</button>
<button>Delete</button><button>Delete</button>
<p id="picked"></p>
<script>
  document.querySelectorAll('button').forEach((button, index) => {
    button.onclick = () => { document.querySelector('#picked').textContent = 'picked ' + index + ' ' + button.textContent; };
  });
</script>`;

async function serve() {
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (request.url?.startsWith("/slow-page")) {
      setTimeout(() => response.end(PAGE), 1400);
      return;
    }
    response.end(
      request.url?.startsWith("/done") ? DONE : request.url?.startsWith("/controls") ? CONTROLS : PAGE,
    );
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

describe("v0.7.0 follow-up", () => {
  it("2.5s async result: continuous wait preserved, cue within one frame of the result", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-25s-"));
    try {
      const { timeline } = await recordTape({
        config: config(
          `${HEAD}Set Fps 24\nSet Capture continuous\nGoto ${server.url}\nClick "Slow" wait="#slow-result"\nCue "ready"\nCaption "Slow ready" at=ready\nSleep 300ms\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      const cue = timeline.cues?.find((c) => c.kind === "cue" && c.name === "ready");
      const pointerDown = timeline.cues?.find((c) => c.event === "pointer-down");
      const selectorReady = timeline.cues?.find((c) => c.event === "selector-ready");
      const navigationReady = timeline.cues?.find((c) => c.event === "navigation-ready");
      expect(cue).toBeTruthy();
      expect(pointerDown).toBeTruthy();
      expect(selectorReady).toBeTruthy();
      expect(navigationReady).toBeTruthy();
      // The 2.5s browser wait is preserved on the media clock.
      expect(cue!.t - pointerDown!.t).toBeGreaterThanOrEqual(2400);
      expect(cue!.t - pointerDown!.t).toBeLessThan(3200);
      // Cue + selector-ready land within one frame (24fps) of the
      // rendered result frame.
      const frameMs = 1000 / 24;
      const resultFrame = [...timeline.frames].reverse().find((f) => f.t <= cue!.t + frameMs);
      expect(Math.abs(selectorReady!.t - cue!.t)).toBeLessThanOrEqual(frameMs);
      expect(resultFrame).toBeTruthy();
      expect(Math.abs(resultFrame!.t - cue!.t)).toBeLessThanOrEqual(frameMs);
      // Loading states were sampled while waiting.
      expect(timeline.frames.some((f) => f.file.includes("cont-"))).toBe(true);
      // Caption placed at the cue, matching Audio at=.
      expect(timeline.captions).toContainEqual(
        expect.objectContaining({ text: "Slow ready", t: cue!.t }),
      );
    } finally {
      await server.close();
    }
  });

  it("continuous capture retains navigation loading and scrolling", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-nav-"));
    try {
      const { timeline } = await recordTape({
        config: config(
          `${HEAD}Set Capture continuous\nGoto ${server.url}slow-page\nScroll down 900\nWait text="Bottom" 5s\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      const navigationReady = timeline.cues?.find((c) => c.event === "navigation-ready");
      expect(navigationReady).toBeTruthy();
      // The 1.4s server delay is on the media clock, with sampled
      // loading frames before navigation-ready.
      expect(navigationReady!.t).toBeGreaterThanOrEqual(800);
      expect(timeline.frames.some((f) => f.file.includes("cont-") && f.t < navigationReady!.t)).toBe(true);
      // Scrolling sampled intermediate frames too.
      const scrollAction = timeline.cues?.find((c) => c.kind === "action" && c.name === "scroll:down");
      expect(
        timeline.frames.some((f) => f.file.includes("cont-") && f.t >= (scrollAction?.t ?? 0)),
      ).toBe(true);
    } finally {
      await server.close();
    }
  });

  it("Click wait-url= and wait= await the destination before the snapshot", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-waiturl-"));
    try {
      const { timeline } = await recordTape({
        config: config(
          `${HEAD}Goto ${server.url}\nClick "Submit form" wait-url="**/done" wait="After redirect"\nClick "After redirect"\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      expect(timeline.clicks).toHaveLength(2);
      expect(timeline.cues?.some((c) => c.event === "navigation-ready" && c.target === "**/done")).toBe(true);
      expect(timeline.cues?.some((c) => c.event === "selector-ready" && c.target === "After redirect")).toBe(true);
      await expect(
        recordTape({
          config: config(
            `${HEAD}Goto ${server.url}\nClick "Submit form" wait-url="**/never" timeout=1500ms\n`,
            dir,
          ),
          cacheDir: path.join(dir, "cache2"),
          noCache: true,
        }),
      ).rejects.toThrow(/wait-url=\*\*\/never did not match/);
    } finally {
      await server.close();
    }
  });

  it("exact accessible name, nth occurrence, and ambiguity reporting", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-selectors-"));
    try {
      const exact = await recordTape({
        config: config(
          `${HEAD}Goto ${server.url}controls\nClick role=button[name="Save" exact]\nWait text="picked 0 Save" 5s\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache"),
        noCache: true,
      });
      expect(exact.timeline.clicks).toHaveLength(1);

      const nth = await recordTape({
        config: config(
          `${HEAD}Goto ${server.url}controls\nClick "Delete" nth=1\nWait text="picked 3 Delete" 5s\n`,
          dir,
        ),
        cacheDir: path.join(dir, "cache2"),
        noCache: true,
      });
      expect(nth.timeline.clicks).toHaveLength(1);

      // Repeated control without nth=: clear ambiguity, not a silent click.
      await expect(
        recordTape({
          config: config(`${HEAD}Goto ${server.url}controls\nClick "Delete"\n`, dir),
          cacheDir: path.join(dir, "cache3"),
          noCache: true,
        }),
      ).rejects.toThrow(/ambiguous selector: Delete matches 2 visible elements.*nth=/);

      // Substring accessible name matching Save + Save draft is ambiguous;
      // exact=true (previous case) resolves it.
      await expect(
        recordTape({
          config: config(`${HEAD}Goto ${server.url}controls\nClick role=button[name="Save"]\n`, dir),
          cacheDir: path.join(dir, "cache4"),
          noCache: true,
        }),
      ).rejects.toThrow(/ambiguous selector:.*matches 2 visible elements/);
    } finally {
      await server.close();
    }
  });

  it("transient context-loss retry covers CDP detach errors on evaluate and screenshot", async () => {
    for (const message of [
      "page.evaluate: Not attached to an active page",
      "page.screenshot: Not attached to an active page",
      "Protocol error (Page.captureScreenshot): Session closed. Most likely the page has been closed.",
      "page.evaluate: Cannot find context with specified id",
      "frame was detached",
      "page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot",
    ]) {
      expect(isNavigationError(new Error(message))).toBe(true);
    }
    const page = { waitForLoadState: async () => undefined, waitForTimeout: async () => undefined };
    let calls = 0;
    const value = await withNavigationRetry(page as never, async () => {
      calls += 1;
      if (calls < 3) throw new Error("page.screenshot: Not attached to an active page");
      return "shot";
    });
    expect(value).toBe("shot");
    expect(calls).toBe(3);
  });

  it("CLI log shows the effective color scheme; attribution settings reach outputs and cues manifest", async () => {
    const server = await serve();
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v070-attribution-"));
    try {
      const tape = path.join(dir, "demo.tape");
      await writeFile(
        tape,
        `Output ${path.join(dir, "out.png")}\n${HEAD}Set Theme dark\nSet Camera fit\nSet Attribution "Built with Acme"\nGoto ${server.url}\nCue "ready"\n`,
      );
      const logs: string[] = [];
      const cuesFile = path.join(dir, "cues.json");
      const summary = await renderTape({
        file: tape,
        cacheDir: path.join(dir, "cache"),
        cuesFile,
        log: (message) => logs.push(message),
      });
      expect(logs).toContain("color scheme: neutral (no-preference) (browser; independent of Set Theme dark)");
      expect(summary.outputs[0]).toMatchObject({
        colorScheme: "no-preference",
        camera: "fit",
        attribution: "Built with Acme",
      });
      // Native height: 500 page + 42 chrome + 48 padding + 56 footer.
      expect(summary.outputs[0]?.height).toBe(500 + 42 + 48 + 56);
      const manifest = JSON.parse(await readFile(cuesFile, "utf8")) as {
        settings: Record<string, string>;
        cues: { kind: string; event?: string }[];
      };
      expect(manifest.settings).toEqual({
        colorScheme: "no-preference",
        camera: "fit",
        attribution: "Built with Acme",
      });
      expect(manifest.cues.some((c) => c.kind === "event" && c.event === "navigation-ready")).toBe(true);
    } finally {
      await server.close();
    }
  });
});
