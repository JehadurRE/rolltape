import { TapeError } from "./errors.js";

export function parseDuration(raw: string, loc: { line: number; column: number }, file: string, source?: string): number {
  const text = raw.trim();
  const match = /^(\d+(?:\.\d+)?)(ms|s)?$/i.exec(text);
  if (!match) {
    throw new TapeError(`invalid duration '${text}'. Use 500ms or 1.5s.`, {
      file,
      line: loc.line,
      column: loc.column,
      source,
    });
  }
  const value = Number(match[1]);
  const unit = (match[2] ?? "ms").toLowerCase();
  if (!Number.isFinite(value) || value < 0) {
    throw new TapeError(`invalid duration '${text}'.`, {
      file,
      line: loc.line,
      column: loc.column,
      source,
    });
  }
  return unit === "s" ? Math.round(value * 1000) : Math.round(value);
}

export function parseBytes(raw: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*(b|kb|mb|gb)?$/i.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0) return null;
  const unit = (match[2] ?? "b").toLowerCase();
  const mul = unit === "gb" ? 1024 ** 3 : unit === "mb" ? 1024 ** 2 : unit === "kb" ? 1024 : 1;
  return Math.round(value * mul);
}

export function parseNumber(raw: string): number | null {
  const match = /^(-?\d+(?:\.\d+)?)(px)?$/i.exec(raw.trim());
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export function parseBoolean(raw: string): boolean | null {
  const text = raw.trim().toLowerCase();
  if (["true", "on", "yes", "1"].includes(text)) return true;
  if (["false", "off", "no", "0"].includes(text)) return false;
  return null;
}

export function formatDuration(ms: number): string {
  if (ms % 1000 === 0) return `${ms / 1000}s`;
  return `${ms}ms`;
}

export function formatBytes(bytes: number): string {
  if (bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)}MB`;
  if (bytes % 1024 === 0) return `${bytes / 1024}KB`;
  return `${bytes}B`;
}
