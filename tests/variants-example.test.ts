import { readFile } from "node:fs/promises";
import path from "node:path";
import { expandVariants, parseTape, suffixOutputs, validateTape } from "@rolltape/core";
import { describe, expect, it } from "vitest";

describe("variants example", () => {
  it("renders light/dark and English/Bangla from one tape", async () => {
    const file = path.resolve("examples/variants/launch.tape");
    const source = await readFile(file, "utf8");
    const config = validateTape(parseTape(source, file));
    const resolved = expandVariants(config).map((item) => ({
      ...item,
      config: suffixOutputs(item.config, item.id),
    }));
    expect(resolved.map((item) => item.id).sort()).toEqual(["dark-bn", "dark-en", "light-bn", "light-en"]);
    const bangla = resolved.find((item) => item.id === "dark-bn");
    const goto = bangla?.config.actions.find((action) => action.kind === "goto");
    expect(goto && goto.kind === "goto" ? goto.url : "").toContain("rt.theme=dark");
    expect(goto && goto.kind === "goto" ? goto.url : "").toContain("rt.locale=bn");
    expect(bangla?.config.outputs[0]?.file).toContain("launch-dark-bn.png");
    expect(bangla?.config.locale).toBe("bn");
    expect(bangla?.config.colorScheme).toBe("no-preference");
  });
});
