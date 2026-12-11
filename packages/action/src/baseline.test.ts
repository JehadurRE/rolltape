import path from "node:path";
import { describe, expect, it } from "vitest";
import { gitShow, repoRelative } from "./baseline.js";

describe("baselines", () => {
  it("reads a file from git and ignores paths outside the workspace", async () => {
    const root = process.cwd();
    expect(repoRelative(root, path.join(root, "README.md"))).toBe("README.md");
    expect(repoRelative(root, path.resolve(root, "..", "outside.txt"))).toBeUndefined();
    const readme = await gitShow(root, "HEAD", "README.md");
    expect(readme?.toString("utf8")).toContain("rolltape");
    expect(await gitShow(root, "HEAD", "no-such-rolltape-file.txt")).toBeUndefined();
  });
});
