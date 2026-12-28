import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatTapeIssues, TapeError, TapeValidationError, formatTapeError } from "@rolltape/core";
import { gitShow, readBaselineFile, repoRelative, type BaselineHit } from "./baseline.js";
import { formatPullRequestComment, githubRawUrl, type DemoRow } from "./comment.js";
import { compareMedia, sha256 } from "./diff.js";
import { commitRenders, type CommitContext, type CommitResult, type GitRunner } from "./commit.js";
import type { ActionConfig } from "./inputs.js";
import { planTapeOutputs } from "./plan.js";

export interface ActionOutput {
  file: string;
  format: string;
  bytes: number;
  withinBudget?: boolean;
  variant?: string;
  frames?: number;
  fps?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  colorScheme?: string;
  camera?: string;
  attribution?: string;
}

export interface ActionRunResult {
  comment?: string;
  manifestPath: string;
  failures: string[];
  rows: DemoRow[];
  commit?: CommitResult;
}

export interface RepoContext {
  owner: string;
  repo: string;
  baseRef?: string;
  sha?: string;
  runUrl?: string;
}

export async function runAction(options: {
  config: ActionConfig;
  tapes: string[];
  render: (request: { file: string; serve?: string; outDir: string }) => Promise<{ outputs: ActionOutput[] }>;
  readBaseline?: (declared: string) => Promise<BaselineHit | undefined>;
  upsertComment?: (body: string) => Promise<"created" | "updated" | "skipped">;
  repo?: RepoContext;
  commitContext?: CommitContext;
  git?: GitRunner;
  log?: (message: string) => void;
}): Promise<ActionRunResult> {
  const { config } = options;
  const log = options.log ?? (() => undefined);
  const failures: string[] = [];
  const rows: DemoRow[] = [];
  const manifestOutputs: ManifestOutput[] = [];
  const commitCandidates: Array<{ rendered: string; declared: string }> = [];
  await mkdir(config.outDir, { recursive: true });

  const readBaseline =
    options.readBaseline ?? ((declared: string) => readBaselineFile(config.baselineDir, config.workspace, declared));

  for (const tape of options.tapes) {
    const tapeLabel = repoRelative(config.workspace, tape) ?? tape;
    let source: string;
    try {
      source = await readFile(tape, "utf8");
    } catch (error) {
      failures.push(`${tapeLabel}: ${messageOf(error)}`);
      continue;
    }

    let planned;
    try {
      planned = planTapeOutputs(source, tape, config.outDir, config.workspace);
    } catch (error) {
      failures.push(`${tapeLabel}: ${messageOf(error)}`);
      continue;
    }

    const baselines = new Map<string, { hit: BaselineHit; relative?: string }>();
    const labels = new Map<string, string>();
    for (const item of planned) {
      const rendered = path.resolve(item.rendered);
      commitCandidates.push({ rendered, declared: path.resolve(item.declared) });
      const relative = repoRelative(config.workspace, item.declared);
      labels.set(rendered, relative ?? path.basename(item.declared));
      const hit = await readBaseline(item.declared);
      if (hit) baselines.set(rendered, { hit, relative });
    }

    let summary: { outputs: ActionOutput[] };
    try {
      const request: { file: string; serve?: string; outDir: string } = { file: tape, outDir: config.outDir };
      if (config.serve) request.serve = config.serve;
      summary = await options.render(request);
    } catch (error) {
      failures.push(`${tapeLabel}: ${messageOf(error)}`);
      continue;
    }

    for (const output of summary.outputs) {
      const rendered = path.resolve(output.file);
      let after: Buffer;
      try {
        after = await readFile(rendered);
      } catch (error) {
        failures.push(`${tapeLabel}: could not read ${rendered}. ${messageOf(error)}`);
        continue;
      }
      const baseline = baselines.get(rendered);
      const label = labels.get(rendered) ?? repoRelative(config.workspace, rendered) ?? path.basename(rendered);
      const diff = await compareMedia(baseline?.hit.bytes, after, config.threshold, { fileName: label });
      const relative = baseline?.relative ?? repoRelative(config.workspace, path.resolve(config.workspace, label));
      let beforeUrl: string | undefined;
      if (
        baseline?.hit.source === "git" &&
        options.repo?.owner &&
        options.repo.repo &&
        options.repo.baseRef &&
        relative
      ) {
        beforeUrl = githubRawUrl(options.repo.owner, options.repo.repo, options.repo.baseRef, relative);
      }
      const row: DemoRow = {
        label,
        tape: tapeLabel,
        status: diff.status,
        ratio: diff.ratio,
        method: diff.method,
        bytes: after.length,
      };
      if (diff.framesCompared !== undefined) row.framesCompared = diff.framesCompared;
      if (diff.changedFrames !== undefined) row.changedFrames = diff.changedFrames;
      if (diff.maxRatio !== undefined) row.maxRatio = diff.maxRatio;
      if (diff.meanRatio !== undefined) row.meanRatio = diff.meanRatio;
      if (output.durationMs !== undefined) row.durationMs = output.durationMs;
      if (beforeUrl) row.beforeUrl = beforeUrl;
      rows.push(row);
      const recorded: ManifestOutput = {
        tape: tapeLabel,
        file: label,
        format: output.format,
        bytes: after.length,
        sha256: sha256(after),
        diff: {
          status: diff.status,
          ratio: diff.ratio,
          method: diff.method,
        },
      };
      if (diff.diffPixels !== undefined) recorded.diff.diffPixels = diff.diffPixels;
      if (diff.totalPixels !== undefined) recorded.diff.totalPixels = diff.totalPixels;
      if (diff.framesCompared !== undefined) recorded.diff.framesCompared = diff.framesCompared;
      if (diff.changedFrames !== undefined) recorded.diff.changedFrames = diff.changedFrames;
      if (diff.maxRatio !== undefined) recorded.diff.maxRatio = diff.maxRatio;
      if (diff.meanRatio !== undefined) recorded.diff.meanRatio = diff.meanRatio;
      if (output.frames !== undefined) recorded.frames = output.frames;
      if (output.fps !== undefined) recorded.fps = output.fps;
      if (output.width !== undefined) recorded.width = output.width;
      if (output.height !== undefined) recorded.height = output.height;
      if (output.durationMs !== undefined) recorded.durationMs = output.durationMs;
      if (output.variant !== undefined) recorded.variant = output.variant;
      if (output.colorScheme !== undefined) recorded.colorScheme = output.colorScheme;
      if (output.camera !== undefined) recorded.camera = output.camera;
      if (output.attribution !== undefined) recorded.attribution = output.attribution;
      manifestOutputs.push(recorded);
      log(`${label} ${diff.status} ${diff.method}`);
    }
  }

  let commit: CommitResult | undefined;
  if (config.commit && failures.length > 0) {
    // A failed tape may have left no rendered file (readFile would throw and
    // skip the whole commit) or a stale render from an earlier run in
    // out-dir. Never commit a partial or stale set of renders.
    log(`skipping commit of renders: ${failures.length} tape failure(s) must be fixed first`);
  } else if (config.commit) {
    try {
      commit = await commitRenders({
        workspace: config.workspace,
        enabled: true,
        message: config.commitMessage,
        context: options.commitContext ?? {},
        candidates: commitCandidates,
        git: options.git,
        log,
      });
    } catch (error) {
      failures.push(`commit renders: ${messageOf(error)}`);
    }
  }

  const manifest = {
    version: 1 as const,
    sha: options.repo?.sha,
    threshold: config.threshold,
    tapes: options.tapes.map((tape) => repoRelative(config.workspace, tape) ?? tape),
    failures,
    outputs: manifestOutputs,
    ...(commit ? { commit } : {}),
  };
  const manifestPath = path.join(config.outDir, "rolltape-manifest.json");
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  // The composite action uploads out-dir with actions/upload-artifact
  // after this step (see action.yml), so the comment links the run only
  // when that upload is enabled.
  const artifactUrl = config.upload ? options.repo?.runUrl : undefined;

  const comment = formatPullRequestComment({
    sha: options.repo?.sha,
    threshold: config.threshold,
    rows,
    failures,
    artifactUrl,
    artifactName: config.artifactName,
  });

  if (options.upsertComment) {
    try {
      const mode = await options.upsertComment(comment);
      log(`pull request comment ${mode}`);
    } catch (error) {
      failures.push(`pull request comment: ${messageOf(error)}`);
    }
  }

  return { comment, manifestPath, failures, rows, ...(commit ? { commit } : {}) };
}

interface ManifestOutput {
  tape: string;
  file: string;
  format: string;
  bytes: number;
  sha256: string;
  frames?: number;
  fps?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  variant?: string;
  colorScheme?: string;
  camera?: string;
  attribution?: string;
  diff: {
    status: string;
    ratio: number;
    method: string;
    diffPixels?: number;
    totalPixels?: number;
    framesCompared?: number;
    changedFrames?: number;
    maxRatio?: number;
    meanRatio?: number;
  };
}

function messageOf(error: unknown): string {
  if (error instanceof TapeValidationError) return formatTapeIssues(error);
  if (error instanceof TapeError) return formatTapeError(error);
  return error instanceof Error ? error.message : String(error);
}

export async function baselineFromGit(workspace: string, baseRef: string | undefined, declared: string): Promise<BaselineHit | undefined> {
  if (!baseRef) return undefined;
  const relative = repoRelative(workspace, declared);
  if (!relative) return undefined;
  const bytes = await gitShow(workspace, `origin/${baseRef}`, relative);
  if (!bytes) return undefined;
  return { bytes, source: "git" };
}
