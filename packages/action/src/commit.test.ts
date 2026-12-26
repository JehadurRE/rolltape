import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { commitEligibility, commitRenders } from "./commit.js";
import { parseActionInputs } from "./inputs.js";

describe("commit eligibility", () => {
  it("is off by default and only runs on push to main or release branches", () => {
    expect(parseActionInputs({}, "/work").commit).toBe(false);
    expect(parseActionInputs({ commit: "true" }, "/work").commit).toBe(true);
    expect(commitEligibility(false, { eventName: "push", ref: "refs/heads/main" }).eligible).toBe(false);
    expect(commitEligibility(true, { eventName: "pull_request", ref: "refs/heads/main" }).eligible).toBe(false);
    expect(commitEligibility(true, { eventName: "push", ref: "refs/heads/feature/x" }).eligible).toBe(false);
    expect(commitEligibility(true, { eventName: "push", ref: "refs/tags/v1" }).eligible).toBe(false);
    expect(commitEligibility(true, { eventName: "push", ref: "refs/heads/main" })).toMatchObject({
      eligible: true,
      branch: "main",
    });
    expect(commitEligibility(true, { eventName: "push", ref: "refs/heads/release" }).branch).toBe("release");
    expect(commitEligibility(true, { eventName: "push", ref: "refs/heads/release/0.3" }).branch).toBe("release/0.3");
    expect(
      commitEligibility(true, { eventName: "push", ref: "refs/heads/main", actor: "github-actions[bot]" }).eligible,
    ).toBe(false);
  });
});

describe("commitRenders", () => {
  async function fixture() {
    const workspace = await mkdtemp(path.join(tmpdir(), "rolltape-commit-"));
    await mkdir(path.join(workspace, "assets"), { recursive: true });
    await mkdir(path.join(workspace, "out"), { recursive: true });
    const declared = path.join(workspace, "assets", "demo.gif");
    const rendered = path.join(workspace, "out", "demo.gif");
    await writeFile(declared, "old");
    await writeFile(rendered, "new");
    return { workspace, declared, rendered };
  }

  it("copies changed renders to declared paths and pushes without force", async () => {
    const { workspace, declared, rendered } = await fixture();
    const calls: string[][] = [];
    const result = await commitRenders({
      workspace,
      enabled: true,
      message: "chore: update rolltape renders [skip ci]",
      context: { eventName: "push", ref: "refs/heads/main", actor: "JehadurRE" },
      candidates: [{ rendered, declared }],
      git: async (args) => {
        calls.push(args);
        if (args[0] === "diff") return "assets/demo.gif\n";
        if (args[0] === "rev-parse") return "abc1234deadbeef\n";
        return "";
      },
    });
    expect(await readFile(declared, "utf8")).toBe("new");
    expect(result).toMatchObject({ committed: true, branch: "main", files: ["assets/demo.gif"] });
    expect(calls).toContainEqual(["add", "--", "assets/demo.gif"]);
    expect(calls).toContainEqual(["push", "origin", "HEAD:main"]);
    expect(calls.flat()).not.toContain("--force");
    expect(calls.flat().join(" ")).not.toMatch(/--force|-f\b/);
  });

  it("does nothing on a pull request, not even copying", async () => {
    const { workspace, declared, rendered } = await fixture();
    const result = await commitRenders({
      workspace,
      enabled: true,
      message: "chore",
      context: { eventName: "pull_request", ref: "refs/heads/feature" },
      candidates: [{ rendered, declared }],
      git: async () => {
        throw new Error("git must not run");
      },
    });
    expect(result.committed).toBe(false);
    expect(await readFile(declared, "utf8")).toBe("old");
  });

  it("skips the commit when renders are unchanged", async () => {
    const { workspace, declared, rendered } = await fixture();
    await writeFile(rendered, "old");
    const result = await commitRenders({
      workspace,
      enabled: true,
      message: "chore",
      context: { eventName: "push", ref: "refs/heads/release/0.3" },
      candidates: [{ rendered, declared }],
      git: async () => {
        throw new Error("git must not run");
      },
    });
    expect(result).toMatchObject({ committed: false, files: [] });
  });

  it("refuses declared outputs outside the workspace", async () => {
    const { workspace, rendered } = await fixture();
    await expect(
      commitRenders({
        workspace,
        enabled: true,
        message: "chore",
        context: { eventName: "push", ref: "refs/heads/main" },
        candidates: [{ rendered, declared: path.join(workspace, "..", "escape.gif") }],
        git: async () => "",
      }),
    ).rejects.toThrow(/outside the workspace/);
  });
});
