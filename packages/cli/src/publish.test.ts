import { access, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const exec = promisify(execFile);

describe("npm package layout", () => {
  it("prepack copies the root README and LICENSE beside the CLI", async () => {
    const readme = path.resolve("packages/cli/README.md");
    const license = path.resolve("packages/cli/LICENSE");
    await rm(readme, { force: true });
    await rm(license, { force: true });
    await exec("node", ["packages/cli/scripts/prepack.mjs"]);
    const copied = await readFile(readme, "utf8");
    expect(copied).toContain("https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/hero-demo.gif");
    expect(copied).toContain("https://raw.githubusercontent.com/JehadurRE/rolltape/main/assets/hero-demo.png");
    expect(await readFile(license, "utf8")).toContain("MIT License");
    await rm(readme);
    await rm(license);
    await expect(access(readme)).rejects.toThrow();
  });
});
