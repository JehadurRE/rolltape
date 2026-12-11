export interface SourceSpan {
  line: number;
  column: number;
}

export class TapeError extends Error {
  readonly file: string;
  readonly line: number;
  readonly column: number;
  readonly source?: string;

  constructor(
    message: string,
    opts: { file?: string; line: number; column: number; source?: string },
  ) {
    super(message);
    this.name = "TapeError";
    this.file = opts.file ?? "tape";
    this.line = opts.line;
    this.column = opts.column;
    this.source = opts.source;
  }
}

export class TapeValidationError extends Error {
  readonly issues: TapeError[];

  constructor(issues: TapeError[]) {
    const first = issues[0];
    super(first ? first.message : "Tape validation failed");
    this.name = "TapeValidationError";
    this.issues = issues;
  }
}

export function formatTapeError(err: TapeError): string {
  const header = `${err.file}:${err.line}:${err.column}: ${err.message}`;
  if (!err.source) return header;
  const lines = err.source.split(/\r?\n/);
  const text = lines[err.line - 1] ?? "";
  const gutter = String(err.line);
  const pad = " ".repeat(gutter.length);
  const caretAt = Math.max(1, Math.min(err.column, text.length + 1));
  return [
    header,
    `${pad} |`,
    `${gutter} | ${text}`,
    `${pad} | ${" ".repeat(caretAt - 1)}^`,
  ].join("\n");
}

export function formatTapeIssues(err: TapeValidationError): string {
  return err.issues.map((issue) => formatTapeError(issue)).join("\n\n");
}

export function levenshtein(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  const prev = new Array<number>(right.length + 1);
  const curr = new Array<number>(right.length + 1);
  for (let j = 0; j <= right.length; j++) prev[j] = j;
  for (let i = 1; i <= left.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (curr[j - 1] ?? 0) + 1,
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= right.length; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[right.length] ?? 0;
}

export function suggest(word: string, options: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestDistance = 3;
  for (const option of options) {
    const distance = levenshtein(word, option);
    if (distance < bestDistance && distance <= Math.max(2, Math.floor(option.length / 3))) {
      bestDistance = distance;
      best = option;
    }
  }
  return best;
}
