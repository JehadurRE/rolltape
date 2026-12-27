import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { checkFile, runCli } from "./cli.js";
import { TEMPLATE_NAMES, TEMPLATES } from "./template.js";

const examplesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../examples");

describe("init templates", () => {
  it.each(TEMPLATE_NAMES)("init --template %s writes a tape that passes check", async (name) => {
    const dir = await mkdtemp(path.join(tmpdir(), `rolltape-init-${name}-`));
    const file = path.join(dir, "demo.tape");
    expect(await runCli(["init", "--template", name, "-o", file])).toBe(0);
    expect(await readFile(file, "utf8")).toBe(TEMPLATES[name]);
    await expect(checkFile(file)).resolves.toContain("statements");
    // Refuses overwrite without --force, for every template.
    expect(await runCli(["init", "--template", name, "-o", file])).toBe(1);
    expect(await runCli(["init", "--template", name, "-o", file, "--force"])).toBe(0);
  });

  it("rejects an unknown template", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-init-bad-"));
    expect(await runCli(["init", "--template", "nope", "-o", path.join(dir, "demo.tape")])).toBe(1);
  });

  it("upload template writes its fixture beside the tape", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-init-upload-"));
    expect(await runCli(["init", "--template", "upload", "-o", path.join(dir, "demo.tape")])).toBe(0);
    expect(await readFile(path.join(dir, "sample.txt"), "utf8")).toContain("rolltape");
  });

  it.each(TEMPLATE_NAMES)("examples/%s.tape matches the template and validates", async (name) => {
    const file = path.join(examplesDir, `${name}.tape`);
    const source = await readFile(file, "utf8");
    expect(source).toBe(TEMPLATES[name]);
    expect(() => validateTape(parseTape(source, file))).not.toThrow();
    await expect(checkFile(file)).resolves.toContain("statements");
  });
});
