import { describe, expect, it } from "vitest";
import { formatFromFile, overrideFormats, parseTape, printTape, validateTape } from "./index.js";

function compile(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("v0.6.0 html output", () => {
  it("recognises .html as a first-class output format", () => {
    const config = compile("Output demo.mp4 demo.html\nGoto https://example.com\n");
    expect(config.outputs.map((output) => output.format)).toEqual(["mp4", "html"]);
    expect(formatFromFile("demo.HTML")).toBe("html");
    expect(printTape(parseTape("Output demo.html\nGoto https://example.com\n", "demo.tape"))).toContain(
      "Output demo.html",
    );
  });

  it("extends --format override to html", () => {
    const config = compile("Output demo.gif\nGoto https://example.com\n");
    expect(overrideFormats(config, "mp4,html").outputs.map((output) => output.file)).toEqual([
      "demo.mp4",
      "demo.html",
    ]);
  });
});
