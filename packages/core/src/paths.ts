import { realpathSync } from "node:fs";
import path from "node:path";
import { TapeError, type SourceSpan } from "./errors.js";

export interface TapePathOptions {
  /**
   * Trusted local opt-in (`--allow-outside-paths`): let a tape read files
   * outside its own directory. Default false — an untrusted tape (for
   * example from a pull request) must not read arbitrary host files.
   */
  allowOutsidePaths?: boolean;
  /** Directive label for the error, for example "Upload file". */
  label?: string;
  /** Tape position of the directive that named the path. */
  loc?: SourceSpan;
}

/**
 * Resolve a file a tape reads from disk (Upload, Mock fixture, MockHar,
 * Set Font) against the tape's directory, confined to that directory by
 * default. `..` escapes, absolute paths outside the tape directory, and
 * symlinks pointing outside it are rejected with a positioned TapeError
 * unless `allowOutsidePaths` is set.
 */
export function resolveTapeFilePath(tapeFile: string, file: string, options: TapePathOptions = {}): string {
  const tapeDir = path.dirname(path.resolve(tapeFile));
  const resolved = path.resolve(tapeDir, file);
  if (options.allowOutsidePaths) return resolved;

  const realTapeDir = realpathOrResolved(tapeDir);
  const realCandidate = realpathCandidate(resolved);
  const relative = path.relative(realTapeDir, realCandidate);
  const escapes = relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (!escapes) return resolved;

  const label = options.label ?? "Tape file";
  throw new TapeError(
    `${label} path escapes the tape directory: ${file} (resolved to ${resolved}). ` +
      `Paths a tape reads must stay inside ${tapeDir}. ` +
      `Pass --allow-outside-paths for trusted local use.`,
    {
      file: tapeFile,
      line: options.loc?.line ?? 1,
      column: options.loc?.column ?? 1,
    },
  );
}

function realpathOrResolved(file: string): string {
  try {
    return realpathSync(file);
  } catch {
    return path.resolve(file);
  }
}

/**
 * Real path of a candidate that may not exist yet: resolve symlinks on the
 * nearest existing ancestor and re-attach the missing tail, so a symlinked
 * directory inside the tape folder cannot smuggle a path outside it.
 */
function realpathCandidate(resolved: string): string {
  let current = resolved;
  const tail: string[] = [];
  for (;;) {
    try {
      const real = realpathSync(current);
      return tail.length === 0 ? real : path.join(real, ...tail.reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      tail.push(path.basename(current));
      current = parent;
    }
  }
}
