import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { RenderSummary } from "./render.js";
import { watchTape } from "./watch.js";

function summary(file: string): RenderSummary {
  return {
    outputs: [
      {
        file,
        format: "png",
        bytes: 10,
        variant: "default",
        frames: 1,
        fps: 8,
        width: 100,
        height: 80,
        durationMs: 500,
      },
    ],
    fromCache: [false],
    encodedFromCache: [false],
    variants: ["default"],
  };
}

async function until(check: () => boolean, timeoutMs = 8000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out waiting for watch render");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("watch", () => {
  it("renders on start, re-renders on tape change, and serves the latest output", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-watch-"));
    const tape = path.join(dir, "demo.tape");
    const output = path.join(dir, "demo.png");
    await writeFile(tape, "Goto https://example.com\n");
    await writeFile(output, "fake-png-bytes");

    let renders = 0;
    const handle = await watchTape({
      file: tape,
      previewPort: 0,
      debounceMs: 60,
      render: async () => {
        renders += 1;
        return summary(output);
      },
    });
    try {
      await handle.ready;
      expect(renders).toBe(1);
      expect(handle.previewUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);

      const page = await (await fetch(handle.previewUrl!)).text();
      expect(page).toContain("demo.png");
      const file = await (await fetch(new URL("/file/0", handle.previewUrl))).text();
      expect(file).toBe("fake-png-bytes");
      const version = (await (await fetch(new URL("/version", handle.previewUrl))).json()) as { version: number };
      expect(version.version).toBe(1);

      await writeFile(tape, "Goto https://example.com\nCaption \"Edited\" 1s\n");
      await until(() => renders >= 2);
      const next = (await (await fetch(new URL("/version", handle.previewUrl))).json()) as { version: number };
      expect(next.version).toBe(2);
    } finally {
      await handle.close();
    }
  });

  it("keeps watching after a failed render", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-watch-err-"));
    const tape = path.join(dir, "demo.tape");
    await writeFile(tape, "Goto https://example.com\n");
    let renders = 0;
    const errors: string[] = [];
    const handle = await watchTape({
      file: tape,
      debounceMs: 60,
      render: async () => {
        renders += 1;
        if (renders === 1) throw new Error("broken tape");
        return summary(path.join(dir, "demo.png"));
      },
      onError: (error) => errors.push(error instanceof Error ? error.message : String(error)),
    });
    try {
      await handle.ready;
      expect(errors).toEqual(["broken tape"]);
      await writeFile(tape, "Goto https://example.com\nSleep 100ms\n");
      await until(() => renders >= 2);
    } finally {
      await handle.close();
    }
  });
});
