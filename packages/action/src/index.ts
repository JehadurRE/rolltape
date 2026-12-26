import { readdir } from "node:fs/promises";
import path from "node:path";
import { DefaultArtifactClient } from "@actions/artifact";
import * as core from "@actions/core";
import { getOctokit } from "@actions/github";
import { renderTape } from "rolltape";
import { fetchBaseRef, readBaselineFile } from "./baseline.js";
import { commentClientFromIssues, pullRequestNumber, upsertMarkedComment } from "./github.js";
import { ActionInputError, parseActionInputs } from "./inputs.js";
import { baselineFromGit, runAction } from "./run.js";
import { expandTapePatterns } from "./tapes.js";

async function main(): Promise<void> {
  const workspace = process.env.GITHUB_WORKSPACE ?? process.cwd();
  const config = parseActionInputs(process.env, workspace);
  const tapes = await expandTapePatterns(config.patterns, config.workspace);
  const repository = process.env.GITHUB_REPOSITORY ?? "";
  const [owner, repo] = repository.split("/");
  const baseRef = process.env.GITHUB_BASE_REF || undefined;
  const sha = process.env.GITHUB_SHA;
  const runId = process.env.GITHUB_RUN_ID;
  const server = process.env.GITHUB_SERVER_URL ?? "https://github.com";
  const runUrl = owner && repo && runId ? `${server}/${owner}/${repo}/actions/runs/${runId}` : undefined;
  const prNumber = await readPullRequestNumber();

  if (baseRef && !config.baselineDir) {
    const fetched = await fetchBaseRef(config.workspace, baseRef);
    if (!fetched) core.warning(`Could not fetch origin/${baseRef}. The before column uses files already in the checkout.`);
  }

  const result = await runAction({
    config,
    tapes,
    commitContext: {
      eventName: process.env.GITHUB_EVENT_NAME,
      ref: process.env.GITHUB_REF,
      actor: process.env.GITHUB_ACTOR,
    },
    repo: {
      owner: owner ?? "",
      repo: repo ?? "",
      baseRef,
      sha,
      runUrl,
    },
    log: (message) => core.info(message),
    render: async (request) => renderTape(request),
    readBaseline: async (declared) => {
      if (!config.baselineDir && baseRef) {
        const fromGit = await baselineFromGit(config.workspace, baseRef, declared);
        if (fromGit) return fromGit;
      }
      return readBaselineFile(config.baselineDir, config.workspace, declared);
    },
    upload: config.upload
      ? async (directory) => {
          const files = await listFiles(directory);
          const client = new DefaultArtifactClient();
          await client.uploadArtifact(config.artifactName, files, directory, { retentionDays: 14 });
          return runUrl;
        }
      : undefined,
    upsertComment:
      config.comment && prNumber
        ? async (body) => {
            if (!config.token || !owner || !repo) {
              throw new Error("Commenting needs the token input and GITHUB_REPOSITORY. Grant pull-requests: write.");
            }
            const octokit = getOctokit(config.token);
            const client = commentClientFromIssues(octokit.rest.issues, owner, repo, prNumber);
            return upsertMarkedComment(client, body);
          }
        : undefined,
  });

  if (!config.comment || !prNumber) {
    core.info("No pull request to comment on. The manifest is still in the output directory.");
  }
  for (const failure of result.failures) core.error(failure);
  if (result.failures.length > 0) {
    core.setFailed(result.failures.join("\n"));
    return;
  }
  core.info(`Wrote ${result.manifestPath}`);
}

async function readPullRequestNumber(): Promise<number | undefined> {
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!eventPath) return undefined;
  try {
    const { readFile } = await import("node:fs/promises");
    const payload = JSON.parse(await readFile(eventPath, "utf8")) as {
      pull_request?: { number?: number };
      number?: number;
    };
    return pullRequestNumber(process.env.GITHUB_EVENT_NAME, payload);
  } catch {
    return undefined;
  }
}

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

main().catch((error: unknown) => {
  const message = error instanceof ActionInputError ? error.message : error instanceof Error ? error.message : String(error);
  core.setFailed(message);
});
