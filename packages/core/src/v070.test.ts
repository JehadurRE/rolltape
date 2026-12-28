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

describe("v0.7.0 follow-up: camera fit, attribution, precise selectors, cue captions", () => {
  it("parses Set Camera fit/zoom and Set Attribution (off by default)", () => {
    const fit = compile('Set Camera fit\nSet Attribution "Built with Acme"\nGoto https://example.com\n');
    expect(fit.camera).toBe("fit");
    expect(fit.attribution).toBe("Built with Acme");
    expect(compile("Goto https://example.com\n").camera).toBe("zoom");
    expect(compile("Goto https://example.com\n").attribution).toBeUndefined();
    expect(compile('Set Attribution "x"\nSet Attribution off\nGoto https://example.com\n').attribution).toBeUndefined();
    expect(() => compile("Set Camera pan\nGoto https://example.com\n")).toThrow(/Camera must be fit/);
  });

  it("parses Click wait-url/wait/exact/nth and prints them back", () => {
    const config = compile(
      'Goto https://example.com\nClick "Submit" wait-url="**/done" wait="#result" timeout=5s\nClick "Save" exact=true nth=1\nHover "Delete" nth=last\n',
    );
    expect(config.actions[1]).toMatchObject({
      kind: "click",
      target: "Submit",
      waitUrl: "**/done",
      waitTarget: "#result",
      waitTimeoutMs: 5000,
    });
    expect(config.actions[2]).toMatchObject({ kind: "click", exact: true, nth: 1 });
    expect(config.actions[3]).toMatchObject({ kind: "hover", nth: "last" });
    const printed = printTape(
      parseTape('Goto https://example.com\nClick "Submit" wait-url="**/done" wait="#result"\n', "d.tape"),
    );
    expect(printed).toContain("wait-url=**/done");
    expect(printed).toContain('wait="#result"');
    expect(() => compile('Goto https://example.com\nClick "Save" nth=second\n')).toThrow(/nth= must be/);
    expect(() => compile('Goto https://example.com\nClick "Save" timeout=5s\n')).toThrow(/timeout= needs wait-url/);
  });

  it("parses exact accessible-name and nth occurrence target syntax", async () => {
    const { parseTarget, targetKey } = await import("./index.js");
    expect(parseTarget('role=button[name="Save" exact]')).toMatchObject({ kind: "role", name: "Save", exact: true });
    expect(parseTarget('role=button[name="Save"][exact=true][nth=1]')).toMatchObject({ exact: true, nth: 1 });
    expect(parseTarget('role=button[name="Save draft"]')).toMatchObject({ name: "Save draft" });
    expect(parseTarget('"Save" [nth=last]')).toMatchObject({ kind: "text", text: '"Save"', nth: "last" });
    expect(parseTarget("#row [nth=2]")).toMatchObject({ kind: "css", selector: "#row", nth: 2 });
    // A CSS attribute selector is not hijacked as an occurrence option.
    expect(parseTarget("#x[nth=1]")).toMatchObject({ kind: "css", selector: "#x[nth=1]" });
    expect(targetKey("Save", { nth: 1 })).toBe("Save [nth=1]");
    expect(parseTarget(targetKey("Save", { exact: true, nth: 1 }))).toMatchObject({ exact: true, nth: 1 });
  });

  it("parses Caption at=<cue> / @<cue> and validates the cue exists", () => {
    const config = compile(
      'Goto https://example.com\nCue "ready"\nCaption "Result ready" at=ready\nCaption "Again" 1s @ready\n',
    );
    expect(config.actions).toContainEqual(
      expect.objectContaining({ kind: "caption", text: "Result ready", atCue: "ready" }),
    );
    expect(config.actions).toContainEqual(
      expect.objectContaining({ kind: "caption", text: "Again", durationMs: 1000, atCue: "ready" }),
    );
    expect(() => compile('Goto https://example.com\nCaption "x" at=missing\n')).toThrow(/Caption at=missing/);
    const printed = printTape(parseTape('Goto https://example.com\nCue "ready"\nCaption "x" @ready\n', "d.tape"));
    expect(printed).toContain("at=ready");
  });

  it("exports media events and settings in the cue manifest", () => {
    const manifest = buildCueManifest({
      durationMs: 6000,
      colorScheme: "no-preference",
      camera: "fit",
      attribution: "Built with Acme",
      cues: [
        { t: 100, name: "navigation-ready:https://example.com", kind: "event", event: "navigation-ready", target: "https://example.com" },
        { t: 900, name: "pointer-down:Start", kind: "event", event: "pointer-down", target: "Start" },
        { t: 3400, name: "selector-ready:#result", kind: "event", event: "selector-ready", target: "#result" },
        { t: 3400, name: "ready", kind: "cue" },
      ],
    });
    expect(manifest.settings).toEqual({
      colorScheme: "no-preference",
      camera: "fit",
      attribution: "Built with Acme",
    });
    expect(manifest.cues).toContainEqual({
      name: "pointer-down:Start",
      kind: "event",
      event: "pointer-down",
      target: "Start",
      startMs: 900,
      endMs: 900,
    });
    expect(manifest.cues).toContainEqual(
      expect.objectContaining({ event: "selector-ready", startMs: 3400 }),
    );
    expect(manifest.cues).toContainEqual(
      expect.objectContaining({ event: "navigation-ready", startMs: 100 }),
    );
  });
});
