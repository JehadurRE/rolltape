import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveTapeFilePath } from "./paths.js";

async function layout(): Promise<{ root: string; tapeDir: string; tape: string; outside: string }> {
  const root = await mkdtemp(path.join(tmpdir(), "rolltape-paths-"));
  const tapeDir = path.join(root, "tape");
  await mkdir(path.join(tapeDir, "fixtures"), { recursive: true });
  await writeFile(path.join(tapeDir, "fixtures", "me.json"), "{}");
  const outside = path.join(root, "secret.txt");
  await writeFile(outside, "secret");
  return { root, tapeDir, tape: path.join(tapeDir, "demo.tape"), outside };
}

describe("resolveTapeFilePath confinement", () => {
  it("resolves a relative path inside the tape directory", async () => {
    const { tapeDir, tape } = await layout();
    expect(resolveTapeFilePath(tape, "fixtures/me.json")).toBe(path.join(tapeDir, "fixtures", "me.json"));
    // A not-yet-existing file inside still resolves; existence is the caller's check.
    expect(resolveTapeFilePath(tape, "fixtures/missing.json")).toBe(
      path.join(tapeDir, "fixtures", "missing.json"),
    );
    // An absolute path that lands inside the tape directory is fine.
    expect(resolveTapeFilePath(tape, path.join(tapeDir, "fixtures", "me.json"))).toBe(
      path.join(tapeDir, "fixtures", "me.json"),
    );
  });

  it("rejects a ../ escape with a positioned error naming the opt-in", async () => {
    const { tape } = await layout();
    try {
      resolveTapeFilePath(tape, "../secret.txt", { label: "Upload file", loc: { line: 3, column: 1 } });
      expect.unreachable();
    } catch (error) {
      const err = error as { message: string; line: number; column: number };
      expect(err.message).toContain("Upload file path escapes the tape directory: ../secret.txt");
      expect(err.message).toContain("--allow-outside-paths");
      expect(err.line).toBe(3);
      expect(err.column).toBe(1);
    }
  });

  it("rejects an absolute path outside the tape directory", async () => {
    const { tape, outside } = await layout();
    expect(() => resolveTapeFilePath(tape, outside)).toThrow(/escapes the tape directory/);
    expect(() => resolveTapeFilePath(tape, "/etc/passwd")).toThrow(/--allow-outside-paths/);
  });

  it("rejects a sibling directory that only shares a name prefix", async () => {
    const { root, tape } = await layout();
    await mkdir(path.join(root, "tape-evil"), { recursive: true });
    await writeFile(path.join(root, "tape-evil", "x.txt"), "x");
    expect(() => resolveTapeFilePath(tape, "../tape-evil/x.txt")).toThrow(/escapes the tape directory/);
  });

  it("rejects a symlink inside the tape directory that points outside it", async () => {
    const { root, tapeDir, tape, outside } = await layout();
    await symlink(outside, path.join(tapeDir, "linked.txt"));
    expect(() => resolveTapeFilePath(tape, "linked.txt")).toThrow(/escapes the tape directory/);

    await symlink(root, path.join(tapeDir, "linked-dir"));
    expect(() => resolveTapeFilePath(tape, "linked-dir/secret.txt")).toThrow(/escapes the tape directory/);
    // Even a missing file under a symlinked-out directory is rejected.
    expect(() => resolveTapeFilePath(tape, "linked-dir/missing.txt")).toThrow(/escapes the tape directory/);
  });

  it("allows outside paths only with the explicit opt-in", async () => {
    const { tape, outside } = await layout();
    expect(resolveTapeFilePath(tape, "../secret.txt", { allowOutsidePaths: true })).toBe(outside);
    expect(resolveTapeFilePath(tape, outside, { allowOutsidePaths: true })).toBe(outside);
  });
});
