import type {
  ScrollDirection,
  SetKey,
  Statement,
  TapeDocument,
  VariantDimension,
} from "./ast.js";
import { COMMANDS, SET_KEYS } from "./ast.js";
import { TapeError, suggest } from "./errors.js";
import { isBlankOrComment, lex, stripComment, tokenUnterminated, type Token } from "./lexer.js";
import { parseDuration } from "./units.js";

const SET_LOOKUP = new Map<string, SetKey>(SET_KEYS.map((key) => [key.toLowerCase(), key]));

function canonicalCommand(word: string): string | undefined {
  return COMMANDS.find((command) => command.toLowerCase() === word.toLowerCase());
}

export function parseTape(source: string, file = "tape"): TapeDocument {
  const statements: Statement[] = [];
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (isBlankOrComment(line)) continue;
    statements.push(parseLine(line, index + 1, file, source));
  }
  return { file, source, statements };
}

function fail(message: string, file: string, line: number, column: number, source: string): never {
  throw new TapeError(message, { file, line, column, source });
}

function parseLine(line: string, lineNo: number, file: string, source: string): Statement {
  const tokens = lex(line, lineNo);
  const first = tokens[0];
  if (!first) fail("expected a command.", file, lineNo, 1, source);
  if (tokenUnterminated(first) || tokens.some((token) => tokenUnterminated(token))) {
    const bad = tokens.find((token) => tokenUnterminated(token)) ?? first;
    fail("unterminated string.", file, lineNo, bad.column, source);
  }

  const canonical = canonicalCommand(first.value);
  if (!canonical || (first.type !== "ident" && first.type !== "word")) {
    const hint = suggest(first.value, COMMANDS);
    const suffix = hint ? ` Did you mean '${hint}'?` : "";
    fail(`unknown command '${first.value}'.${suffix}`, file, lineNo, first.column, source);
  }
  if (first.value !== canonical) {
    fail(`unknown command '${first.value}'. Did you mean '${canonical}'?`, file, lineNo, first.column, source);
  }

  const loc = { line: lineNo, column: first.column };
  const rest = tokens.slice(1);

  switch (canonical) {
    case "Output":
      return parseOutput(rest, loc, file, source);
    case "Set":
      return parseSet(line, rest, loc, file, source);
    case "Goto":
      return parseGoto(line, tokens, loc, file, source);
    case "Click":
      return parseClick(line, tokens, loc, file, source);
    case "Hover":
      return parseHover(line, tokens, loc, file, source);
    case "Mask":
      return { type: "mask", selector: requireRawTarget(line, tokens, "Mask", loc, file, source), loc };
    case "Type":
      return parseType(rest, loc, file, source);
    case "Key":
    case "Press":
      return parseKey(rest, loc, file, source);
    case "Scroll":
      return parseScroll(rest, loc, file, source);
    case "Wait":
      return parseWait(rest, loc, file, source);
    case "Sleep":
      return parseSleep(rest, loc, file, source);
    case "Zoom":
      return parseZoom(rest, loc, file, source);
    case "Highlight":
      return parseHighlight(rest, loc, file, source);
    case "Drag":
      return parseDrag(rest, loc, file, source);
    case "Caption":
      return parseCaption(rest, loc, file, source);
    case "Screenshot":
      return parseScreenshot(rest, loc);
    case "Variant":
      return parseVariant(rest, loc, file, source);
    case "Upload":
      return parseUpload(rest, loc, file, source);
    case "Mock":
      return parseMock(rest, loc, file, source);
    case "MockHar":
      return parseMockHar(rest, loc, file, source);
    case "TitleCard":
      return parseCard("titleCard", "TitleCard", rest, loc, file, source);
    case "OutroCard":
      return parseCard("outroCard", "OutroCard", rest, loc, file, source);
    case "Chapter":
      return parseChapter(rest, loc, file, source);
    case "Cue":
      return parseCue(rest, loc, file, source);
    case "Audio":
      return parseAudio(rest, loc, file, source);
    case "Compare":
      return parseCompare(rest, loc, file, source);
    default:
      fail(`unknown command '${canonical}'.`, file, lineNo, first.column, source);
  }
}

function parseOutput(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) {
    fail("Output needs at least one file, for example Output demo.gif demo.mp4.", file, loc.line, loc.column, source);
  }
  const files = rest.map((token) => token.value);
  return { type: "output", files, loc };
}

function parseSet(
  line: string,
  rest: Token[],
  loc: { line: number; column: number },
  file: string,
  source: string,
): Statement {
  const keyToken = rest[0];
  if (!keyToken) fail("Set needs a name, for example Set Width 1280.", file, loc.line, loc.column, source);
  const key = SET_LOOKUP.get(keyToken.value.toLowerCase());
  if (!key) {
    const hint = suggest(keyToken.value, SET_KEYS);
    const suffix = hint ? ` Did you mean '${hint}'?` : "";
    fail(
      `unknown setting '${keyToken.value}'.${suffix} Expected ${SET_KEYS.join(", ")}.`,
      file,
      loc.line,
      keyToken.column,
      source,
    );
  }
  if (keyToken.value !== key && keyToken.value.toLowerCase() !== key.toLowerCase()) {
    fail(`unknown setting '${keyToken.value}'. Did you mean '${key}'?`, file, loc.line, keyToken.column, source);
  }
  const { code } = stripComment(line);
  const valueStart = keyToken.column - 1 + keyToken.value.length;
  const value = code.slice(valueStart).trim();
  if (!value) {
    fail(`Set ${key} needs a value.`, file, loc.line, keyToken.column, source);
  }
  return { type: "set", key, value, loc };
}

function parseGoto(
  line: string,
  tokens: Token[],
  loc: { line: number; column: number },
  file: string,
  source: string,
): Statement {
  const raw = rawTail(line, tokens);
  const url = unquoteWhole(raw);
  if (!url || /\s/.test(url)) {
    fail("Goto needs a single http(s) or file URL.", file, loc.line, loc.column, source);
  }
  return { type: "goto", url, loc };
}

function rawTail(line: string, tokens: Token[]): string {
  const token = tokens[1];
  if (!token) return "";
  const { code } = stripComment(line);
  return code.slice(token.column - 1).trim();
}

function unquoteWhole(raw: string): string {
  const trimmed = raw.trim();
  const quote = trimmed[0];
  if ((quote === '"' || quote === "'") && trimmed.endsWith(quote) && trimmed.length >= 2) {
    let value = "";
    for (let i = 1; i < trimmed.length - 1; i++) {
      const ch = trimmed[i];
      if (ch === "\\" && i + 1 < trimmed.length - 1) {
        const n = trimmed[i + 1]!;
        const map: Record<string, string> = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "'": "'" };
        value += map[n] ?? n;
        i += 1;
        continue;
      }
      value += ch;
    }
    return value;
  }
  return trimmed;
}

function requireRawTarget(
  line: string,
  tokens: Token[],
  command: string,
  loc: { line: number; column: number },
  file: string,
  source: string,
): string {
  const raw = rawTail(line, tokens);
  if (!raw) fail(`${command} needs a target such as "Save" or #submit.`, file, loc.line, loc.column, source);
  return unquoteWhole(raw);
}

interface TargetOptions {
  waitUrl?: string;
  waitTarget?: string;
  waitTimeoutMs?: number;
  exact?: boolean;
  nth?: number | "last";
}

/**
 * Strip trailing `key=value` options from a raw Click/Hover tail.
 * Options come after the target: Click "Submit" wait-url=<glob>,
 * `Click "Save" exact=true nth=1`, `Click "#go" wait="#result" timeout=5s`.
 * Values may be quoted. A quoted target containing `wait=` is untouched
 * because stripping only matches a complete option at the very end.
 */
function extractTargetOptions(
  raw: string,
  command: string,
  allowed: ReadonlySet<string>,
  loc: { line: number; column: number },
  file: string,
  source: string,
): { target: string; options: TargetOptions } {
  const options: TargetOptions = {};
  const seen = new Set<string>();
  let target = raw.trim();
  const optionRe = /\s+(wait-url|wait|timeout|exact|nth)=("[^"]*"|'[^']*'|[^\s"']+)$/i;
  for (;;) {
    const match = optionRe.exec(target);
    if (!match) break;
    const key = match[1]!.toLowerCase();
    if (!allowed.has(key)) {
      fail(
        `${command} does not take ${key}=. Use ${[...allowed].map((name) => `${name}=`).join(", ")}.`,
        file,
        loc.line,
        loc.column,
        source,
      );
    }
    if (seen.has(key)) fail(`${command} ${key}= is set more than once.`, file, loc.line, loc.column, source);
    seen.add(key);
    const value = unquoteWhole(match[2]!);
    target = target.slice(0, match.index).trimEnd();
    if (key === "wait-url") {
      if (!value.trim()) fail("Click wait-url= needs a URL pattern, for example wait-url=\"**/done\".", file, loc.line, loc.column, source);
      options.waitUrl = value;
    } else if (key === "wait") {
      if (!value.trim()) fail('Click wait= needs a selector, for example wait="#result".', file, loc.line, loc.column, source);
      options.waitTarget = value;
    } else if (key === "timeout") {
      options.waitTimeoutMs = parseDuration(value, loc, file, source);
    } else if (key === "exact") {
      const lowered = value.toLowerCase();
      if (lowered !== "true" && lowered !== "false") {
        fail(`exact= must be true or false. Got '${value}'.`, file, loc.line, loc.column, source);
      }
      options.exact = lowered === "true";
    } else if (key === "nth") {
      const lowered = value.toLowerCase();
      if (lowered === "last") options.nth = "last";
      else if (/^\d+$/.test(lowered)) options.nth = Number(lowered);
      else fail(`nth= must be a 0-based occurrence or last. Got '${value}'.`, file, loc.line, loc.column, source);
    }
  }
  return { target: unquoteWhole(target), options };
}

function parseClick(
  line: string,
  tokens: Token[],
  loc: { line: number; column: number },
  file: string,
  source: string,
): Statement {
  const raw = rawTail(line, tokens);
  if (!raw) fail('Click needs a target such as "Save" or #submit.', file, loc.line, loc.column, source);
  const { target, options } = extractTargetOptions(
    raw,
    "Click",
    new Set(["wait-url", "wait", "timeout", "exact", "nth"]),
    loc,
    file,
    source,
  );
  if (!target) fail('Click needs a target such as "Save" or #submit.', file, loc.line, loc.column, source);
  return { type: "click", target, ...options, loc };
}

function parseHover(
  line: string,
  tokens: Token[],
  loc: { line: number; column: number },
  file: string,
  source: string,
): Statement {
  const raw = rawTail(line, tokens);
  if (!raw) fail('Hover needs a target such as "Save" or #submit.', file, loc.line, loc.column, source);
  const { target, options } = extractTargetOptions(raw, "Hover", new Set(["exact", "nth"]), loc, file, source);
  if (!target) fail('Hover needs a target such as "Save" or #submit.', file, loc.line, loc.column, source);
  return { type: "hover", target, ...options, loc };
}

function parseType(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) fail('Type needs text, for example Type "#name" "Acme" 60ms.', file, loc.line, loc.column, source);
  const last = rest[rest.length - 1]!;
  let delayMs: number | undefined;
  let body = rest;
  if (last.type === "duration" && last.ms !== undefined && rest.length >= 2) {
    delayMs = last.ms;
    body = rest.slice(0, -1);
  }
  if (body.length === 1) {
    const only = body[0]!;
    const statement: Statement = { type: "type", text: only.value, loc };
    if (delayMs !== undefined) return { type: "type", text: only.value, delayMs, loc };
    return statement;
  }
  const target = body[0]!.value;
  const text = body.slice(1).map((token) => token.value).join(" ");
  if (delayMs !== undefined) return { type: "type", target, text, delayMs, loc };
  return { type: "type", target, text, loc };
}

function parseKey(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) fail("Key needs a key, for example Key Enter or Key Control+K.", file, loc.line, loc.column, source);
  const key = rest.map((token) => token.value).join("+");
  return { type: "key", key, loc };
}

const DIRECTIONS = new Set(["up", "down", "left", "right"]);

function parseScroll(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length < 2) {
    fail("Scroll needs a direction and distance, for example Scroll down 600.", file, loc.line, loc.column, source);
  }
  let target: string | undefined;
  let index = 0;
  const first = rest[0]!;
  if (!DIRECTIONS.has(first.value.toLowerCase())) {
    target = first.value;
    index = 1;
  }
  const directionToken = rest[index];
  const amountToken = rest[index + 1];
  if (!directionToken || !DIRECTIONS.has(directionToken.value.toLowerCase())) {
    fail("Scroll direction must be up, down, left, or right.", file, loc.line, directionToken?.column ?? loc.column, source);
  }
  if (!amountToken || amountToken.number === undefined) {
    fail("Scroll needs a pixel distance, for example Scroll down 600.", file, loc.line, amountToken?.column ?? loc.column, source);
  }
  if (rest.length > index + 2) {
    fail("unexpected extra arguments after Scroll.", file, loc.line, rest[index + 2]!.column, source);
  }
  const direction = directionToken.value.toLowerCase() as ScrollDirection;
  if (target) return { type: "scroll", target, direction, amount: amountToken.number, loc };
  return { type: "scroll", direction, amount: amountToken.number, loc };
}

function parseWait(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) fail('Wait needs a target, for example Wait "Dashboard" or Wait text="Ready".', file, loc.line, loc.column, source);
  let timeoutMs: number | undefined;
  let body = rest;
  const last = rest[rest.length - 1]!;
  if (last.type === "duration" && last.ms !== undefined) {
    timeoutMs = last.ms;
    body = rest.slice(0, -1);
  }
  if (body.length === 0) {
    return { type: "wait", timeoutMs: timeoutMs ?? 0, loc };
  }
  if (body[0]?.type === "word" && body[0].value === "text=" && body[1]?.type === "string") {
    const text = body[1].value;
    return timeoutMs !== undefined ? { type: "wait", text, timeoutMs, loc } : { type: "wait", text, loc };
  }
  if (body.length === 1 && body[0]?.type === "word" && body[0].value.startsWith("text=")) {
    const text = body[0].value.slice("text=".length);
    return timeoutMs !== undefined ? { type: "wait", text, timeoutMs, loc } : { type: "wait", text, loc };
  }
  if (body.length === 1 && body[0]?.type === "string") {
    const text = body[0].value;
    const css = text.startsWith("#") || text.startsWith(".") || text.startsWith("[") || text.includes(">");
    if (!css) {
      return timeoutMs !== undefined ? { type: "wait", text, timeoutMs, loc } : { type: "wait", text, loc };
    }
    return timeoutMs !== undefined ? { type: "wait", target: text, timeoutMs, loc } : { type: "wait", target: text, loc };
  }
  const target = body.map((token) => token.value).join("");
  return timeoutMs !== undefined ? { type: "wait", target, timeoutMs, loc } : { type: "wait", target, loc };
}

function parseSleep(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  const token = rest[0];
  if (!token || rest.length !== 1) {
    fail("Sleep needs one duration, for example Sleep 1.5s.", file, loc.line, token?.column ?? loc.column, source);
  }
  const ms = token.ms ?? parseDuration(token.value, { line: loc.line, column: token.column }, file, source);
  return { type: "sleep", ms, loc };
}

function parseZoom(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length < 2) {
    fail('Zoom needs a target and scale, for example Zoom "#chart" 1.6 1.2s.', file, loc.line, loc.column, source);
  }
  const target = rest[0]!.value;
  const scaleToken = rest[1]!;
  if (scaleToken.number === undefined) {
    fail("Zoom scale must be a number, for example 1.6.", file, loc.line, scaleToken.column, source);
  }
  let durationMs = 1000;
  if (rest[2]) {
    const duration = rest[2];
    if (duration.ms === undefined) {
      fail("Zoom duration must look like 1.2s or 800ms.", file, loc.line, duration.column, source);
    }
    durationMs = duration.ms;
  }
  if (rest.length > 3) fail("unexpected extra arguments after Zoom.", file, loc.line, rest[3]!.column, source);
  return { type: "zoom", target, scale: scaleToken.number, durationMs, loc };
}

function parseHighlight(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) {
    fail('Highlight needs a target, for example Highlight "#chart" 1.6s.', file, loc.line, loc.column, source);
  }
  const target = rest[0]!.value;
  let durationMs = 1600;
  if (rest[1]) {
    if (rest[1].ms === undefined) {
      fail("Highlight duration must look like 1.6s or 800ms.", file, loc.line, rest[1].column, source);
    }
    durationMs = rest[1].ms;
  }
  if (rest.length > 2) fail("unexpected extra arguments after Highlight.", file, loc.line, rest[2]!.column, source);
  return { type: "highlight", target, durationMs, loc };
}

function parseDrag(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length < 2) {
    fail('Drag needs a source and a target, for example Drag "#card" "#done" 900ms.', file, loc.line, loc.column, source);
  }
  const from = rest[0]!.value;
  const to = rest[1]!.value;
  let durationMs = 900;
  if (rest[2]) {
    if (rest[2].ms === undefined) {
      fail("Drag duration must look like 900ms or 1.2s.", file, loc.line, rest[2].column, source);
    }
    durationMs = rest[2].ms;
  }
  if (rest.length > 3) fail("unexpected extra arguments after Drag.", file, loc.line, rest[3]!.column, source);
  return { type: "drag", from, to, durationMs, loc };
}

function parseCaption(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) fail('Caption needs text, for example Caption "Saved" 2s.', file, loc.line, loc.column, source);
  let durationMs = 2000;
  let atCue: string | undefined;
  const body: Token[] = [];
  for (const token of rest) {
    if (token.type !== "string" && token.value.startsWith("@") && token.value.length > 1) {
      if (atCue !== undefined) fail("Caption cue is set more than once.", file, loc.line, token.column, source);
      atCue = token.value.slice(1);
      continue;
    }
    if (token.type !== "string" && /^at=/i.test(token.value)) {
      if (atCue !== undefined) fail("Caption cue is set more than once.", file, loc.line, token.column, source);
      atCue = token.value.slice("at=".length);
      if (!atCue.trim()) fail("Caption at= needs a cue name, for example at=ready.", file, loc.line, token.column, source);
      continue;
    }
    body.push(token);
  }
  const last = body[body.length - 1];
  if (last?.type === "duration" && last.ms !== undefined && body.length >= 2) {
    durationMs = last.ms;
    body.pop();
  }
  const text = body.map((token) => token.value).join(" ");
  if (!text) fail("Caption needs text.", file, loc.line, loc.column, source);
  return atCue !== undefined
    ? { type: "caption", text, durationMs, atCue, loc }
    : { type: "caption", text, durationMs, loc };
}

function parseScreenshot(rest: Token[], loc: { line: number; column: number }): Statement {
  const path = rest[0]?.value;
  if (path) return { type: "screenshot", path, loc };
  return { type: "screenshot", loc };
}

function parseVariant(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) {
    fail("Variant needs dimensions, for example Variant theme=light,dark locale=en,bn.", file, loc.line, loc.column, source);
  }
  const dimensions: VariantDimension[] = [];
  for (const token of rest) {
    const eq = token.value.indexOf("=");
    if (eq <= 0) {
      fail(
        `invalid variant '${token.value}'. Use name=a,b such as theme=light,dark.`,
        file,
        loc.line,
        token.column,
        source,
      );
    }
    const name = token.value.slice(0, eq).trim();
    const values = token.value
      .slice(eq + 1)
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (!name || values.length === 0) {
      fail(`variant '${name || token.value}' needs at least one value.`, file, loc.line, token.column, source);
    }
    dimensions.push({ name, values });
  }
  return { type: "variant", dimensions, loc };
}

function parseUpload(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length < 2) {
    fail(
      'Upload needs a target and at least one file, for example Upload "#file-input" demo/sample.docx.',
      file,
      loc.line,
      loc.column,
      source,
    );
  }
  const target = rest[0]!.value;
  const files = rest.slice(1).map((token) => token.value);
  if (files.some((name) => name.length === 0)) {
    fail("Upload file paths must not be empty.", file, loc.line, loc.column, source);
  }
  return { type: "upload", target, files, loc };
}

const MOCK_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "*"]);

function parseMock(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length < 3) {
    fail(
      'Mock needs a method, a URL pattern, and a status, for example Mock POST "**/api/convert/**" 200 fixtures/convert.json.',
      file,
      loc.line,
      loc.column,
      source,
    );
  }
  const methodToken = rest[0]!;
  const method = methodToken.value.toUpperCase();
  if (!MOCK_METHODS.has(method)) {
    fail(
      `Mock method must be GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS, or *. Got '${methodToken.value}'.`,
      file,
      loc.line,
      methodToken.column,
      source,
    );
  }
  const pattern = rest[1]!.value;
  if (!pattern) fail("Mock needs a URL pattern such as \"**/api/me\".", file, loc.line, rest[1]!.column, source);
  const statusToken = rest[2]!;
  if (statusToken.number === undefined || !Number.isInteger(statusToken.number)) {
    fail("Mock status must be an HTTP status code, for example 200.", file, loc.line, statusToken.column, source);
  }
  let body: { kind: "inline"; json: string } | { kind: "file"; file: string } | undefined;
  let delayMs: number | undefined;
  for (const token of rest.slice(3)) {
    if (token.value.startsWith("delay=")) {
      if (delayMs !== undefined) fail("Mock delay is set more than once.", file, loc.line, token.column, source);
      delayMs = parseDuration(token.value.slice("delay=".length), { line: loc.line, column: token.column }, file, source);
      continue;
    }
    if (body) {
      fail("unexpected extra arguments after Mock. Put delay=<duration> last.", file, loc.line, token.column, source);
    }
    const trimmed = token.value.trim();
    body =
      trimmed.startsWith("{") || trimmed.startsWith("[")
        ? { kind: "inline", json: token.value }
        : { kind: "file", file: token.value };
  }
  const statement: Statement = { type: "mock", method, pattern, status: statusToken.number, loc };
  if (body) statement.body = body;
  if (delayMs !== undefined) statement.delayMs = delayMs;
  return statement;
}

function parseMockHar(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length !== 1) {
    fail("MockHar needs one HAR file, for example MockHar fixtures/session.har.", file, loc.line, loc.column, source);
  }
  return { type: "mockHar", file: rest[0]!.value, loc };
}

function parseCard(
  type: "titleCard" | "outroCard",
  name: string,
  rest: Token[],
  loc: { line: number; column: number },
  file: string,
  source: string,
): Statement {
  if (rest.length === 0) {
    fail(`${name} needs a title, for example ${name} "Launch day" "What is new" 2s.`, file, loc.line, loc.column, source);
  }
  let body = rest;
  let durationMs = 2000;
  const last = rest[rest.length - 1]!;
  if (last.type === "duration" && last.ms !== undefined && rest.length >= 2) {
    durationMs = last.ms;
    body = rest.slice(0, -1);
  }
  if (body.length > 2) {
    fail(`${name} takes a title, an optional subtitle, and an optional duration. Quote text that contains spaces.`, file, loc.line, body[2]!.column, source);
  }
  const title = body[0]!.value;
  if (!title.trim()) fail(`${name} title must not be empty.`, file, loc.line, body[0]!.column, source);
  const subtitle = body[1]?.value;
  return subtitle !== undefined
    ? { type, title, subtitle, durationMs, loc }
    : { type, title, durationMs, loc };
}

function parseChapter(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) fail('Chapter needs a name, for example Chapter "Checkout".', file, loc.line, loc.column, source);
  const name = rest.map((token) => token.value).join(" ");
  if (!name.trim()) fail("Chapter name must not be empty.", file, loc.line, loc.column, source);
  return { type: "chapter", name, loc };
}

function parseCue(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length === 0) fail('Cue needs a name, for example Cue "ready".', file, loc.line, loc.column, source);
  const name = rest.map((token) => token.value).join(" ");
  if (!name.trim()) fail("Cue name must not be empty.", file, loc.line, loc.column, source);
  return { type: "cue", name, loc };
}

function parseAudio(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  const first = rest[0];
  if (!first) {
    fail("Audio needs a file, for example Audio music.mp3 volume=0.3 fade=1s.", file, loc.line, loc.column, source);
  }
  let volume = 0.3;
  let fadeMs = 1000;
  let kind: "music" | "voice" = "music";
  let atCue: string | undefined;
  const seen = new Set<string>();
  for (const token of rest.slice(1)) {
    const eq = token.value.indexOf("=");
    if (token.value.startsWith("@") && token.value.length > 1) {
      if (seen.has("at")) fail("Audio cue is set more than once.", file, loc.line, token.column, source);
      seen.add("at");
      atCue = token.value.slice(1);
      continue;
    }
    if (token.value === "voice" || token.value === "music") {
      if (seen.has("kind")) fail("Audio kind is set more than once.", file, loc.line, token.column, source);
      seen.add("kind");
      kind = token.value;
      continue;
    }
    if (eq <= 0) {
      fail(
        `unexpected Audio argument '${token.value}'. Use volume=0.3, fade=1s, kind=voice, or at=<cue>.`,
        file,
        loc.line,
        token.column,
        source,
      );
    }
    const key = token.value.slice(0, eq).toLowerCase();
    const value = token.value.slice(eq + 1);
    if (seen.has(key)) fail(`Audio ${key}= is set more than once.`, file, loc.line, token.column, source);
    seen.add(key);
    if (key === "volume") {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) fail(`Audio volume must be a number, for example volume=0.3. Got '${value}'.`, file, loc.line, token.column, source);
      volume = parsed;
    } else if (key === "fade") {
      fadeMs = parseDuration(value, { line: loc.line, column: token.column }, file, source);
    } else if (key === "at") {
      if (!value.trim()) fail("Audio at= needs a cue name, for example at=ready.", file, loc.line, token.column, source);
      atCue = value;
    } else if (key === "kind") {
      if (value !== "music" && value !== "voice") {
        fail(`Audio kind must be music or voice. Got '${value}'.`, file, loc.line, token.column, source);
      }
      kind = value;
    } else {
      fail(`unknown Audio option '${key}'. Use volume=, fade=, kind=, or at=.`, file, loc.line, token.column, source);
    }
  }
  return atCue !== undefined
    ? { type: "audio", file: first.value, volume, fadeMs, kind, atCue, loc }
    : { type: "audio", file: first.value, volume, fadeMs, kind, loc };
}

function parseCompare(rest: Token[], loc: { line: number; column: number }, file: string, source: string): Statement {
  if (rest.length !== 1) {
    fail("Compare needs one before file, for example Compare before.png (or a .tape).", file, loc.line, rest[1]?.column ?? loc.column, source);
  }
  return { type: "compare", file: rest[0]!.value, loc };
}
