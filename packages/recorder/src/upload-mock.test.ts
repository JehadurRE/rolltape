import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseTape, validateTape } from "@rolltape/core";
import { CACHE_VERSION, recordingCacheKey } from "./cache.js";
import { assertTapeFiles } from "./record.js";
import { expectedStateCount, simulateTimeline } from "./simulate.js";

async function tapeDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "rolltape-upload-mock-"));
  await writeFile(path.join(dir, "sample.txt"), "hello");
  await writeFile(path.join(dir, "convert.json"), '{"converted":"one"}');
  await writeFile(path.join(dir, "session.har"), '{"log":{"entries":[]}}');
  return dir;
}

function compile(dir: string, extra = "") {
  return validateTape(
    parseTape(
      `
Mock POST "**/api/convert/**" 200 convert.json
MockHar session.har
Goto https://example.com
Upload "#file-input" sample.txt
Caption "Done" 1s
${extra}
`,
      path.join(dir, "demo.tape"),
    ),
  );
}

describe("upload and mock capture planning", () => {
  it("captures one state for Upload and none for Mock/MockHar", async () => {
    const dir = await tapeDir();
    const config = compile(dir);
    // Goto + Upload; mocks capture nothing.
    expect(expectedStateCount(config.actions)).toBe(2);
    const timeline = simulateTimeline({
      config,
      boxes: {},
      states: ["before.png", "after.png"],
      title: "Example",
    });
    expect(timeline.frames.map((frame) => frame.file)).toEqual(["before.png", "after.png"]);
    expect(timeline.captions[0]?.text).toBe("Done");
    expect(timeline.durationMs).toBeGreaterThan(1400);
  });

  it("keys the cache on upload, fixture, and HAR contents", async () => {
    const dir = await tapeDir();
    const base = recordingCacheKey(compile(dir));
    expect(CACHE_VERSION).toBe(2);

    await writeFile(path.join(dir, "convert.json"), '{"converted":"two"}');
    expect(recordingCacheKey(compile(dir))).not.toBe(base);

    await writeFile(path.join(dir, "convert.json"), '{"converted":"one"}');
    expect(recordingCacheKey(compile(dir))).toBe(base);

    await writeFile(path.join(dir, "sample.txt"), "changed");
    expect(recordingCacheKey(compile(dir))).not.toBe(base);
    await writeFile(path.join(dir, "sample.txt"), "hello");

    await writeFile(path.join(dir, "session.har"), '{"log":{"entries":[1]}}');
    expect(recordingCacheKey(compile(dir))).not.toBe(base);
  });

  it("does not bust the capture cache for Set Font, Aspect, or Quality", async () => {
    const dir = await tapeDir();
    const base = recordingCacheKey(compile(dir));
    const styled = validateTape(
      parseTape(
        `
Set Font fonts/Display.ttf
Set Aspect 9:16
Set Aspects 16:9
Set Quality high
Set WebmCodec av1
Set WebpQuality 40
Set MaxSize 1MB
Mock POST "**/api/convert/**" 200 convert.json
MockHar session.har
Goto https://example.com
Upload "#file-input" sample.txt
Caption "Done" 1s
`,
        path.join(dir, "demo.tape"),
      ),
    );
    expect(recordingCacheKey(styled)).toBe(base);
  });

  it("reports missing upload and fixture files at their tape position", async () => {
    const dir = await tapeDir();
    const missingUpload = validateTape(
      parseTape('Goto https://example.com\nUpload "#file-input" nope.docx\n', path.join(dir, "demo.tape")),
    );
    await expect(assertTapeFiles(missingUpload)).rejects.toThrow(/Upload file not found: nope\.docx/);
    try {
      await assertTapeFiles(missingUpload);
    } catch (error) {
      expect((error as { line: number }).line).toBe(2);
    }

    const missingFixture = validateTape(
      parseTape('Mock GET "**/api/me" 200 fixtures/me.json\nGoto https://example.com\n', path.join(dir, "demo.tape")),
    );
    await expect(assertTapeFiles(missingFixture)).rejects.toThrow(/Mock fixture not found/);

    const missingFont = validateTape(
      parseTape("Set Font fonts/Nope.ttf\nGoto https://example.com\n", path.join(dir, "demo.tape")),
    );
    await expect(assertTapeFiles(missingFont)).rejects.toThrow(/Set Font file not found/);

    await expect(assertTapeFiles(compile(dir))).resolves.toBeUndefined();
  });
});
