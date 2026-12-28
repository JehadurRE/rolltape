export type Target =
  | { kind: "text"; text: string; exact?: boolean; nth?: number | "last" }
  | { kind: "role"; role: string; name?: string; exact?: boolean; nth?: number | "last" }
  | { kind: "testid"; testid: string; exact?: boolean; nth?: number | "last" }
  | { kind: "css"; selector: string; exact?: boolean; nth?: number | "last" };

const ROLE_RE = /^role=([a-zA-Z][\w-]*)((?:\[[^\]]*\])*)$/;
const TESTID_RE = /^testid=(.+)$/;
// Trailing occurrence/exact options, space-separated so a CSS attribute
// selector like `#x[nth=1]` is never hijacked: `"Save" [nth=1]`,
// `#row [exact=true]`. Role targets also accept them inside the role
// brackets: role=button[name="Save" exact], role=button[name="Save"][nth=1].
const TRAILING_OPTION_RE = /\s+\[(exact(?:=(?:true|false))?|nth=(?:\d+|last))\]\s*$/i;

function looksLikeCss(value: string): boolean {
  if (/^[#.[>]/.test(value)) return true;
  if (value.includes(">") || value.includes(":") || value.includes("[")) return true;
  if (/^[a-z][\w-]*(\.[#\w-]+)+$/i.test(value)) return true;
  if (/^(html|body|button|input|textarea|a|div|span|section|form|label|h1|h2|h3|p|ul|li|img|nav|main|header|footer|select|option)$/i.test(value)) {
    return true;
  }
  return false;
}

function parseOption(
  raw: string,
  into: { exact?: boolean; nth?: number | "last" },
): boolean {
  const match = /^(exact|nth)(?:=(.+))?$/i.exec(raw.trim());
  if (!match) return false;
  const key = match[1]!.toLowerCase();
  const value = match[2]?.trim().toLowerCase();
  if (key === "exact") {
    if (into.exact === undefined) into.exact = value === undefined ? true : value === "true";
    return true;
  }
  if (value === "last") {
    if (into.nth === undefined) into.nth = "last";
    return true;
  }
  if (value !== undefined && /^\d+$/.test(value)) {
    if (into.nth === undefined) into.nth = Number(value);
    return true;
  }
  return false;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  const quote = trimmed[0];
  if ((quote === '"' || quote === "'") && trimmed.endsWith(quote) && trimmed.length >= 2) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function parseTarget(raw: string): Target {
  let trimmed = raw.trim();
  const options: { exact?: boolean; nth?: number | "last" } = {};
  // Outermost (trailing) options win over role-bracket options.
  for (;;) {
    const match = TRAILING_OPTION_RE.exec(trimmed);
    if (!match || !parseOption(match[1]!, options)) break;
    trimmed = trimmed.slice(0, match.index).trimEnd();
  }
  const role = ROLE_RE.exec(trimmed);
  if (role) {
    let name: string | undefined;
    const brackets = role[2] ?? "";
    for (const bracket of brackets.matchAll(/\[([^\]]*)\]/g)) {
      let content = bracket[1]!.trim();
      if (/^name=/i.test(content)) {
        content = content.slice("name=".length).trim();
        // `name="Save" exact`, `name=Save draft nth=1`: trailing bare
        // exact/nth options belong to the target, not the name.
        for (;;) {
          const tail = /\s+(exact(?:=(?:true|false))?|nth=(?:\d+|last))$/i.exec(content);
          if (!tail) break;
          const head = content.slice(0, tail.index).trimEnd();
          if (/^"[^"]*"$/.test(head) || /^'[^']*'$/.test(head) || !head.startsWith('"')) {
            if (!parseOption(tail[1]!, options)) break;
            content = head;
            continue;
          }
          break;
        }
        name = unquote(content);
      } else {
        parseOption(content, options);
      }
    }
    const target: Target = { kind: "role", role: role[1]!.toLowerCase(), ...options };
    if (name !== undefined && name.length > 0) target.name = name;
    return target;
  }
  const testid = TESTID_RE.exec(trimmed);
  if (testid?.[1]) return { kind: "testid", testid: testid[1], ...options };
  if (looksLikeCss(trimmed)) return { kind: "css", selector: trimmed, ...options };
  return { kind: "text", text: trimmed, ...options };
}

/**
 * Canonical key for a measured target box: the target as written, plus
 * any exact/nth occurrence options, so two clicks on repeated controls
 * (`"Save" nth=0` / `nth=1`) keep separate boxes. parseTarget reads the
 * suffix back.
 */
export function targetKey(
  target: string,
  options: { exact?: boolean; nth?: number | "last" } = {},
): string {
  let key = target;
  if (options.exact !== undefined) key += ` [exact=${options.exact}]`;
  if (options.nth !== undefined) key += ` [nth=${options.nth}]`;
  return key;
}

export function quoteTape(value: string): string {
  if (value.length === 0) return '""';
  if (/[\s"#']/.test(value) || looksLikeCss(value)) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return value;
}
