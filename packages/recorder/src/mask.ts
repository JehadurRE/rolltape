import type { Page } from "playwright";

export interface SensitiveRule {
  name: string;
  source: string;
}

/** Patterns applied before every captured frame. Shared by node tests and the page script. */
export const SENSITIVE_RULES: readonly SensitiveRule[] = [
  { name: "email", source: String.raw`[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}` },
  { name: "openai", source: String.raw`\bsk-[A-Za-z0-9_\-]{10,}\b` },
  { name: "github", source: String.raw`\bgh[pousr]_[A-Za-z0-9]{16,}\b` },
  { name: "github_pat", source: String.raw`\bgithub_pat_[A-Za-z0-9_]{16,}\b` },
  { name: "google", source: String.raw`\bAIza[0-9A-Za-z\-_]{20,}\b` },
  { name: "slack", source: String.raw`\bxox[baprs]-[A-Za-z0-9\-]{10,}\b` },
  { name: "aws", source: String.raw`\bAKIA[0-9A-Z]{16}\b` },
  { name: "gitlab", source: String.raw`\bglpat-[A-Za-z0-9\-_]{10,}\b` },
  { name: "stripe", source: String.raw`\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}\b` },
  { name: "npm", source: String.raw`\bnpm_[A-Za-z0-9]{20,}\b` },
];

export interface SensitiveMatch {
  kind: string;
  start: number;
  end: number;
  value: string;
}

export function findSensitiveMatches(text: string): SensitiveMatch[] {
  const found: SensitiveMatch[] = [];
  for (const rule of SENSITIVE_RULES) {
    const re = new RegExp(rule.source, "g");
    for (const match of text.matchAll(re)) {
      if (match.index === undefined) continue;
      found.push({
        kind: rule.name,
        start: match.index,
        end: match.index + match[0].length,
        value: match[0],
      });
    }
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: SensitiveMatch[] = [];
  let cursor = 0;
  for (const item of found) {
    if (item.start < cursor) continue;
    kept.push(item);
    cursor = item.end;
  }
  return kept;
}

export function containsSensitive(text: string): boolean {
  return findSensitiveMatches(text).length > 0;
}

export async function applyMasks(page: Page, selectors: readonly string[]): Promise<void> {
  await page.evaluate(
    ({ rules, selectors: extra }) => {
      const patterns = rules.map((rule) => ({ name: rule.name, re: new RegExp(rule.source, "g") }));

      const redact = (el: Element) => {
        if (!(el instanceof HTMLElement)) return;
        if (el.getAttribute("data-rolltape-masked") === "1") return;
        el.setAttribute("data-rolltape-masked", "1");
        // Opaque pill, then a blur. The fill matches the blur color so the
        // secret cannot be recovered by sharpening the frame.
        el.style.setProperty("display", "inline-block", "important");
        el.style.setProperty("background-color", "#6b7280", "important");
        el.style.setProperty("color", "#6b7280", "important");
        el.style.setProperty("text-shadow", "none", "important");
        el.style.setProperty("border-radius", "8px", "important");
        el.style.setProperty("box-shadow", "0 0 0 6px #6b7280", "important");
        el.style.setProperty("filter", "blur(6px)", "important");
        el.style.setProperty("-webkit-text-security", "disc", "important");
        el.style.setProperty("caret-color", "transparent", "important");
      };

      const matchesIn = (value: string): { start: number; end: number }[] => {
        const found: { start: number; end: number }[] = [];
        for (const pattern of patterns) {
          pattern.re.lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = pattern.re.exec(value))) {
            if (match.index === undefined) break;
            found.push({ start: match.index, end: match.index + match[0].length });
            if (match[0].length === 0) pattern.re.lastIndex += 1;
          }
        }
        found.sort((a, b) => a.start - b.start);
        const kept: { start: number; end: number }[] = [];
        let cursor = 0;
        for (const item of found) {
          if (item.start < cursor) continue;
          kept.push(item);
          cursor = item.end;
        }
        return kept;
      };

      document
        .querySelectorAll('input[type="password"], input[type="email"], input[autocomplete*="password"]')
        .forEach(redact);

      for (const selector of extra) {
        try {
          document.querySelectorAll(selector).forEach(redact);
        } catch {
          // Invalid selectors are reported by the validator's caller; skip here.
        }
      }

      const root = document.body;
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const hits: { node: Text; ranges: { start: number; end: number }[] }[] = [];
      let current: Node | null;
      while ((current = walker.nextNode())) {
        if (!(current instanceof Text)) continue;
        const parent = current.parentElement;
        if (!parent || parent.closest("[data-rolltape-masked]")) continue;
        const value = current.nodeValue ?? "";
        if (!value.trim()) continue;
        const ranges = matchesIn(value);
        if (ranges.length > 0) hits.push({ node: current, ranges });
      }

      for (const hit of hits) {
        const value = hit.node.nodeValue ?? "";
        const parent = hit.node.parentNode;
        if (!parent) continue;
        const frag = document.createDocumentFragment();
        let offset = 0;
        for (const range of hit.ranges) {
          if (range.start > offset) frag.append(value.slice(offset, range.start));
          const span = document.createElement("span");
          span.setAttribute("data-rolltape-mask", "auto");
          span.textContent = value.slice(range.start, range.end);
          frag.append(span);
          redact(span);
          offset = range.end;
        }
        if (offset < value.length) frag.append(value.slice(offset));
        parent.replaceChild(frag, hit.node);
      }
    },
    { rules: SENSITIVE_RULES.map((rule) => ({ name: rule.name, source: rule.source })), selectors: [...selectors] },
  );
}
