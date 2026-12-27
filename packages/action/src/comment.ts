import type { DiffMethod, DiffStatus } from "./diff.js";

export const COMMENT_MARKER = "<!-- rolltape-pr-comment -->";

export interface DemoRow {
  label: string;
  tape: string;
  status: DiffStatus;
  ratio: number;
  method: DiffMethod;
  bytes: number;
  framesCompared?: number;
  changedFrames?: number;
  maxRatio?: number;
  meanRatio?: number;
  durationMs?: number;
  beforeUrl?: string;
}

export function formatPullRequestComment(input: {
  sha?: string;
  threshold: number;
  rows: DemoRow[];
  failures: string[];
  artifactUrl?: string;
  artifactName?: string;
}): string {
  const rows = [...input.rows].sort((a, b) => a.label.localeCompare(b.label));
  const changed = rows.filter((row) => row.status === "changed").length;
  const added = rows.filter((row) => row.status === "added").length;
  const sha = input.sha ? `\`${input.sha.slice(0, 7)}\`` : "this commit";
  const lines = [COMMENT_MARKER, "", "## rolltape", ""];
  const summary = [`Rendered ${rows.length} output${rows.length === 1 ? "" : "s"} at ${sha}.`];
  if (input.failures.length === 0 && changed === 0 && added === 0 && rows.length > 0) {
    summary.push(`No demo changed past the ${formatPercent(input.threshold)} threshold.`);
  } else if (changed > 0 || added > 0) {
    const parts = [];
    if (changed > 0) parts.push(`${changed} changed`);
    if (added > 0) parts.push(`${added} added`);
    summary.push(parts.join(", ") + ".");
  }
  lines.push(summary.join(" "), "");

  if (rows.length > 0) {
    lines.push("| Demo | Status | Diff | Size | Duration |", "| --- | --- | --- | --- | --- |");
    for (const row of rows) {
      lines.push(
        `| ${cell(code(row.label))} | ${row.status} | ${cell(formatDiff(row))} | ${formatBytes(row.bytes)} | ${row.durationMs === undefined ? "—" : formatDuration(row.durationMs)} |`,
      );
    }
    lines.push("");
  }

  const visual = rows.filter((row) => row.status === "changed" || row.status === "added");
  if (visual.length > 0) {
    lines.push("### Before and after", "", "| Demo | Before | After |", "| --- | --- | --- |");
    for (const row of visual) {
      lines.push(`| ${cell(code(row.label))} | ${beforeCell(row)} | ${cell(afterCell(row))} |`);
    }
    lines.push("");
  }

  if (input.failures.length > 0) {
    lines.push("### Failed", "");
    for (const failure of input.failures) lines.push(`- ${failure.replace(/\r?\n/g, " ")}`);
    lines.push("");
  }

  if (input.artifactUrl) {
    const name = input.artifactName ?? "rolltape";
    lines.push(`New renders are in the [${name} artifact](${input.artifactUrl}).`, "");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

export function githubRawUrl(owner: string, repo: string, ref: string, file: string): string {
  const encodedRef = ref.split("/").map(encodeURIComponent).join("/");
  const encodedFile = file
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `https://github.com/${owner}/${repo}/raw/${encodedRef}/${encodedFile}`;
}

function beforeCell(row: DemoRow): string {
  if (!row.beforeUrl) return "—";
  const path = row.beforeUrl.split("?")[0] ?? row.beforeUrl;
  if (/\.(gif|png|webp|jpe?g)$/i.test(path)) return image(`${row.label} before`, row.beforeUrl);
  return link("baseline", row.beforeUrl);
}

function afterCell(row: DemoRow): string {
  const parts = [formatDiff(row), formatBytes(row.bytes)];
  if (row.durationMs !== undefined) parts.push(formatDuration(row.durationMs));
  return parts.join(" · ");
}

function formatDiff(row: DemoRow): string {
  if (row.method === "missing-baseline") return "no baseline";
  if (row.method === "dimensions") return "dimensions differ";
  if (row.method === "hash") return row.status === "unchanged" ? "identical" : "bytes changed";
  if (row.method === "frames") {
    const frames =
      row.framesCompared !== undefined
        ? ` · ${row.changedFrames ?? 0}/${row.framesCompared} frames`
        : "";
    const mean = row.meanRatio !== undefined ? ` · mean ${formatPercent(row.meanRatio)}` : "";
    return `max ${formatPercent(row.maxRatio ?? row.ratio)}${mean}${frames}`;
  }
  return `${formatPercent(row.ratio)} of pixels`;
}

function formatPercent(ratio: number): string {
  return `${Number((ratio * 100).toFixed(2))}%`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function cell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function code(value: string): string {
  return `\`${value.replace(/`/g, "'")}\``;
}

function image(alt: string, url: string): string {
  return `![${alt.replace(/[\[\]]/g, "")}](${url})`;
}

function link(label: string, url: string): string {
  return `[${label}](${url})`;
}
