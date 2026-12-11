import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expandVariants, formatTapeIssues, parseTape, TapeValidationError, validateTape } from "@rolltape/core";
import type { InitRequest, InitResult } from "./types.js";

interface Step {
  index: number;
  line: string;
}

export function generateTape(input: InitRequest): string {
  const url = input.url.trim();
  if (!/^https?:\/\//i.test(url) && !url.toLowerCase().startsWith("file:")) {
    throw new Error("url must be an http(s) or file URL.");
  }
  const viewport = normalizeViewport(input.viewport?.trim() || "1280x800");
  const matrix = input.matrix?.trim();
  const theme = input.theme ?? "dark";
  const stem = outputStem(url, input.goal);
  const lines: string[] = [
    `Output ${stem}.gif ${stem}.mp4 ${stem}.png`,
    "",
    `Set Viewport ${viewport}`,
    "Set Fps 12",
  ];
  if (!matrixHas(matrix, "theme")) lines.push(`Set Theme ${theme}`);
  lines.push("Set Padding 64", "Set WindowFrame macos", "Set Cursor smooth", "Set AutoZoom true", "Set CaptionStyle lower-third");
  if (input.locale?.trim() && !matrixHas(matrix, "locale")) lines.push(`Set Locale ${input.locale.trim()}`);
  if (matrix) lines.push(`Variant ${matrix}`);
  lines.push("");
  const goal = input.goal?.replace(/\s+/g, " ").trim();
  if (goal) lines.push(`# ${goal}`);
  lines.push(`Goto ${url}`);
  lines.push(...actionsFromGoal(goal));
  lines.push("Sleep 800ms", "");
  const tape = lines.join("\n");
  try {
    validateTape(parseTape(tape, input.out ?? "demo.tape"));
  } catch (error) {
    if (error instanceof TapeValidationError) {
      throw new Error(`Generated tape is invalid.\n${formatTapeIssues(error)}\n\n${tape}`);
    }
    throw error;
  }
  return tape;
}

export async function initTape(input: InitRequest): Promise<InitResult> {
  const tape = generateTape(input);
  const config = validateTape(parseTape(tape, input.out ?? "demo.tape"));
  const variants = expandVariants(config).map((item) => item.label);
  const outputs = config.outputs.map((output) => output.file);
  const destination = input.out?.trim();
  if (!destination) return { tape, wrote: false, variants, outputs };

  const cwd = input.cwd ?? process.cwd();
  const absolute = path.resolve(cwd, destination);
  if (existsSync(absolute) && !input.force) {
    throw new Error(`${absolute} already exists. Pass force: true to overwrite it.`);
  }
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, tape);
  return { tape, wrote: true, path: absolute, variants, outputs };
}

function actionsFromGoal(goal: string | undefined): string[] {
  if (!goal) return ["Wait 1s"];
  const steps: Step[] = [];
  const occupied: Array<[number, number]> = [];
  const take = (pattern: RegExp, build: (match: RegExpExecArray) => string | undefined) => {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(goal))) {
      const start = match.index;
      const end = start + match[0].length;
      if (occupied.some(([from, to]) => start < to && end > from)) continue;
      const line = build(match);
      if (!line) continue;
      occupied.push([start, end]);
      steps.push({ index: start, line });
    }
  };

  take(/\btype\s+(?:"([^"]+)"|'([^']+)')\s+into\s+(?:"([^"]+)"|'([^']+)'|(#[\w.-]+|\.[\w.-]+))/gi, (match) => {
    const text = match[1] ?? match[2];
    const target = match[3] ?? match[4] ?? match[5];
    if (!text || !target) return undefined;
    return `Type ${tapeString(target)} ${tapeString(text)} 40ms`;
  });
  take(/\bclick(?:\s+on)?\s+(?:"([^"]+)"|'([^']+)'|(#[\w.-]+|\.[\w.-]+))/gi, (match) => {
    const target = match[1] ?? match[2] ?? match[3];
    if (!target) return undefined;
    return `Click ${tapeString(target)}`;
  });
  take(/\b(?:press|hit)\s+([A-Za-z][\w+]*)/gi, (match) => {
    const key = match[1];
    if (!key) return undefined;
    return `Key ${key}`;
  });
  take(/\bscroll\s+(up|down|left|right)(?:\s+(\d{1,5}))?/gi, (match) => {
    const direction = match[1]?.toLowerCase();
    if (!direction) return undefined;
    return `Scroll ${direction} ${match[2] ?? "600"}`;
  });

  const ordered = steps.sort((a, b) => a.index - b.index).map((step) => step.line);
  if (ordered.length === 0) ordered.push("Wait 1s");
  const clipped = goal.length > 90 ? `${goal.slice(0, 87)}...` : goal;
  ordered.push(`Caption ${tapeString(clipped)} 2s`);
  return ordered;
}

function normalizeViewport(value: string): string {
  const match = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(value);
  if (!match) throw new Error("viewport must look like 1280x800.");
  return `${match[1]}x${match[2]}`;
}

function matrixHas(matrix: string | undefined, name: string): boolean {
  if (!matrix) return false;
  return matrix.split(/\s+/).some((part) => part.toLowerCase().startsWith(`${name.toLowerCase()}=`));
}

function outputStem(url: string, goal?: string): string {
  const fromGoal = slugify(goal ?? "");
  const raw = fromGoal
    ? fromGoal.split("-").slice(0, 4).join("-")
    : hostStem(url);
  const stem = /^[a-z]/.test(raw) ? raw : `demo-${raw}`.replace(/-$/, "");
  return stem || "demo";
}

function hostStem(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return slugify(host) || "demo";
  } catch {
    return "demo";
  }
}

function tapeString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}
