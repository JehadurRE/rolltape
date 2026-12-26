import { existsSync } from "node:fs";
import path from "node:path";
import { GlobalFonts, createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { bundledFontDirs, ensureFonts } from "./fonts.js";

const BANGLA = "আমার সোনার বাংলা — কর্মকর্তার শিক্ষা";

function width(font: string, text: string): number {
  const ctx = createCanvas(10, 10).getContext("2d");
  ctx.font = font;
  return ctx.measureText(text).width;
}

describe("caption font fallback", () => {
  it("returns a stack with Bengali and other script fallbacks, not a lone family", () => {
    const stack = ensureFonts();
    expect(stack).toContain('"Rolltape Bengali"');
    expect(stack).toContain('"Noto Sans Bengali"');
    expect(stack).toContain('"Noto Sans Devanagari"');
    expect(stack).toContain('"Noto Sans Arabic"');
    expect(stack.trimEnd().endsWith("sans-serif")).toBe(true);
  });

  it("ships the bundled Bengali faces beside the compositor", () => {
    const found = bundledFontDirs().some(
      (dir) =>
        existsSync(path.join(dir, "NotoSansBengali-Regular.ttf")) &&
        existsSync(path.join(dir, "NotoSansBengali-SemiBold.ttf")),
    );
    expect(found).toBe(true);
  });

  it("registers the bundled Bengali family", () => {
    ensureFonts();
    expect(GlobalFonts.families.some((entry) => entry.family === "Rolltape Bengali")).toBe(true);
  });

  it("measures Bangla with real glyphs instead of tofu boxes", () => {
    const stack = ensureFonts();
    const shaped = width(`600 40px ${stack}`, BANGLA);
    expect(shaped).toBeGreaterThan(0);
    // The primary Latin face alone has no Bengali glyphs: every Bangla
    // character measures as the same .notdef box, which is wider than the
    // shaped text. Only assert where that face actually registered.
    if (GlobalFonts.families.some((entry) => entry.family === "Rolltape Sans")) {
      const tofu = width('600 40px "Rolltape Sans"', BANGLA);
      expect(shaped).not.toBeCloseTo(tofu, 0);
      expect(shaped).toBeLessThan(tofu);
    }
  });

  it("keeps mixed Bangla and English in one caption measurable", () => {
    const stack = ensureFonts();
    expect(width(`600 40px ${stack}`, "Bijoy থেকে Unicode — done")).toBeGreaterThan(0);
  });
});
