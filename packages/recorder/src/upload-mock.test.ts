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
    expect(CACHE_VERSION).toBe(4);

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

describe("tape file path confinement", () => {
  async function layout() {
    const root = await mkdtemp(path.join(tmpdir(), "rolltape-confine-"));
    const dir = path.join(root, "tape");
    const { mkdir, symlink } = await import("node:fs/promises");
    await mkdir(path.join(dir, "fonts"), { recursive: true });
    await writeFile(path.join(dir, "sample.txt"), "hello");
    await writeFile(path.join(dir, "convert.json"), "{}");
    await writeFile(path.join(dir, "session.har"), '{"log":{"entries":[]}}');
    await writeFile(path.join(dir, "fonts", "Display.ttf"), "font-bytes");
    await writeFile(path.join(root, "outside.txt"), "outside");
    await writeFile(path.join(root, "outside.json"), "{}");
    await writeFile(path.join(root, "outside.har"), '{"log":{"entries":[]}}');
    await writeFile(path.join(root, "Outside.ttf"), "font-bytes");
    await symlink(path.join(root, "outside.txt"), path.join(dir, "linked.txt"));
    return { root, dir };
  }

  function configFor(dir: string, source: string) {
    return validateTape(parseTape(source, path.join(dir, "demo.tape")));
  }

  it("allows relative paths inside the tape directory for every directive", async () => {
    const { dir } = await layout();
    const config = configFor(
      dir,
      'Set Font fonts/Display.ttf\nMock GET "**/api/me" 200 convert.json\nMockHar session.har\nGoto https://example.com\nUpload "#file-input" sample.txt\n',
    );
    await expect(assertTapeFiles(config)).resolves.toBeUndefined();
  });

  it("rejects ../ escapes for Upload, Mock, MockHar, and Set Font", async () => {
    const { dir } = await layout();
    const cases: Array<[string, RegExp]> = [
      ['Goto https://example.com\nUpload "#file-input" ../outside.txt\n', /Upload file path escapes the tape directory/],
      ['Mock GET "**/api/me" 200 ../outside.json\nGoto https://example.com\n', /Mock fixture path escapes the tape directory/],
      ["MockHar ../outside.har\nGoto https://example.com\n", /MockHar file path escapes the tape directory/],
      ["Set Font ../Outside.ttf\nGoto https://example.com\n", /Set Font file path escapes the tape directory/],
    ];
    for (const [source, pattern] of cases) {
      await expect(assertTapeFiles(configFor(dir, source))).rejects.toThrow(pattern);
      await expect(assertTapeFiles(configFor(dir, source))).rejects.toThrow(/--allow-outside-paths/);
    }
  });

  it("rejects absolute paths outside and symlinks pointing outside", async () => {
    const { root, dir } = await layout();
    const absolute = configFor(dir, `Goto https://example.com\nUpload "#file-input" ${path.join(root, "outside.txt")}\n`);
    await expect(assertTapeFiles(absolute)).rejects.toThrow(/Upload file path escapes/);

    const linked = configFor(dir, 'Goto https://example.com\nUpload "#file-input" linked.txt\n');
    await expect(assertTapeFiles(linked)).rejects.toThrow(/Upload file path escapes/);
  });

  it("allows the same outside paths with allowOutsidePaths", async () => {
    const { root, dir } = await layout();
    const config = configFor(
      dir,
      'Set Font ../Outside.ttf\nMock GET "**/api/me" 200 ../outside.json\nMockHar ../outside.har\nGoto https://example.com\nUpload "#file-input" ../outside.txt\n',
    );
    await expect(assertTapeFiles(config, { allowOutsidePaths: true })).resolves.toBeUndefined();

    const absolute = configFor(dir, `Goto https://example.com\nUpload "#file-input" ${path.join(root, "outside.txt")}\n`);
    await expect(assertTapeFiles(absolute, { allowOutsidePaths: true })).resolves.toBeUndefined();
  });

  it("never hashes an outside fixture into the capture cache key by default", async () => {
    const { dir } = await layout();
    const config = configFor(dir, 'Mock GET "**/api/me" 200 ../outside.json\nGoto https://example.com\n');
    expect(() => recordingCacheKey(config)).toThrow(/Mock fixture path escapes|escapes the tape directory/);
    expect(recordingCacheKey(config, { allowOutsidePaths: true })).toMatch(/^[0-9a-f]{24}$/);
  });
});
