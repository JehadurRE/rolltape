import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkFile, runCli } from "./cli.js";
import { STARTER_TAPE } from "./template.js";

describe("cli", () => {
  it("checks a valid tape and rejects a broken one", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-cli-"));
    const file = path.join(dir, "demo.tape");
    await runCli(["init", "-o", file]);
    const summary = await checkFile(file);
    expect(summary).toContain("1280×800");
    expect(await readFile(file, "utf8")).toBe(STARTER_TAPE);
    const bad = path.join(dir, "bad.tape");
    await runCli(["init", "-o", bad, "--force"]);
    const { writeFile } = await import("node:fs/promises");
    await writeFile(bad, "Set Theme neon\n");
    expect(await runCli(["check", bad])).toBe(1);
    expect(await runCli(["check", file])).toBe(0);
  });

  it("refuses to overwrite init without --force", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-init-"));
    const file = path.join(dir, "demo.tape");
    expect(await runCli(["init", "-o", file])).toBe(0);
    expect(await runCli(["init", "-o", file])).toBe(1);
  });

  it("prints help without exiting the process", async () => {
    expect(await runCli(["--help"])).toBe(0);
    expect(await runCli(["record", "--help"])).toBe(0);
  });
});
