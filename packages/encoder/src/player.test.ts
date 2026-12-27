import { describe, expect, it } from "vitest";
import { escapeJsonForScript, renderHtmlPlayer } from "./player.js";

const base = {
  title: "আমার সোনার বাংলা",
  theme: "dark" as const,
  durationMs: 6000,
  width: 1280,
  height: 800,
  videoBase64: Buffer.from("fake-mp4").toString("base64"),
  posterBase64: Buffer.from("fake-png").toString("base64"),
  chapters: [
    { t: 2000, name: "Intro" },
    { t: 4000, name: "Save" },
  ],
  chapterLeadIn: "Title",
  captions: [{ t: 2500, text: "Hello </script><script>alert(1)</script>", durationMs: 1500 }],
  hotspots: [{ t: 3000, x: 0.25, y: 0.5 }],
};

describe("html player", () => {
  it("escapes script-closing sequences in embedded JSON", () => {
    expect(escapeJsonForScript(JSON.stringify({ x: "</script>" }))).not.toContain("</script>");
    const html = renderHtmlPlayer(base);
    // Exactly one real closing script tag: the player's own.
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(html).not.toContain("alert(1)</script>");
  });

  it("renders user strings via textContent, never innerHTML", () => {
    const html = renderHtmlPlayer(base);
    expect(html).not.toContain("innerHTML");
    expect(html).toContain("textContent");
  });

  it("embeds video, poster, chapters with lead-in, captions, and hotspots", () => {
    const html = renderHtmlPlayer(base);
    expect(html).toContain("data:video/mp4;base64,");
    expect(html).toContain("data:image/png;base64,");
    expect(html).toContain("Title");
    expect(html).toContain("Intro");
    expect(html).toContain("Step 1");
    expect(html).toContain('data-theme="dark"');
  });

  it("has player controls: play, scrub, speed, mute, fullscreen, captions, keys", () => {
    const html = renderHtmlPlayer({ ...base, theme: "light" });
    for (const needle of ["Play", "Captions on", "Mute", "Fullscreen", "0.75", "1.5", "Space", "ArrowRight", "ArrowLeft", "rt-marker", "aria-current"]) {
      expect(html).toContain(needle);
    }
    expect(html).toContain('data-theme="light"');
  });

  it("constrains portrait video to 75vh with hotspots on the video box, not the letterbox", () => {
    const html = renderHtmlPlayer({ ...base, width: 514, height: 972 });
    expect(html).toContain("max-height:75vh");
    // Wrap width is capped by 75vh at the video aspect ratio and the
    // hotspot layer overlays the wrap (the exact video box).
    expect(html).toContain("rt-video-wrap");
    expect(html).toContain('75 * aspect + "vh)"');
    expect(html).toContain("videoWrap.appendChild(hotspotLayer)");
    expect(html).not.toContain("stage.appendChild(hotspotLayer)");
  });

  it("puts toggleable captions in a bar below the stage, not over the video", () => {
    const html = renderHtmlPlayer(base);
    expect(html).toContain("rt-caption-bar");
    expect(html).toContain("captionBar.appendChild(captionBox)");
    expect(html).toContain("root.appendChild(captionBar)");
    expect(html).not.toContain("stage.appendChild(captionBox)");
    // The caption is no longer absolutely positioned over the stage.
    expect(html).not.toMatch(/\.rt-caption\{position:absolute/);
  });

  it("is self-contained: no external URLs", () => {
    const html = renderHtmlPlayer(base);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toContain("<link");
  });
});
