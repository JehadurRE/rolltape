import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

export type BaselineSource = "git" | "file";

export interface BaselineHit {
  bytes: Buffer;
  source: BaselineSource;
}

export function repoRelative(workspace: string, file: string): string | undefined {
  const relative = path.relative(workspace, path.resolve(workspace, file));
  if (relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
  return relative.split(path.sep).join("/");
}

export async function readBaselineFile(
  baselineDir: string | undefined,
  workspace: string,
  declared: string,
): Promise<BaselineHit | undefined> {
  if (baselineDir) {
    const relative = repoRelative(workspace, declared) ?? path.basename(declared);
    const nested = path.join(baselineDir, relative);
    if (existsSync(nested)) return { bytes: await readFile(nested), source: "file" };
    const flat = path.join(baselineDir, path.basename(declared));
    if (flat !== nested && existsSync(flat)) return { bytes: await readFile(flat), source: "file" };
    return undefined;
  }
  if (existsSync(declared)) return { bytes: await readFile(declared), source: "file" };
  return undefined;
}

export function gitShow(cwd: string, ref: string, file: string): Promise<Buffer | undefined> {
  return new Promise((resolve) => {
    execFile(
      "git",
      ["show", `${ref}:${file}`],
      { cwd, encoding: "buffer", maxBuffer: 32 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(undefined);
          return;
        }
        resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout));
      },
    );
  });
}

export function fetchBaseRef(cwd: string, baseRef: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("git", ["fetch", "--depth=1", "origin", baseRef], { cwd }, (error) => {
      resolve(!error);
    });
  });
}
