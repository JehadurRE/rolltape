export type Target =
  | { kind: "text"; text: string }
  | { kind: "role"; role: string; name?: string }
  | { kind: "testid"; testid: string }
  | { kind: "css"; selector: string };

const ROLE_RE = /^role=([a-zA-Z][\w-]*)(?:\[name=(?:"([^"]*)"|'([^']*)'|([^\]]+))\])?$/;
const TESTID_RE = /^testid=(.+)$/;

function looksLikeCss(value: string): boolean {
  if (/^[#.[>]/.test(value)) return true;
  if (value.includes(">") || value.includes(":") || value.includes("[")) return true;
  if (/^[a-z][\w-]*(\.[#\w-]+)+$/i.test(value)) return true;
  if (/^(html|body|button|input|textarea|a|div|span|section|form|label|h1|h2|h3|p|ul|li|img|nav|main|header|footer|select|option)$/i.test(value)) {
    return true;
  }
  return false;
}

export function parseTarget(raw: string): Target {
  const trimmed = raw.trim();
  const role = ROLE_RE.exec(trimmed);
  if (role) {
    const name = role[2] ?? role[3] ?? role[4];
    const target: Target = { kind: "role", role: role[1]!.toLowerCase() };
    if (name !== undefined && name.length > 0) {
      return { kind: "role", role: role[1]!.toLowerCase(), name };
    }
    return target;
  }
  const testid = TESTID_RE.exec(trimmed);
  if (testid?.[1]) return { kind: "testid", testid: testid[1] };
  if (looksLikeCss(trimmed)) return { kind: "css", selector: trimmed };
  return { kind: "text", text: trimmed };
}

export function quoteTape(value: string): string {
  if (value.length === 0) return '""';
  if (/[\s"#']/.test(value) || looksLikeCss(value)) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  }
  return value;
}
