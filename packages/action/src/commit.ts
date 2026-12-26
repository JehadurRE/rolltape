import { execFile } from "node:child_process";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { repoRelative } from "./baseline.js";

export interface CommitContext {
  eventName?: string;
  ref?: string;
  actor?: string;
}

export interface CommitEligibility {
  eligible: boolean;
  branch?: string;
  reason: string;
}

/**
 * Committing renders back is opt-in (`commit: true`) and only ever runs on
 * a push to `main`, `release`, or a `release/*` branch. Pull requests,
 * tags, and other branches never get a commit, so a PR run cannot write to
 * the branch under review.
 */
export function commitEligibility(enabled: boolean, context: CommitContext): CommitEligibility {
  if (!enabled) return { eligible: false, reason: "commit input is off" };
  if (context.eventName !== "push") {
    return { eligible: false, reason: `event is ${context.eventName ?? "unknown"}, not push` };
  }
  const ref = context.ref ?? "";
  const branch = ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : undefined;
  if (!branch || (branch !== "main" && branch !== "release" && !branch.startsWith("release/"))) {
    return { eligible: false, reason: `ref ${ref || "(none)"} is not main or a release branch` };
  }
  if (context.actor === "github-actions[bot]") {
    return { eligible: false, reason: "actor is github-actions[bot]; refusing to commit our own commit" };
  }
  return { eligible: true, branch, reason: `push to ${branch}` };
}

export interface CommitCandidate {
  /** Absolute path of the rendered file in out-dir. */
  rendered: string;
  /** Absolute path the tape declared in its Output line. */
  declared: string;
}

export interface CommitResult {
  enabled: boolean;
  eligible: boolean;
  reason: string;
  branch?: string;
  /** Workspace-relative declared paths whose bytes changed. */
  files: string[];
  committed: boolean;
  sha?: string;
}

export type GitRunner = (args: string[], cwd: string) => Promise<string>;

export const execGit: GitRunner = (args, cwd) =>
  new Promise((resolve, reject) => {
    execFile("git", args, { cwd }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`git ${args[0]} failed: ${(stderr || error.message).trim()}`));
        return;
      }
      resolve(stdout);
    });
  });

/**
 * Copy changed renders onto their declared Output paths and commit exactly
 * those paths. The push is a plain `git push origin HEAD:<branch>` — never
 * force — so a branch that moved since checkout fails the step instead of
 * being rewritten. Unchanged renders produce no commit.
 */
export async function commitRenders(options: {
  workspace: string;
  enabled: boolean;
  message: string;
  context: CommitContext;
  candidates: CommitCandidate[];
  git?: GitRunner;
  log?: (message: string) => void;
}): Promise<CommitResult> {
  const log = options.log ?? (() => undefined);
  const eligibility = commitEligibility(options.enabled, options.context);
  const result: CommitResult = {
    enabled: options.enabled,
    eligible: eligibility.eligible,
    reason: eligibility.reason,
    files: [],
    committed: false,
  };
  if (eligibility.branch) result.branch = eligibility.branch;
  if (!eligibility.eligible || !eligibility.branch) {
    if (options.enabled) log(`commit skipped: ${eligibility.reason}`);
    return result;
  }

  const changed: string[] = [];
  for (const candidate of options.candidates) {
    const relative = repoRelative(options.workspace, candidate.declared);
    if (!relative) {
      throw new Error(`declared output ${candidate.declared} is outside the workspace; refusing to commit it.`);
    }
    const rendered = await readFile(candidate.rendered);
    const existing = await readFile(candidate.declared).catch(() => undefined);
    if (existing && existing.equals(rendered)) continue;
    await mkdir(path.dirname(candidate.declared), { recursive: true });
    await copyFile(candidate.rendered, candidate.declared);
    if (!changed.includes(relative)) changed.push(relative);
  }
  result.files = changed;
  if (changed.length === 0) {
    log("commit skipped: renders already match the declared Output paths");
    return result;
  }

  const git = options.git ?? execGit;
  await git(["config", "user.name", "github-actions[bot]"], options.workspace);
  await git(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"], options.workspace);
  await git(["add", "--", ...changed], options.workspace);
  const staged = (await git(["diff", "--cached", "--name-only"], options.workspace)).trim();
  if (!staged) {
    log("commit skipped: nothing staged after copying renders");
    return result;
  }
  await git(["commit", "-m", options.message], options.workspace);
  result.sha = (await git(["rev-parse", "HEAD"], options.workspace)).trim();
  await git(["push", "origin", `HEAD:${eligibility.branch}`], options.workspace);
  result.committed = true;
  log(`committed ${changed.length} render(s) to ${eligibility.branch} as ${result.sha.slice(0, 7)}`);
  return result;
}
