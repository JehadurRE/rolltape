import { describe, expect, it } from "vitest";
import { parseTape } from "./parser.js";
import { printTape } from "./print.js";
import { tapeFileRefs, validateTape } from "./validator.js";

function config(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("device frames and presets", () => {
  it("accepts iphone/android/tablet frames, keeping macos/browser/none", () => {
    for (const frame of ["macos", "browser", "none", "iphone", "android", "tablet"] as const) {
      expect(config(`Set WindowFrame ${frame}\nGoto https://example.com\n`).windowFrame).toBe(frame);
    }
    expect(() => config("Set WindowFrame watch\nGoto https://example.com\n")).toThrow(/WindowFrame must be/);
  });

  it("Set Device presets viewport, frame, scale, padding, and cursor", () => {
    const iphone = config("Set Device iphone-15\nGoto https://example.com\n");
    expect([iphone.width, iphone.height, iphone.windowFrame, iphone.scale]).toEqual([393, 852, "iphone", 3]);
    expect(iphone.cursor).toBe("none");
    expect(iphone.padding).toBe(48);
    const pixel = config("Set Device pixel-8\nGoto https://example.com\n");
    expect([pixel.width, pixel.height, pixel.windowFrame]).toEqual([412, 915, "android"]);
    const ipad = config("Set Device ipad\nGoto https://example.com\n");
    expect([ipad.width, ipad.height, ipad.windowFrame, ipad.scale]).toEqual([810, 1080, "tablet", 2]);
  });

  it("explicit settings win over the device preset in any order", () => {
    const custom = config(
      "Set Width 500\nSet Device iphone-15\nSet WindowFrame none\nSet Cursor smooth\nSet Scale 1\nSet Padding 10\nGoto https://example.com\n",
    );
    expect([custom.width, custom.height, custom.windowFrame, custom.cursor, custom.scale, custom.padding]).toEqual([
      500, 852, "none", "smooth", 1, 10,
    ]);
    expect(() => config("Set Device watch\nGoto https://example.com\n")).toThrow(/Device must be/);
  });
});

describe("cards and chapters", () => {
  it("parses TitleCard/OutroCard with subtitle and duration defaults", () => {
    const cfg = config(
      'TitleCard "আমার সোনার বাংলা" "Launch" 2.5s\nGoto https://example.com\nChapter "Intro"\nOutroCard "Bye"\n',
    );
    expect(cfg.titleCard).toMatchObject({ title: "আমার সোনার বাংলা", subtitle: "Launch", durationMs: 2500 });
    expect(cfg.outroCard).toMatchObject({ title: "Bye", durationMs: 2000 });
    expect(cfg.actions.some((action) => action.kind === "chapter" && action.name === "Intro")).toBe(true);
  });

  it("rejects duplicate cards and empty titles", () => {
    expect(() => config('TitleCard "A"\nTitleCard "B"\nGoto https://example.com\n')).toThrow(/more than once/);
    expect(() => parseTape('TitleCard ""\n', "t.tape")).toThrow(/must not be empty/);
    expect(() => parseTape("Chapter\n", "t.tape")).toThrow(/Chapter needs a name/);
  });
});

describe("audio and compare commands", () => {
  it("parses Audio defaults and options", () => {
    const cfg = config(
      "Audio music.mp3\nAudio voice.wav volume=0.9 fade=500ms kind=voice\nSet Sound on\nGoto https://example.com\n",
    );
    expect(cfg.audio).toEqual([
      expect.objectContaining({ file: "music.mp3", volume: 0.3, fadeMs: 1000, kind: "music" }),
      expect.objectContaining({ file: "voice.wav", volume: 0.9, fadeMs: 500, kind: "voice" }),
    ]);
    expect(cfg.sound).toBe(true);
    expect(() => config("Audio m.mp3 volume=9\nGoto https://example.com\n")).toThrow(/volume must be/);
    expect(() => parseTape("Audio m.mp3 tempo=2\n", "t.tape")).toThrow(/unknown Audio option/);
  });

  it("parses Compare and Set Compare/Motion/FollowCursor/StatusBar", () => {
    const cfg = config(
      "Compare before.png\nSet Compare slider\nSet Motion spring\nSet FollowCursor true\nSet StatusBar false\nGoto https://example.com\n",
    );
    expect(cfg.compare?.file).toBe("before.png");
    expect([cfg.compareMode, cfg.motion, cfg.followCursor, cfg.statusBar]).toEqual(["slider", "spring", true, false]);
    const defaults = config("Goto https://example.com\n");
    expect([defaults.compareMode, defaults.motion, defaults.followCursor, defaults.sound]).toEqual([
      "split", "smooth", false, false,
    ]);
    expect(() => config("Compare a.png\nCompare b.png\nGoto https://example.com\n")).toThrow(/more than once/);
    expect(() => config("Set Motion bounce\nGoto https://example.com\n")).toThrow(/Motion must be/);
  });

  it("Audio and Compare are confined tape file references", () => {
    const cfg = config("Audio music.mp3\nCompare before.tape\nGoto https://example.com\n");
    expect(tapeFileRefs(cfg).map((ref) => ref.kind)).toEqual(["audio", "compare"]);
  });

  it("round-trips the new commands through the printer", () => {
    const source =
      'Output demo.mp4\nSet Device iphone-15\nSet Sound on\nSet Motion spring\nTitleCard "Hi" "There" 2s\nAudio music.mp3 volume=0.3 fade=1s\nCompare before.png\nGoto https://example.com\nChapter "Intro"\nOutroCard "Bye" 1s\n';
    const printed = printTape(parseTape(source, "demo.tape"));
    const reparsed = config(printed);
    expect(reparsed.titleCard?.title).toBe("Hi");
    expect(reparsed.audio[0]?.file).toBe("music.mp3");
    expect(reparsed.compare?.file).toBe("before.png");
    expect(reparsed.device).toBe("iphone-15");
  });
});
