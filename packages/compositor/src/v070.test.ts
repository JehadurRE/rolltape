import { describe, expect, it } from "vitest";
import { buildZoomSpans, cameraAt } from "./camera.js";

const viewport = { width: 1000, height: 600 };

describe("v0.7.0 continuous overlapping zoom", () => {
  it("never snaps back to center between back-to-back clicks", () => {
    const spans = buildZoomSpans(
      {
        clicks: [
          { t: 1000, x: 200, y: 200 },
          { t: 1400, x: 820, y: 180 },
          { t: 1800, x: 780, y: 220 },
        ],
        zooms: [],
        captions: [],
        durationMs: 4000,
      },
      true,
      1.5,
    );
    let previous = cameraAt(spans, 0, viewport);
    let maxStep = 0;
    for (let t = 10; t <= 4000; t += 10) {
      const camera = cameraAt(spans, t, viewport);
      maxStep = Math.max(maxStep, Math.hypot(camera.cx - previous.cx, camera.cy - previous.cy));
      previous = camera;
    }
    // 10ms steps: a recenter snap would jump hundreds of px at once.
    expect(maxStep).toBeLessThan(60);
    // Mid-overlap the camera is between the two targets, not at center.
    const mid = cameraAt(spans, 1500, viewport);
    expect(Math.hypot(mid.cx - 500, mid.cy - 300)).toBeGreaterThan(80);
    // It settles on the last click and returns to rest at the end.
    const settled = cameraAt(spans, 2300, viewport);
    expect(settled.scale).toBeGreaterThan(1.2);
    expect(cameraAt(spans, 4000, viewport)).toMatchObject({ cx: 500, cy: 300, scale: 1 });
  });

  it("single span still lands exactly on target at full weight", () => {
    const spans = buildZoomSpans(
      { clicks: [{ t: 1000, x: 250, y: 200 }], zooms: [], captions: [], durationMs: 3000 },
      true,
      1.5,
    );
    const hold = cameraAt(spans, 1300, viewport);
    expect(hold.scale).toBeCloseTo(1.5, 5);
  });
});

describe("v0.7.0 follow-up: 300ms adjacent clicks, Camera fit, attribution", () => {
  it("two adjacent clicks 300ms apart keep the crop continuous (no recenter)", async () => {
    const { sourceRect } = await import("./camera.js");
    for (const motion of ["smooth", "spring"] as const) {
      const spans = buildZoomSpans(
        {
          clicks: [
            { t: 1000, x: 300, y: 250 },
            { t: 1300, x: 640, y: 320 },
          ],
          zooms: [],
          captions: [],
          durationMs: 3500,
        },
        true,
        1.6,
        "zoom",
      );
      let previous = sourceRect(cameraAt(spans, 700, viewport, { motion }), viewport);
      let maxStep = 0;
      let minScaleBetween = Number.POSITIVE_INFINITY;
      for (let t = 710; t <= 2600; t += 10) {
        const camera = cameraAt(spans, t, viewport, { motion });
        const rect = sourceRect(camera, viewport);
        maxStep = Math.max(
          maxStep,
          Math.hypot(rect.x + rect.w / 2 - (previous.x + previous.w / 2), rect.y + rect.h / 2 - (previous.y + previous.h / 2)),
          Math.abs(rect.w - previous.w),
        );
        if (t >= 1000 && t <= 1900) minScaleBetween = Math.min(minScaleBetween, camera.scale);
        previous = rect;
      }
      // 10ms samples: a recenter snap would jump the crop by hundreds
      // of px and drop scale back to 1 between the clicks.
      expect(maxStep).toBeLessThan(45);
      expect(minScaleBetween).toBeGreaterThan(1.15);
      // The second move starts from the interpolated position: just
      // after the second click the camera is still near the first
      // target's side, not reset to the viewport center.
      const justAfter = cameraAt(spans, 1320, viewport, { motion });
      expect(justAfter.scale).toBeGreaterThan(1.3);
      expect(justAfter.cx).toBeGreaterThan(300);
      expect(justAfter.cx).toBeLessThan(640);
    }
  });

  it("Set Camera fit holds the viewport fixed (no auto zoom/pan, Zoom held)", async () => {
    const { parseTape, validateTape } = await import("@rolltape/core");
    const { styleFromConfig } = await import("./style.js");
    const config = validateTape(
      parseTape("Set Camera fit\nSet AutoZoom true\nSet FollowCursor true\nGoto https://example.com\n", "t.tape"),
    );
    const style = styleFromConfig(config);
    expect(style.camera).toBe("fit");
    const spans = buildZoomSpans(
      {
        clicks: [{ t: 1000, x: 200, y: 200 }],
        zooms: [{ t: 500, durationMs: 1000, scale: 2, x: 200, y: 200 }],
        captions: [],
        durationMs: 3000,
      },
      style.autoZoom,
      style.zoomScale,
      style.camera,
    );
    expect(spans).toEqual([]);
    for (const t of [0, 800, 1200, 2000]) {
      expect(cameraAt(spans, t, viewport, { followCursor: true })).toEqual({ cx: 500, cy: 300, scale: 1 });
    }
  });

  it("attribution footer sits below the viewport in light/dark, native/16:9/9:16", async () => {
    const { parseTape, validateTape } = await import("@rolltape/core");
    const { attributionLayout } = await import("./render.js");
    const { canvasSize, outputSize, styleFromConfig } = await import("./style.js");
    for (const theme of ["light", "dark"] as const) {
      const base = validateTape(
        parseTape(`Set Theme ${theme}\nSet Width 1280\nSet Height 720\nSet Scale 1\nGoto https://example.com\n`, "t.tape"),
      );
      const withFooter = validateTape(
        parseTape(
          `Set Theme ${theme}\nSet Width 1280\nSet Height 720\nSet Scale 1\nSet Attribution "Built with Acme"\nGoto https://example.com\n`,
          "t.tape",
        ),
      );
      const plainStyle = styleFromConfig(base);
      const style = styleFromConfig(withFooter);
      expect(style.attribution).toBe("Built with Acme");
      // Native canvas grows by the footer safe area; width unchanged.
      const native = canvasSize(style);
      expect(native.width).toBe(canvasSize(plainStyle).width);
      expect(native.height).toBe(canvasSize(plainStyle).height + 56);
      expect(outputSize(style).height).toBe(native.height);
      const nativeLayout = attributionLayout(style, native, "native")!;
      expect(nativeLayout.y).toBe(native.height - 56);
      expect(nativeLayout.y).toBeGreaterThanOrEqual(720);
      // Fixed aspect canvases reserve the band inside the canvas.
      for (const [mode, size] of [
        ["16:9", { width: 1920, height: 1080 }],
        ["9:16", { width: 1080, height: 1920 }],
      ] as const) {
        const layout = attributionLayout(style, size, mode)!;
        expect(layout.y + layout.h).toBe(size.height);
        expect(layout.h).toBeGreaterThanOrEqual(64);
        expect(layout.fontSize).toBeGreaterThanOrEqual(20);
      }
      // Readable in both themes: dark text on light pill / light on dark.
      expect(nativeLayout.textColor).toBe(theme === "dark" ? "#f8fafc" : "#0f172a");
      expect(nativeLayout.pillColor).toContain(theme === "dark" ? "9,10,16" : "255,255,255");
      // Off by default.
      expect(attributionLayout(plainStyle, native, "native")).toBeNull();
    }
  });

  it("composites the attribution footer into native, 16:9, and 9:16 frames", async () => {
    const { mkdtemp, readFile, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const path = (await import("node:path")).default;
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const { parseTape, validateTape } = await import("@rolltape/core");
    const { compositeRecording } = await import("./render.js");
    const { styleFromConfig } = await import("./style.js");
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-attribution-"));
    const rawCanvas = createCanvas(800, 450);
    const rawCtx = rawCanvas.getContext("2d");
    rawCtx.fillStyle = "#1e3a8a";
    rawCtx.fillRect(0, 0, 800, 450);
    const raw = path.join(dir, "raw.png");
    await writeFile(raw, rawCanvas.toBuffer("image/png"));
    for (const theme of ["light", "dark"] as const) {
      const config = validateTape(
        parseTape(
          `Set Theme ${theme}\nSet Width 800\nSet Height 450\nSet Scale 1\nSet Fps 5\nSet Padding 24\nSet Watermark false\nSet Aspect 16:9\nSet Aspects 9:16\nSet Attribution "Built with Acme"\nGoto https://example.com\n`,
          "t.tape",
        ),
      );
      const result = await compositeRecording({
        timeline: {
          version: 1,
          url: "https://example.com",
          title: "Example",
          width: 800,
          height: 450,
          durationMs: 200,
          frames: [{ t: 0, file: raw }],
          pointer: [{ t: 0, x: 400, y: 225 }],
          clicks: [],
          captions: [],
          zooms: [],
          highlights: [],
          drags: [],
          scale: 1,
          keys: [],
          posterTimes: [],
          locale: "en-US",
          colorScheme: "no-preference",
        },
        style: styleFromConfig(config),
        outDir: path.join(dir, theme),
      });
      expect([result.width, result.height]).toEqual([1920, 1080]);
      expect(result.aspects?.[0]?.result.width).toBe(1080);
      expect(result.aspects?.[0]?.result.height).toBe(1920);
      // The footer pill is painted in the bottom band of both canvases:
      // center-bottom pixels differ from the backdrop corner.
      for (const framesDir of [result.framesDir, result.aspects![0]!.result.framesDir]) {
        const image = await loadImage(await readFile(path.join(framesDir, "frame_00001.png")));
        const canvas = createCanvas(image.width, image.height);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const luminances: number[] = [];
        for (let dx = -48; dx <= 48; dx += 8) {
          const px = ctx.getImageData(Math.floor(image.width / 2) + dx, image.height - (image.height > 1500 ? 67 : 57), 1, 1).data;
          luminances.push((px[0]! + px[1]! + px[2]!) / 3);
        }
        luminances.sort((a, b) => a - b);
        const median = luminances[Math.floor(luminances.length / 2)]!;
        // Contrast pill: near-white in light theme, near-black in dark.
        if (theme === "light") expect(median).toBeGreaterThan(200);
        else expect(median).toBeLessThan(80);
      }
    }
    // Native height includes the footer band.
    const nativeConfig = validateTape(
      parseTape(
        'Set Width 800\nSet Height 450\nSet Scale 1\nSet Fps 5\nSet Padding 24\nSet Attribution "Built with Acme"\nGoto https://example.com\n',
        "t.tape",
      ),
    );
    const native = await compositeRecording({
      timeline: {
        version: 1,
        url: "https://example.com",
        title: "Example",
        width: 800,
        height: 450,
        durationMs: 200,
        frames: [{ t: 0, file: raw }],
        pointer: [{ t: 0, x: 400, y: 225 }],
        clicks: [],
        captions: [],
        zooms: [],
        highlights: [],
        drags: [],
        scale: 1,
        keys: [],
        posterTimes: [],
        locale: "en-US",
        colorScheme: "no-preference",
      },
      style: styleFromConfig(nativeConfig),
      outDir: path.join(dir, "native"),
    });
    // 450 page + 42 chrome + 48 padding + 56 footer.
    expect(native.height).toBe(450 + 42 + 48 + 56);
  });
});
