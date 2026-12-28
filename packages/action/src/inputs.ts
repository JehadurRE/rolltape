import path from "node:path";
import { parseBoolean } from "@rolltape/core";

export class ActionInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ActionInputError";
  }
}

export interface ActionConfig {
  patterns: string[];
  serve?: string;
  outDir: string;
  workspace: string;
  token?: string;
  comment: boolean;
  upload: boolean;
  artifactName: string;
  threshold: number;
  baselineDir?: string;
  commit: boolean;
  commitMessage: string;
}

export function parseActionInputs(raw: Record<string, string | undefined>, workspace: string): ActionConfig {
  const root = path.resolve(workspace);
  const patterns = splitTapes(pick(raw, ["tapes", "INPUT_TAPES"]) ?? "**/*.tape");
  if (patterns.length === 0) throw new ActionInputError("tapes input is empty.");

  const serve = pick(raw, ["serve", "INPUT_SERVE"]);
  const baseline = pick(raw, ["baseline", "INPUT_BASELINE"]);
  const token = pick(raw, ["token", "INPUT_TOKEN", "GITHUB_TOKEN"]);
  const config: ActionConfig = {
    patterns,
    outDir: path.resolve(root, pick(raw, ["out-dir", "outDir", "INPUT_OUT-DIR"]) ?? "rolltape-out"),
    workspace: root,
    comment: parseFlag(pick(raw, ["comment", "INPUT_COMMENT"]), true, "comment"),
    upload: parseFlag(pick(raw, ["upload", "INPUT_UPLOAD"]), true, "upload"),
    artifactName: parseArtifactName(pick(raw, ["artifact-name", "artifactName", "INPUT_ARTIFACT-NAME"])),
    threshold: parseThreshold(pick(raw, ["threshold", "INPUT_THRESHOLD"])),
    commit: parseFlag(pick(raw, ["commit", "INPUT_COMMIT"]), false, "commit"),
    commitMessage:
      pick(raw, ["commit-message", "commitMessage", "INPUT_COMMIT-MESSAGE"]) ??
      "chore: update rolltape renders [skip ci]",
  };
  if (config.upload) {
    const relative = path.relative(root, config.outDir);
    if (relative === "" || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new ActionInputError(
        "out-dir must be a directory inside the workspace (not the workspace itself) when upload is true, so the artifact contains only the renders.",
      );
    }
  }
  if (serve) config.serve = serve;
  if (token) config.token = token;
  if (baseline) config.baselineDir = path.resolve(root, baseline);
  return config;
}

export function splitTapes(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

function pick(raw: Record<string, string | undefined>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (value !== undefined && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function parseFlag(raw: string | undefined, fallback: boolean, name: string): boolean {
  if (raw === undefined) return fallback;
  const value = parseBoolean(raw);
  if (value === null) throw new ActionInputError(`${name} must be true or false. Got '${raw}'.`);
  return value;
}

function parseThreshold(raw: string | undefined): number {
  if (raw === undefined) return 0.001;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new ActionInputError(`threshold must be a number from 0 to 1. Got '${raw}'.`);
  }
  return value;
}

function parseArtifactName(raw: string | undefined): string {
  const name = raw ?? "rolltape";
  if (name === "." || name === ".." || !/^[\w .+-]+$/.test(name)) {
    throw new ActionInputError(`artifact-name '${name}' contains characters GitHub artifacts reject.`);
  }
  return name;
}
