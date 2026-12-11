import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expandVariants, parseTape, validateTape } from "@rolltape/core";
import { describe, expect, it } from "vitest";
import { generateTape, initTape } from "./init.js";

function compile(source: string) {
  return validateTape(parseTape(source, "demo.tape"));
}

describe("generateTape", () => {
  it("tailors a valid tape from a url and a goal", () => {
    const tape = generateTape({
      url: "http://localhost:3000/signup",
      goal: 'Open signup, click "New project", type "Acme" into "#name", press Enter, and scroll down 400',
    });
    const config = compile(tape);
    expect(tape).toContain("Goto http://localhost:3000/signup");
    expect(tape).toContain('Click "New project"');
    expect(tape).toContain('Type "#name" "Acme" 40ms');
    expect(tape).toContain("Key Enter");
    expect(tape).toContain("Scroll down 400");
    expect(config.actions.some((action) => action.kind === "caption")).toBe(true);
    expect(tape.startsWith("Output open-signup")).toBe(true);
  });

  it("expands a light/dark and locale matrix", () => {
    const tape = generateTape({
      url: "https://example.com",
      matrix: "theme=light,dark locale=en,bn",
      theme: "dark",
    });
    expect(tape).not.toContain("Set Theme");
    const variants = expandVariants(compile(tape));
    expect(variants.map((item) => item.id).sort()).toEqual(["dark-bn", "dark-en", "light-bn", "light-en"]);
    const url = variants.find((item) => item.id === "light-bn")?.config.actions[0];
    expect(url && url.kind === "goto" ? url.url : "").toContain("rt.locale=bn");
  });

  it("rejects a bad url or viewport", () => {
    expect(() => generateTape({ url: "localhost:3000" })).toThrow(/http/);
    expect(() => generateTape({ url: "http://localhost:3000", viewport: "big" })).toThrow(/1280x800/);
  });

  it("writes a file and refuses to overwrite it", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-init-"));
    const out = path.join(dir, "demo.tape");
    const first = await initTape({ url: "http://127.0.0.1:4174", goal: "Show the launch", out, cwd: dir });
    expect(first.wrote).toBe(true);
    expect(await readFile(out, "utf8")).toBe(first.tape);
    await expect(initTape({ url: "http://127.0.0.1:4174", out, cwd: dir })).rejects.toThrow(/force/);
    const again = await initTape({ url: "http://127.0.0.1:4174", out, cwd: dir, force: true, locale: "bn" });
    expect(again.tape).toContain("Set Locale bn");
  });
});
