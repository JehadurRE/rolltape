import { mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { checkFile, isCliEntrypoint, runCli } from "./cli.js";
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
    expect(await runCli(["mcp", "--help"])).toBe(0);
  });

  it("rejects a non-numeric record viewport before launching a browser", async () => {
    expect(await runCli(["record", "https://example.com", "-o", "x.tape", "--width", "wide"])).toBe(1);
    expect(await runCli(["record", "https://example.com", "-o", "x.tape", "--height", "50"])).toBe(1);
  });

  it("treats a symlinked argv path as this file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-entry-"));
    const target = path.join(dir, "cli.js");
    const link = path.join(dir, "rolltape");
    await writeFile(target, "#!/usr/bin/env node\n");
    await symlink(target, link);
    const moduleUrl = pathToFileURL(target).href;
    expect(isCliEntrypoint(link, moduleUrl)).toBe(true);
    expect(isCliEntrypoint(target, moduleUrl)).toBe(true);
    expect(isCliEntrypoint(path.join(dir, "other.js"), moduleUrl)).toBe(false);
    expect(isCliEntrypoint(undefined, moduleUrl)).toBe(false);
  });
  it("confines tape file paths by default and honours --allow-outside-paths on check", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rolltape-cli-confine-"));
    const dir = path.join(root, "tape");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(root, "outside.txt"), "outside");
    const file = path.join(dir, "demo.tape");
    await writeFile(file, 'Goto https://example.com\nUpload "#file-input" ../outside.txt\n');

    await expect(checkFile(file)).rejects.toThrow(/Upload file path escapes the tape directory/);
    expect(await runCli(["check", file])).toBe(1);
    await expect(checkFile(file, { allowOutsidePaths: true })).resolves.toContain("statements");
    expect(await runCli(["check", file, "--allow-outside-paths"])).toBe(0);
  });
});
