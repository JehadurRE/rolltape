import { describe, expect, it } from "vitest";
import { formatTapeError, parseTape, printTape, TapeError } from "./index.js";

const tape = `
Output demo.gif demo.mp4
Set Width 1280
Set Height 800
Set Viewport 1440x900
Set Fps 24
Set Theme dark
Set Background linear-gradient(160deg, #0f172a, #1e1b4b)
Set Padding 72
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom true
Set ZoomScale 1.6
Set Locale en
Set ColorScheme dark
Set MaxGifSize 5MB
Set CaptionStyle lower-third
Goto http://localhost:3000/app#section
Click "New project"
Type "#name" "Acme launch" 60ms
Key Control+K
Hover "#menu"
Scroll down 600
Scroll "#panel" up 120
Wait text="Dashboard" 5s
Sleep 1.5s
Zoom "#chart" 1.6 1.2s
Caption "Charts update live" 2s
Mask "[data-private]"
Screenshot poster.png
Variant theme=light,dark locale=en,bn
`;

describe("parser", () => {
  it("parses every directive", () => {
    const doc = parseTape(tape, "demo.tape");
    const types = doc.statements.map((statement) => statement.type);
    expect(types).toEqual([
      "output",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "set",
      "goto",
      "click",
      "type",
      "key",
      "hover",
      "scroll",
      "scroll",
      "wait",
      "sleep",
      "zoom",
      "caption",
      "mask",
      "screenshot",
      "variant",
    ]);
    const goto = doc.statements.find((statement) => statement.type === "goto");
    expect(goto).toMatchObject({ url: "http://localhost:3000/app#section" });
    const typed = doc.statements.find((statement) => statement.type === "type");
    expect(typed).toMatchObject({ target: "#name", text: "Acme launch", delayMs: 60 });
    const variant = doc.statements.find((statement) => statement.type === "variant");
    expect(variant).toMatchObject({
      dimensions: [
        { name: "theme", values: ["light", "dark"] },
        { name: "locale", values: ["en", "bn"] },
      ],
    });
  });

  it("round-trips through the printer", () => {
    const doc = parseTape(tape, "demo.tape");
    const again = parseTape(printTape(doc), "demo.tape");
    expect(strip(again.statements)).toEqual(strip(doc.statements));
  });

  it("points at the offending column", () => {
    expect(() => parseTape("Clik \"Save\"\n", "bad.tape")).toThrow(TapeError);
    try {
      parseTape("Set Wide 10\n", "bad.tape");
      throw new Error("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(TapeError);
      const tapeError = error as TapeError;
      expect(tapeError.line).toBe(1);
      expect(tapeError.column).toBe(5);
      expect(tapeError.message).toMatch(/Width/);
      const formatted = formatTapeError(tapeError);
      expect(formatted).toContain("bad.tape:1:5:");
      expect(formatted).toContain("^");
      const caret = formatted.split("\n").at(-1) ?? "";
      expect(caret.trimEnd().endsWith("^")).toBe(true);
      expect(caret.indexOf("^")).toBe(tapeError.column + 3);
    }
  });

  it("rejects an unterminated string", () => {
    expect(() => parseTape('Click "New project\n', "bad.tape")).toThrow(/unterminated string/);
  });

  it("keeps #0b0b0f as a color and #submit as a selector", () => {
    const doc = parseTape('Set Background #0b0b0f\nClick #submit\nMask "[data-private]"\n', "demo.tape");
    expect(doc.statements[0]).toMatchObject({ type: "set", value: "#0b0b0f" });
    expect(doc.statements[1]).toMatchObject({ type: "click", target: "#submit" });
    expect(doc.statements[2]).toMatchObject({ type: "mask", selector: "[data-private]" });
  });

  it("accepts Press as a Key alias", () => {
    const doc = parseTape("Press Enter\n", "demo.tape");
    expect(doc.statements[0]).toMatchObject({ type: "key", key: "Enter" });
  });
});

function strip(statements: { loc: unknown }[]): unknown[] {
  return statements.map((statement) => {
    const { loc: _loc, ...rest } = statement;
    return rest;
  });
}

describe("fuzz round-trip", () => {
  it("parses generated tapes twice", () => {
    let seed = 42;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    for (let i = 0; i < 30; i++) {
      const width = 400 + (next() % 800);
      const height = 300 + (next() % 500);
      const source = [
        `Output clip-${i}.gif clip-${i}.png`,
        `Set Width ${width}`,
        `Set Height ${height}`,
        `Set Theme ${next() % 2 === 0 ? "dark" : "light"}`,
        "Goto https://example.com/demo",
        `Click ${next() % 2 === 0 ? '"Save"' : "#go"}`,
        `Type "#name" "Item ${i}" ${10 + (next() % 40)}ms`,
        `Sleep ${next() % 5}s`,
        `Caption "Step ${i}" 1s`,
      ].join("\n");
      const doc = parseTape(source, "fuzz.tape");
      const again = parseTape(printTape(doc), "fuzz.tape");
      expect(strip(again.statements)).toEqual(strip(doc.statements));
    }
  });
});
