import { describe, expect, it } from "vitest";
import {
  formatFromFile,
  isFontFile,
  overrideFormats,
  parseTape,
  printTape,
  suffixOutputs,
  tapeFileRefs,
  validateTape,
} from "./index.js";

function compile(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("v0.4.0 settings", () => {
  it("defaults quality, codec, aspect, and webp quality", () => {
    const config = compile("Goto https://example.com\n");
    expect(config.quality).toBe("standard");
    expect(config.webmCodec).toBe("vp9");
    expect(config.webpQuality).toBe(78);
    expect(config.aspect).toBe("native");
    expect(config.aspects).toEqual([]);
    expect(config.font).toBeUndefined();
    expect(config.maxGifSize).toBe(4 * 1024 * 1024);
  });

  it("parses Quality, WebmCodec, WebpQuality, Aspect, Aspects, Font, MaxSize", () => {
    const config = compile(`
Set Quality high
Set WebmCodec av1
Set WebpQuality 82
Set MaxSize 2MB
Set Aspect 9:16
Set Aspects 16:9,1:1, 4:3
Set Font fonts/Display.ttf
Goto https://example.com
`);
    expect(config.quality).toBe("high");
    expect(config.webmCodec).toBe("av1");
    expect(config.webpQuality).toBe(82);
    expect(config.maxGifSize).toBe(2 * 1024 * 1024);
    expect(config.aspect).toBe("9:16");
    expect(config.aspects).toEqual(["16:9", "1:1", "4:3"]);
    expect(config.font).toBe("fonts/Display.ttf");
    expect(config.fontLoc?.line).toBe(8);
  });

  it("treats MaxSize and MaxGifSize as the same budget, last one wins", () => {
    expect(compile("Set MaxGifSize 1MB\nSet MaxSize 3MB\nGoto https://example.com\n").maxGifSize).toBe(
      3 * 1024 * 1024,
    );
    expect(compile("Set MaxSize 3MB\nSet MaxGifSize 1MB\nGoto https://example.com\n").maxGifSize).toBe(
      1 * 1024 * 1024,
    );
  });

  it("accepts 16x9 spelling and installed font families with spaces", () => {
    const config = compile("Set Aspect 16x9\nSet Font Noto Serif Bengali\nGoto https://example.com\n");
    expect(config.aspect).toBe("16:9");
    expect(config.font).toBe("Noto Serif Bengali");
    expect(isFontFile(config.font!)).toBe(false);
    expect(isFontFile("fonts/Display.woff2")).toBe(true);
  });

  it("rejects bad setting values with the legal values named", () => {
    expect(() => compile("Set Quality ultra\nGoto https://example.com\n")).toThrow(/Quality must be/);
    expect(() => compile("Set WebmCodec vp8\nGoto https://example.com\n")).toThrow(/WebmCodec must be/);
    expect(() => compile("Set WebpQuality 101\nGoto https://example.com\n")).toThrow(/WebpQuality/);
    expect(() => compile("Set WebpQuality -1\nGoto https://example.com\n")).toThrow(/WebpQuality/);
    expect(() => compile("Set Aspect 21:9\nGoto https://example.com\n")).toThrow(/Aspect must be/);
    expect(() => compile("Set Aspects native\nGoto https://example.com\n")).toThrow(/Aspects entry/);
    expect(() => compile("Set Aspects 16:9,wide\nGoto https://example.com\n")).toThrow(/Aspects entry 'wide'/);
    expect(() => compile("Set MaxSize 3\nGoto https://example.com\n")).toThrow(/MaxSize must look like/);
  });

  it("dedupes Aspects entries", () => {
    expect(compile("Set Aspects 1:1,1:1,9:16\nGoto https://example.com\n").aspects).toEqual(["1:1", "9:16"]);
  });

  it("allows Set Fps 60", () => {
    expect(compile("Set Fps 60\nGoto https://example.com\n").fps).toBe(60);
    expect(() => compile("Set Fps 61\nGoto https://example.com\n")).toThrow(/Fps/);
  });
});

describe("v0.4.0 outputs", () => {
  it("recognises apng, srt, and vtt outputs", () => {
    const config = compile("Output demo.apng demo.srt demo.vtt demo.mp4\nGoto https://example.com\n");
    expect(config.outputs.map((output) => output.format)).toEqual(["apng", "srt", "vtt", "mp4"]);
    expect(formatFromFile("demo.APNG")).toBe("apng");
    expect(formatFromFile("demo.mov")).toBeNull();
    expect(() => compile("Output demo.mov\nGoto https://example.com\n")).toThrow(/\.apng, \.srt, \.vtt, or \.html/);
  });

  it("extends --format override to the new formats", () => {
    const config = compile("Output demo.gif\nGoto https://example.com\n");
    const overridden = overrideFormats(config, "mp4,apng,srt,vtt");
    expect(overridden.outputs.map((output) => output.file)).toEqual([
      "demo.mp4",
      "demo.apng",
      "demo.srt",
      "demo.vtt",
    ]);
    expect(() => overrideFormats(config, "mov")).toThrow(/apng, srt, vtt, or html/);
    // Variant suffixes apply to sidecars exactly like visual outputs.
    const suffixed = suffixOutputs(
      compile("Output demo.mp4 demo.srt demo.vtt\nGoto https://example.com\n"),
      "dark-bn",
    );
    expect(suffixed.outputs.map((output) => output.file)).toEqual([
      "demo-dark-bn.mp4",
      "demo-dark-bn.srt",
      "demo-dark-bn.vtt",
    ]);
  });
});

describe("Upload, Mock, and MockHar", () => {
  const tape = `
Output demo.gif demo.srt
Set Font fonts/Display.ttf
Mock POST "**/api/convert/**" 200 fixtures/convert.json delay=250ms
Mock GET "**/api/me" 200 "{\\"ok\\":true}"
Mock * "**/analytics/**" 204
MockHar fixtures/session.har
Goto https://example.com
Upload "#file-input" demo/sample.docx "demo/my notes.txt"
Caption "Done" 1s
`;

  it("parses and validates every new command", () => {
    const config = compile(tape);
    const kinds = config.actions.map((action) => action.kind);
    expect(kinds).toEqual(["mock", "mock", "mock", "mockHar", "goto", "upload", "caption"]);
    expect(config.actions[0]).toMatchObject({
      kind: "mock",
      method: "POST",
      pattern: "**/api/convert/**",
      status: 200,
      body: { kind: "file", file: "fixtures/convert.json" },
      delayMs: 250,
    });
    expect(config.actions[1]).toMatchObject({ body: { kind: "inline", json: '{"ok":true}' } });
    expect(config.actions[2]).toMatchObject({ method: "*", status: 204, delayMs: 0 });
    expect(config.actions[3]).toMatchObject({ kind: "mockHar", file: "fixtures/session.har" });
    expect(config.actions[5]).toMatchObject({
      kind: "upload",
      target: "#file-input",
      files: ["demo/sample.docx", "demo/my notes.txt"],
    });
  });

  it("lists tape-relative file references with positions", () => {
    const refs = tapeFileRefs(compile(tape));
    expect(refs.map((ref) => `${ref.kind}:${ref.file}`)).toEqual([
      "mock:fixtures/convert.json",
      "mockHar:fixtures/session.har",
      "upload:demo/sample.docx",
      "upload:demo/my notes.txt",
      "font:fonts/Display.ttf",
    ]);
    expect(refs[0]?.loc.line).toBe(4);
  });

  it("round-trips through the printer", () => {
    const doc = parseTape(tape, "demo.tape");
    const printed = printTape(doc);
    expect(printed).toContain('Mock POST "**/api/convert/**" 200 fixtures/convert.json delay=250ms');
    expect(printed).toContain('Mock * "**/analytics/**" 204');
    expect(printed).toContain("MockHar fixtures/session.har");
    expect(printed).toContain('Upload "#file-input" demo/sample.docx "demo/my notes.txt"');
    const again = parseTape(printed, "demo.tape");
    const strip = (statements: { loc: unknown }[]) =>
      statements.map((statement) => {
        const { loc: _loc, ...rest } = statement;
        return rest;
      });
    expect(strip(again.statements)).toEqual(strip(doc.statements));
  });

  it("rejects malformed Upload, Mock, and MockHar lines", () => {
    expect(() => parseTape('Upload "#file-input"\n', "demo.tape")).toThrow(/Upload needs a target/);
    expect(() => parseTape("Upload\n", "demo.tape")).toThrow(/Upload needs/);
    expect(() => parseTape('Mock FETCH "**/api/**" 200\n', "demo.tape")).toThrow(/Mock method must be/);
    expect(() => parseTape('Mock GET "**/api/**"\n', "demo.tape")).toThrow(/Mock needs a method/);
    expect(() => parseTape('Mock GET "**/api/**" soon\n', "demo.tape")).toThrow(/Mock status must be/);
    expect(() => parseTape("MockHar\n", "demo.tape")).toThrow(/MockHar needs one HAR file/);
    expect(() => parseTape("MockHar a.har b.har\n", "demo.tape")).toThrow(/MockHar needs one HAR file/);
    expect(() => parseTape('Mock GET "**/a" 200 x.json y.json\n', "demo.tape")).toThrow(/extra arguments/);
  });

  it("validates Mock status, delay, and inline JSON", () => {
    expect(() => compile('Mock GET "**/a" 99\nGoto https://example.com\n')).toThrow(/between 100 and 599/);
    expect(() => compile('Mock GET "**/a" 600\nGoto https://example.com\n')).toThrow(/between 100 and 599/);
    expect(() => compile('Mock GET "**/a" 200 delay=31s\nGoto https://example.com\n')).toThrow(/Mock delay/);
    expect(() => compile('Mock GET "**/a" 200 "{not json}"\nGoto https://example.com\n')).toThrow(/valid JSON/);
  });
});
