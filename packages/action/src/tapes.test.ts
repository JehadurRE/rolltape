import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { expandTapePatterns, globToRegExp } from "./tapes.js";

describe("tape discovery", () => {
  it("matches nested globs and ignores node_modules", () => {
    expect(globToRegExp("**/*.tape").test("examples/variants/launch.tape")).toBe(true);
    expect(globToRegExp("**/*.tape").test("launch.tape")).toBe(true);
    expect(globToRegExp("*.tape").test("examples/launch.tape")).toBe(false);
    expect(globToRegExp("examples/**/*.tape").test("examples/variants/launch.tape")).toBe(true);
  });

  it("expands a directory and a literal path", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "rolltape-tapes-"));
    await mkdir(path.join(root, "examples", "variants"), { recursive: true });
    await mkdir(path.join(root, "node_modules", "pkg"), { recursive: true });
    await writeFile(path.join(root, "demo.tape"), "Goto http://localhost:3000\n");
    await writeFile(path.join(root, "examples", "variants", "launch.tape"), "Goto http://localhost:3000\n");
    await writeFile(path.join(root, "node_modules", "pkg", "hidden.tape"), "Goto http://localhost:3000\n");
    const found = await expandTapePatterns(["**/*.tape"], root);
    expect(found.map((file) => path.relative(root, file).split(path.sep).join("/")).sort()).toEqual([
      "demo.tape",
      "examples/variants/launch.tape",
    ]);
    await expect(expandTapePatterns(["missing.tape"], root)).rejects.toThrow(/Tape not found/);
    await expect(expandTapePatterns(["none/**/*.tape"], root)).rejects.toThrow(/matched/);
  });
});
