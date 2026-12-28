export interface Token {
  type: "ident" | "string" | "number" | "duration" | "bytes" | "word";
  value: string;
  line: number;
  column: number;
  number?: number;
  ms?: number;
  bytes?: number;
}

const COMMAND_SET = new Set([
  "Output",
  "Set",
  "Goto",
  "Click",
  "Type",
  "Key",
  "Press",
  "Hover",
  "Scroll",
  "Wait",
  "Sleep",
  "Zoom",
  "Highlight",
  "Drag",
  "Caption",
  "Mask",
  "Screenshot",
  "Variant",
  "Upload",
  "Mock",
  "MockHar",
  "TitleCard",
  "OutroCard",
  "Chapter",
  "Cue",
  "Audio",
  "Compare",
]);

/**
 * Strip an end-of-line comment.
 * `#` starts a comment only when followed by whitespace or end of line,
 * so selectors like `#submit` and colors like `#0b0b0f` stay intact.
 * Quoted strings are respected.
 */
export function stripComment(line: string): { code: string; commentAt: number | null } {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "#") {
      const next = line[i + 1];
      if (next === undefined || /\s/.test(next)) {
        return { code: line.slice(0, i).trimEnd(), commentAt: i + 1 };
      }
    }
  }
  return { code: line.trimEnd(), commentAt: null };
}

export function isBlankOrComment(line: string): boolean {
  return stripComment(line).code.trim().length === 0;
}

function isDigit(ch: string | undefined): boolean {
  return ch !== undefined && ch >= "0" && ch <= "9";
}

export function lex(line: string, lineNo: number): Token[] {
  const { code } = stripComment(line);
  const tokens: Token[] = [];
  let i = 0;

  const peek = () => code[i];

  while (i < code.length) {
    const ch = peek();
    if (ch === undefined) break;
    if (ch === " " || ch === "\t") {
      i += 1;
      continue;
    }
    const column = i + 1;

    if (ch === '"' || ch === "'") {
      const quote = ch;
      i += 1;
      let value = "";
      let closed = false;
      while (i < code.length) {
        const c = code[i];
        if (c === undefined) break;
        if (c === "\\") {
          const n = code[i + 1];
          if (n === undefined) break;
          const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'" };
          value += map[n] ?? n;
          i += 2;
          continue;
        }
        if (c === quote) {
          closed = true;
          i += 1;
          break;
        }
        value += c;
        i += 1;
      }
      const token: Token = { type: "string", value, line: lineNo, column };
      if (!closed) (token as Token & { unterminated?: boolean }).unterminated = true;
      tokens.push(token);
      continue;
    }

    if (isDigit(ch)) {
      const start = i;
      i += 1;
      while (isDigit(peek())) i += 1;
      if (peek() === "." && isDigit(code[i + 1])) {
        i += 1;
        while (isDigit(peek())) i += 1;
      }
      const rawNum = code.slice(start, i);
      const suffixStart = i;
      while (peek() !== undefined && /[A-Za-z]/.test(peek() as string)) i += 1;
      const suffix = code.slice(suffixStart, i);
      const numeric = Number(rawNum);
      const lower = suffix.toLowerCase();
      if (lower === "ms" || lower === "s") {
        tokens.push({
          type: "duration",
          value: rawNum + suffix,
          line: lineNo,
          column,
          ms: lower === "s" ? Math.round(numeric * 1000) : Math.round(numeric),
        });
        continue;
      }
      if (lower === "b" || lower === "kb" || lower === "mb" || lower === "gb") {
        const mul = lower === "gb" ? 1024 ** 3 : lower === "mb" ? 1024 ** 2 : lower === "kb" ? 1024 : 1;
        tokens.push({
          type: "bytes",
          value: rawNum + suffix,
          line: lineNo,
          column,
          bytes: Math.round(numeric * mul),
        });
        continue;
      }
      if (suffix === "px") {
        tokens.push({ type: "number", value: rawNum + suffix, line: lineNo, column, number: numeric });
        continue;
      }
      if (suffix.length > 0) {
        tokens.push({ type: "word", value: rawNum + suffix, line: lineNo, column });
        continue;
      }
      tokens.push({ type: "number", value: rawNum, line: lineNo, column, number: numeric });
      continue;
    }

    const start = i;
    while (i < code.length) {
      const c = code[i];
      if (c === undefined || c === " " || c === "\t" || c === '"' || c === "'") break;
      if (c === "#" && i !== start) break;
      i += 1;
    }
    const word = code.slice(start, i);
    if (word.length === 0) {
      i += 1;
      continue;
    }
    const type = COMMAND_SET.has(word) || /^[A-Z][A-Za-z0-9]*$/.test(word) ? "ident" : "word";
    tokens.push({ type, value: word, line: lineNo, column });
  }

  return tokens;
}

export function tokenUnterminated(token: Token): boolean {
  return Boolean((token as Token & { unterminated?: boolean }).unterminated);
}
