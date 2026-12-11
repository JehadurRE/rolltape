import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { captureFingerprint, recordingCacheKey, stableStringify } from "./cache.js";

function config(extra = "") {
  return validateTape(
    parseTape(
      `
Output demo.gif
Set Width 800
Set Height 500
Set Background #111111
Set Padding 40
Set WindowFrame browser
Set Cursor smooth
Goto https://example.com
Click "Save"
Caption "Hello" 2s
Zoom "#chart" 1.8 1s
${extra}
`,
      "demo.tape",
    ),
  );
}

describe("recording cache key", () => {
  it("ignores visual styling, captions, and zoom amount", () => {
    const base = config();
    const styled = {
      ...base,
      background: "#ffffff",
      backgroundExplicit: true,
      padding: 8,
      windowFrame: "none" as const,
      cursor: "none" as const,
      autoZoom: false,
      zoomScale: 2.4,
      captionStyle: "minimal" as const,
      maxGifSize: 900_000,
      watermark: false,
      fps: 8,
    };
    expect(recordingCacheKey(styled)).toBe(recordingCacheKey(base));
  });

  it("changes when the page interaction changes", () => {
    const base = config();
    const other = config('Click "Cancel"\n');
    expect(recordingCacheKey(other)).not.toBe(recordingCacheKey(base));
    expect(stableStringify(captureFingerprint(base))).toContain("Save");
    expect(stableStringify(captureFingerprint(base))).not.toContain("Hello");
  });

  it("ignores caption text edits and zoom scale edits", () => {
    const zoomed = validateTape(
      parseTape(
        `
Output demo.gif
Set Width 800
Set Height 500
Goto https://example.com
Click "Save"
Zoom "#chart" 2.2 3s
Caption "Different" 4s
`,
        "demo.tape",
      ),
    );
    expect(recordingCacheKey(zoomed)).toBe(recordingCacheKey(config()));
  });
});
