import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTape, tapeFileRefs, validateTape } from "@rolltape/core";

describe("v0.4.0 examples", () => {
  it.each([
    ["examples/upload/upload.tape", ["upload", "caption"]],
    ["examples/mock/mock.tape", ["mock", "mock", "goto", "click"]],
    ["examples/formats/formats.tape", ["goto", "caption"]],
  ])("%s parses, validates, and its file references exist", async (file, kinds) => {
    const absolute = path.resolve(file);
    const config = validateTape(parseTape(await readFile(absolute, "utf8"), absolute));
    for (const kind of kinds) {
      expect(config.actions.some((action) => action.kind === kind)).toBe(true);
    }
    for (const ref of tapeFileRefs(config)) {
      await expect(access(path.resolve(path.dirname(absolute), ref.file))).resolves.toBeUndefined();
    }
  });

  it("formats example covers the new outputs and settings", async () => {
    const absolute = path.resolve("examples/formats/formats.tape");
    const config = validateTape(parseTape(await readFile(absolute, "utf8"), absolute));
    expect(config.outputs.map((output) => output.format)).toEqual([
      "gif",
      "mp4",
      "webm",
      "apng",
      "png",
      "srt",
      "vtt",
    ]);
    expect(config.aspect).toBe("16:9");
    expect(config.aspects).toEqual(["9:16"]);
    expect(config.quality).toBe("high");
  });
});
