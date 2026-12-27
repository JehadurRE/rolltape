import { describe, expect, it } from "vitest";
import { captionCues, renderSrt, renderVtt } from "./captions.js";
import { QUALITY_CRF } from "./encode.js";

describe("caption sidecars", () => {
  const captions = [
    { t: 0, text: "First", durationMs: 2000 },
    { t: 1500, text: "Second <b> & more", durationMs: 2000 },
    { t: 5000, text: "আমার সোনার বাংলা", durationMs: 1200 },
  ];

  it("ends an overlapping cue when the next caption starts", () => {
    expect(captionCues(captions)).toEqual([
      { startMs: 0, endMs: 1500, text: "First" },
      { startMs: 1500, endMs: 3500, text: "Second <b> & more" },
      { startMs: 5000, endMs: 6200, text: "আমার সোনার বাংলা" },
    ]);
  });

  it("renders SRT with numbered cues and comma timestamps", () => {
    const srt = renderSrt(captions);
    expect(srt.startsWith("1\n00:00:00,000 --> 00:00:01,500\nFirst\n")).toBe(true);
    expect(srt).toContain("2\n00:00:01,500 --> 00:00:03,500\n");
    expect(srt).toContain("3\n00:00:05,000 --> 00:00:06,200\nআমার সোনার বাংলা\n");
    expect(srt.charCodeAt(0)).not.toBe(0xfeff);
  });

  it("renders VTT with the WEBVTT header, dot timestamps, and escaped text", () => {
    const vtt = renderVtt(captions);
    expect(vtt.startsWith("WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nFirst\n")).toBe(true);
    expect(vtt).toContain("Second &lt;b&gt; &amp; more");
    expect(vtt.charCodeAt(0)).not.toBe(0xfeff);
  });

  it("handles no captions and same-instant captions", () => {
    expect(renderSrt([])).toBe("");
    expect(renderVtt([])).toBe("WEBVTT\n");
    const cues = captionCues([
      { t: 100, text: "old", durationMs: 1000 },
      { t: 100, text: "new", durationMs: 1000 },
    ]);
    expect(cues).toEqual([{ startMs: 100, endMs: 1100, text: "new" }]);
  });

  it("formats hour-plus timestamps", () => {
    expect(renderSrt([{ t: 3_661_500, text: "late", durationMs: 500 }])).toContain(
      "01:01:01,500 --> 01:01:02,000",
    );
  });
});

describe("quality mapping", () => {
  it("maps draft/standard/high to the documented CRFs", () => {
    expect(QUALITY_CRF).toEqual({
      draft: { h264: 26, vp9: 40 },
      standard: { h264: 20, vp9: 34 },
      high: { h264: 17, vp9: 28 },
    });
  });
});
