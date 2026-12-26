import { describe, expect, it } from "vitest";
import { parseTape, printTape, validateTape } from "./index.js";

function compile(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("Scale, Highlight, and Drag", () => {
  it("defaults Scale to 2 and accepts 1 and 3", () => {
    expect(compile("Goto https://example.com\n").scale).toBe(2);
    expect(compile("Set Scale 1\nGoto https://example.com\n").scale).toBe(1);
    expect(compile("Set Scale 3\nGoto https://example.com\n").scale).toBe(3);
  });

  it("rejects Scale outside 1-3 and non-integers", () => {
    for (const value of ["0", "4", "1.5", "retina"]) {
      expect(() => compile(`Set Scale ${value}\nGoto https://example.com\n`)).toThrow(/Scale must be 1, 2, or 3/);
    }
  });

  it("parses Highlight and Drag with default and explicit durations", () => {
    const config = compile(`
Goto https://example.com
Highlight "#chart"
Highlight "Save" 800ms
Drag "#card" "#done"
Drag "Card" "Done" 1.2s
`);
    expect(config.actions[1]).toMatchObject({ kind: "highlight", target: "#chart", durationMs: 1600 });
    expect(config.actions[2]).toMatchObject({ kind: "highlight", target: "Save", durationMs: 800 });
    expect(config.actions[3]).toMatchObject({ kind: "drag", from: "#card", to: "#done", durationMs: 900 });
    expect(config.actions[4]).toMatchObject({ kind: "drag", from: "Card", to: "Done", durationMs: 1200 });
  });

  it("round-trips Highlight and Drag through the printer", () => {
    const doc = parseTape('Set Scale 3\nGoto https://example.com\nHighlight "#chart" 1.6s\nDrag "#a" "#b" 900ms\n', "demo.tape");
    const printed = printTape(doc);
    expect(printed).toContain('Highlight "#chart" 1600ms');
    expect(printed).toContain('Drag "#a" "#b" 900ms');
    const again = parseTape(printed, "demo.tape");
    expect(again.statements.map((s) => s.type)).toEqual(doc.statements.map((s) => s.type));
  });

  it("rejects malformed Highlight and Drag lines", () => {
    expect(() => parseTape("Highlight\n", "demo.tape")).toThrow(/Highlight needs a target/);
    expect(() => parseTape('Highlight "#chart" soon\n', "demo.tape")).toThrow(/Highlight duration/);
    expect(() => parseTape('Drag "#card"\n', "demo.tape")).toThrow(/Drag needs a source and a target/);
    expect(() => parseTape('Drag "#a" "#b" later\n', "demo.tape")).toThrow(/Drag duration/);
    expect(() => compile('Goto https://example.com\nDrag "#a" "#b" 10ms\n')).toThrow(/Drag duration must be between/);
    expect(() => compile('Goto https://example.com\nHighlight "#a" 31s\n')).toThrow(/Highlight duration must be between/);
  });
});
