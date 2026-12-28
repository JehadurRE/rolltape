import { describe, expect, it } from "vitest";
import { expandVariants, filterVariants, formatTapeIssues, parseTape, TapeValidationError, validateTape } from "./index.js";

function compile(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("validator", () => {
  it("applies defaults and viewport sugar", () => {
    const config = compile(`
Goto http://localhost:3000
Set Viewport 1280x800
Set Theme both
`);
    expect(config.width).toBe(1280);
    expect(config.height).toBe(800);
    expect(config.fps).toBe(24);
    expect(config.cursor).toBe("smooth");
    expect(config.autoZoom).toBe(true);
    expect(config.windowFrame).toBe("macos");
    const variants = expandVariants(config);
    expect(variants.map((item) => item.values.theme)).toEqual(["light", "dark"]);
    // Theme variants style the frame only; the website scheme stays neutral.
    expect(variants[0]?.config.colorScheme).toBe("no-preference");
    expect(variants[1]?.config.colorScheme).toBe("no-preference");
    expect(variants[0]?.config.outputs[0]?.file).toBe("rolltape.gif");
  });

  it("expands an explicit matrix and suffixes outputs", () => {
    const config = compile(`
Output demo.gif
Set Width 800
Set Height 500
Goto https://example.com
Variant theme=light,dark locale=en,bn
`);
    const resolved = expandVariants(config);
    expect(resolved).toHaveLength(4);
    expect(resolved.map((item) => item.id).sort()).toEqual(["dark-bn", "dark-en", "light-bn", "light-en"].sort());
    const filtered = filterVariants(resolved, ["theme=dark", "locale=bn"]);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.id).toBe("dark-bn");
    expect(filtered[0]?.config.actions[0]).toMatchObject({ kind: "goto" });
    const url = filtered[0]?.config.actions[0]?.kind === "goto" ? filtered[0].config.actions[0].url : "";
    expect(url).toContain("rt.theme=dark");
    expect(url).toContain("rt.locale=bn");
  });

  it("reports every invalid option", () => {
    try {
      compile(`
Set Fps 0
Set Theme neon
Set MaxGifSize 3
Goto not-a-url
`);
      throw new Error("expected validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(TapeValidationError);
      const issues = error as TapeValidationError;
      expect(issues.issues.length).toBeGreaterThanOrEqual(4);
      expect(formatTapeIssues(issues)).toContain("Fps");
      expect(formatTapeIssues(issues)).toContain("Theme");
    }
  });

  it("requires a Goto", () => {
    expect(() => compile("Set Width 800\nSet Height 500\n")).toThrow(/Goto/);
  });

  it("normalizes key chords", () => {
    const config = compile("Goto https://example.com\nKey Cmd+K\nPress ctrl+enter\n");
    expect(config.actions[1]).toMatchObject({ kind: "key", key: "Meta+K" });
    expect(config.actions[2]).toMatchObject({ kind: "key", key: "Control+Enter" });
  });
});
