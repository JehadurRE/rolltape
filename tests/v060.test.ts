import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { compositeRecording, styleFromConfig } from "@rolltape/compositor";
import { renderHtmlPlayer } from "@rolltape/encoder";
import { launchBrowser, recordTape } from "@rolltape/recorder";

// A page with NO <meta name="viewport">: on iphone-15 (isMobile) Chromium
// lays it out 980 CSS px wide and scales that into the 393x852 device
// viewport. "Save" sits at layout (700,1000) 200x100, i.e. center
// (800,1050) in layout coordinates but (320.8,421.1) in the captured
// 393x852 frame. "Done" only appears if the Save click really lands, so
// the second click also proves mouse input stayed in layout coordinates.
const MOBILE_PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>Legacy</title>
<style>
  body { margin: 0; font-family: sans-serif; }
  #save { position: absolute; left: 700px; top: 1000px; width: 200px; height: 100px; font-size: 32px; }
  #done { position: absolute; left: 100px; top: 1400px; width: 200px; height: 100px; font-size: 32px; display: none; }
</style></head>
<body>
  <button id="save">Save</button>
  <button id="done">Done</button>
  <script>
    document.getElementById("save").addEventListener("click", () => {
      document.getElementById("done").style.display = "block";
    });
  </script>
</body></html>`;

describe("v0.6.0 mobile coordinates and HTML player layout", () => {
  it("maps iphone-15 clicks on a page without viewport meta into frame coordinates", async () => {
    const server = createServer((_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(MOBILE_PAGE);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-v060-mobile-"));
    try {
      const config = validateTape(
        parseTape(
          `Set Device iphone-15
Set Scale 1
Set Fps 5
Set AutoZoom false
Set Watermark false
Goto http://127.0.0.1:${port}/
Click "Save"
Click "Done"
Caption "Saved" 500ms
`,
          path.join(dir, "mobile.tape"),
        ),
      );
      const { timeline } = await recordTape({ config, cacheDir: path.join(dir, "cache"), noCache: true });

      // The stored click (which also drives cursor, zoom, and highlight)
      // is in captured-frame coordinates, on the button, inside 393x852.
      expect(timeline.clicks).toHaveLength(2);
      const click = timeline.clicks[0]!;
      expect(click.x).toBeCloseTo(800 * (393 / 980), 0);
      expect(click.y).toBeCloseTo(1050 * (393 / 980), 0);
      expect(click.x).toBeGreaterThan(700 * (393 / 980));
      expect(click.x).toBeLessThan(900 * (393 / 980));
      expect(click.y).toBeGreaterThan(1000 * (393 / 980));
      expect(click.y).toBeLessThan(1100 * (393 / 980));

      const composite = await compositeRecording({
        timeline,
        style: styleFromConfig(config),
        outDir: path.join(dir, "frames"),
      });
      // Canvas is 514x972 (393x852 page + 48 padding + 12 bezel, Scale 1);
      // the hotspot sits where the click rendered, strictly inside (0,1),
      // not clamped to the right/bottom edge.
      expect([composite.width, composite.height]).toEqual([514, 972]);
      expect(composite.hotspots).toHaveLength(2);
      const hotspot = composite.hotspots[0]!;
      expect(hotspot.x).toBeGreaterThan(0);
      expect(hotspot.x).toBeLessThan(1);
      expect(hotspot.y).toBeGreaterThan(0);
      expect(hotspot.y).toBeLessThan(1);
      expect(hotspot.x).toBeCloseTo((60 + 800 * (393 / 980)) / 514, 2);
      expect(hotspot.y).toBeCloseTo((60 + 1050 * (393 / 980)) / 972, 2);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("keeps portrait player video within 75vh, hotspots on the video, captions below it", async () => {
    const browser = await launchBrowser(true);
    try {
      const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
      const html = renderHtmlPlayer({
        title: "Portrait",
        theme: "dark",
        durationMs: 6000,
        width: 514,
        height: 972,
        videoBase64: Buffer.from("fake-mp4").toString("base64"),
        posterBase64: Buffer.from("fake-png").toString("base64"),
        captions: [{ t: 0, text: "Hello captions", durationMs: 5000 }],
        hotspots: [{ t: 0, x: 0.25, y: 0.5 }],
      });
      await page.setContent(html, { waitUntil: "load" });
      await page.waitForSelector(".rt-stage video");
      const layout = await page.evaluate(() => {
        const rect = (selector: string) => {
          const r = document.querySelector(selector)!.getBoundingClientRect();
          return { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom };
        };
        return {
          stage: rect(".rt-stage"),
          video: rect(".rt-stage video"),
          hotspot: rect(".rt-hotspot"),
          captionBar: rect(".rt-caption-bar"),
          caption: rect(".rt-caption"),
          captionText: document.querySelector(".rt-caption")!.textContent,
        };
      });

      // 75vh of the 800px viewport is 600px; aspect ratio is preserved
      // and the portrait video is letterboxed inside the wider stage.
      expect(layout.video.height).toBeLessThanOrEqual(601);
      expect(layout.video.height).toBeCloseTo(600, 0);
      expect(layout.video.width).toBeCloseTo((600 * 514) / 972, 0);
      expect(layout.stage.width).toBeGreaterThan(layout.video.width + 100);
      expect(layout.video.left).toBeGreaterThan(layout.stage.left);

      // The hotspot center is at 25%/50% of the video box itself.
      const hotspotCx = layout.hotspot.left + layout.hotspot.width / 2;
      const hotspotCy = layout.hotspot.top + layout.hotspot.height / 2;
      expect((hotspotCx - layout.video.left) / layout.video.width).toBeCloseTo(0.25, 2);
      expect((hotspotCy - layout.video.top) / layout.video.height).toBeCloseTo(0.5, 2);

      // Toggleable captions sit in the bar below the video, never over it.
      expect(layout.captionText).toBe("Hello captions");
      expect(layout.captionBar.top).toBeGreaterThanOrEqual(layout.video.bottom - 1);
      expect(layout.caption.top).toBeGreaterThanOrEqual(layout.video.bottom - 1);

      // Landscape still fills the player width under the same cap.
      // (Fresh page: a second setContent on the same page does not
      // reliably re-run the player script.)
      const landscapePage = await browser.newPage({ viewport: { width: 1100, height: 800 } });
      await landscapePage.setContent(
        renderHtmlPlayer({
          title: "Landscape",
          theme: "dark",
          durationMs: 6000,
          width: 1920,
          height: 1080,
          videoBase64: Buffer.from("fake-mp4").toString("base64"),
          posterBase64: Buffer.from("fake-png").toString("base64"),
          hotspots: [{ t: 0, x: 0.5, y: 0.5 }],
        }),
        { waitUntil: "load" },
      );
      await landscapePage.waitForSelector(".rt-stage video");
      const landscape = await landscapePage.evaluate(() => {
        const r = document.querySelector(".rt-stage video")!.getBoundingClientRect();
        return { width: r.width, height: r.height };
      });
      // Player is 960px wide minus its 1px borders.
      expect(landscape.width).toBeCloseTo(958, 0);
      expect(landscape.height).toBeCloseTo((958 * 1080) / 1920, 0);
    } finally {
      await browser.close().catch(() => undefined);
    }
  });
});
