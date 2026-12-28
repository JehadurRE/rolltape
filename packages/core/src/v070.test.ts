import { describe, expect, it } from "vitest";
import { buildCueManifest, effectiveColorScheme, parseTape, printTape, validateTape } from "./index.js";

function compile(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("v0.7.0 theme isolation, cues, capture", () => {
  it("keeps the website scheme neutral unless Set ColorScheme is explicit", () => {
    expect(effectiveColorScheme(compile("Goto https://example.com\n"))).toBe("no-preference");
    expect(effectiveColorScheme(compile("Set Theme dark\nGoto https://example.com\n"))).toBe("no-preference");
    expect(effectiveColorScheme(compile("Set Theme light\nGoto https://example.com\n"))).toBe("no-preference");
    expect(
      effectiveColorScheme(compile("Set Theme dark\nSet ColorScheme dark\nGoto https://example.com\n")),
    ).toBe("dark");
    expect(
      effectiveColorScheme(compile("Set Theme dark\nSet ColorScheme light\nGoto https://example.com\n")),
    ).toBe("light");
  });

  it("parses Cue, Set Capture, and Audio at=/@cue", () => {
    const config = compile(`
Set Capture continuous
Goto https://example.com
Cue "ready"
Chapter "Intro"
Audio narration.mp3 kind=voice at=ready
Audio music.mp3 @Intro volume=0.2
`);
    expect(config.capture).toBe("continuous");
    expect(config.actions).toContainEqual(expect.objectContaining({ kind: "cue", name: "ready" }));
    expect(config.audio[0]).toMatchObject({ atCue: "ready", kind: "voice" });
    expect(config.audio[1]).toMatchObject({ atCue: "Intro" });
    expect(compile("Goto https://example.com\n").capture).toBe("steps");
  });

  it("rejects unknown/duplicate cues and bad capture modes", () => {
    expect(() => compile("Goto https://example.com\nAudio a.mp3 at=missing\n")).toThrow(/no matching Cue/);
    expect(() => compile('Goto https://example.com\nCue "x"\nChapter "x"\n')).toThrow(/more than once/);
    expect(() => compile("Set Capture realtime\nGoto https://example.com\n")).toThrow(/steps or continuous/);
  });

  it("prints Cue and Audio at= back", () => {
    const printed = printTape(parseTape('Goto https://example.com\nCue "ready"\nAudio n.mp3 kind=voice at=ready\n', "d.tape"));
    expect(printed).toContain('Cue ready');
    expect(printed).toContain("at=ready");
  });

  it("builds a cue manifest with exact start/end ms", () => {
    const manifest = buildCueManifest({
      durationMs: 5000,
      chapters: [{ t: 1000, name: "Intro" }],
      cues: [
        { t: 0, name: "goto:https://example.com", kind: "action" },
        { t: 1000, name: "Intro", kind: "chapter" },
        { t: 2500, name: "ready", kind: "cue" },
        { t: 2600, name: "click:Next", kind: "action" },
      ],
    });
    expect(manifest.cues).toContainEqual({ name: "ready", kind: "cue", startMs: 2500, endMs: 5000 });
    expect(manifest.cues).toContainEqual({ name: "Intro", kind: "chapter", startMs: 1000, endMs: 2500 });
    expect(manifest.cues).toContainEqual({
      name: "goto:https://example.com",
      kind: "action",
      startMs: 0,
      endMs: 2600,
    });
  });
});
