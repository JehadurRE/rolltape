import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { COMMENT_MARKER } from "./comment.js";
import { parseActionInputs } from "./inputs.js";
import { runAction, type ActionOutput } from "./run.js";

const require = createRequire(import.meta.url);
const { PNG } = require("pngjs") as {
  PNG: {
    new (options: { width: number; height: number }): { data: Buffer };
    sync: { write(png: { data: Buffer }): Buffer };
  };
};

function solid(color: [number, number, number]): Buffer {
  const png = new PNG({ width: 8, height: 8 });
  for (let index = 0; index < 64; index++) {
    png.data[index * 4] = color[0];
    png.data[index * 4 + 1] = color[1];
    png.data[index * 4 + 2] = color[2];
    png.data[index * 4 + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe("action run", () => {
  it("writes a manifest and an idempotent comment when the render changes", async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), "rolltape-run-"));
    const tape = path.join(workspace, "demo.tape");
    await writeFile(tape, "Output demo.png\nGoto http://127.0.0.1:9\n");
    await writeFile(path.join(workspace, "demo.png"), solid([255, 0, 0]));
    const outDir = path.join(workspace, "out");
    const rendered = path.join(outDir, "demo.png");
    const config = parseActionInputs({ "out-dir": "out", comment: "true", upload: "false" }, workspace);
    const comments: string[] = [];
    const result = await runAction({
      config,
      tapes: [tape],
      render: async () => {
        const { mkdir } = await import("node:fs/promises");
        await mkdir(outDir, { recursive: true });
        await writeFile(rendered, solid([0, 0, 255]));
        const output: ActionOutput = {
          file: rendered,
          format: "png",
          bytes: 10,
          frames: 8,
          fps: 8,
          width: 960,
          height: 600,
          durationMs: 1500,
          variant: "default",
        };
        return { outputs: [output] };
      },
      upsertComment: async (body) => {
        comments.push(body);
        return "created";
      },
    });
    expect(result.failures).toEqual([]);
    expect(comments).toHaveLength(1);
    expect(comments[0]?.startsWith(COMMENT_MARKER)).toBe(true);
    expect(comments[0]).toContain("### Before and after");
    expect(comments[0]).toContain("changed");
    // upload: false, so the comment must not link a nonexistent artifact.
    expect(comments[0]).not.toContain("artifact](");
    const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
      version: number;
      outputs: Array<{ file: string; sha256: string; frames: number; durationMs: number; diff: { method: string; status: string } }>;
    };
    expect(manifest.version).toBe(1);
    expect(manifest.outputs[0]).toMatchObject({ file: "demo.png", frames: 8, durationMs: 1500, diff: { status: "changed", method: "pixels" } });
    expect(manifest.outputs[0]?.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("skips committing renders when a tape failed, so no stale render is committed", async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), "rolltape-run-"));
    const tape = path.join(workspace, "demo.tape");
    await writeFile(tape, "Output demo.png\nGoto http://127.0.0.1:9\n");
    const config = parseActionInputs({ "out-dir": "out", commit: "true", comment: "false", upload: "false" }, workspace);
    const gitCalls: string[][] = [];
    const logs: string[] = [];
    const result = await runAction({
      config,
      tapes: [tape],
      render: async () => {
        throw new Error("render exploded");
      },
      commitContext: { eventName: "push", ref: "refs/heads/main", actor: "someone" },
      git: async (args) => {
        gitCalls.push(args);
        return "";
      },
      log: (message) => logs.push(message),
    });
    expect(result.failures).toHaveLength(1);
    expect(result.commit).toBeUndefined();
    expect(gitCalls).toEqual([]);
    expect(logs.some((line) => line.includes("skipping commit of renders"))).toBe(true);
  });
});
