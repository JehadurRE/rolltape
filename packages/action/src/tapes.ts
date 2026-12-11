import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

const SKIP = new Set(["node_modules", ".git", "dist", ".rolltape", "coverage", "test-results", "playwright-report"]);

export async function expandTapePatterns(patterns: string[], workspace: string): Promise<string[]> {
  const root = path.resolve(workspace);
  const found = new Set<string>();
  for (const pattern of patterns) {
    if (!hasMagic(pattern)) {
      const absolute = path.resolve(root, pattern);
      if (!existsSync(absolute)) throw new Error(`Tape not found: ${pattern}`);
      found.add(absolute);
      continue;
    }
    const matcher = globToRegExp(pattern);
    let hits = 0;
    for (const file of await walk(root)) {
      const relative = path.relative(root, file).split(path.sep).join("/");
      if (!matcher.test(relative)) continue;
      found.add(file);
      hits += 1;
    }
    if (hits === 0) throw new Error(`No .tape files matched ${pattern}.`);
  }
  return [...found].sort();
}

export function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  let source = "";
  for (let index = 0; index < normalized.length; index++) {
    const char = normalized[index] ?? "";
    if (char === "*" && normalized[index + 1] === "*") {
      source += ".*";
      index += 1;
      if (normalized[index + 1] === "/") index += 1;
      continue;
    }
    if (char === "*") {
      source += "[^/]*";
      continue;
    }
    if (char === "?") {
      source += "[^/]";
      continue;
    }
    source += /[.+^${}()|[\]\\]/.test(char) ? `\\${char}` : char;
  }
  return new RegExp(`^${source}$`);
}

function hasMagic(pattern: string): boolean {
  return /[*?\[]/.test(pattern);
}

async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (SKIP.has(entry.name) || entry.isSymbolicLink()) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}
