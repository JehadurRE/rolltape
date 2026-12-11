import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright";
import { launchBrowser } from "./browser.js";

export interface RecordedDomEvent {
  type: "click" | "input" | "key";
  atom?: string;
  value?: string;
  key?: string;
}

export function eventsToTape(
  url: string,
  events: readonly RecordedDomEvent[],
  options?: { width?: number; height?: number },
): string {
  const width = options?.width ?? 1280;
  const height = options?.height ?? 800;
  const lines = [
    "Output demo.gif demo.png",
    `Set Width ${width}`,
    `Set Height ${height}`,
    "Set WindowFrame macos",
    "Set Cursor smooth",
    `Goto ${url}`,
  ];

  let pending: { atom: string; value: string } | null = null;
  const flush = () => {
    if (!pending) return;
    if (pending.value.length > 0) {
      lines.push(`Type ${pending.atom} ${JSON.stringify(pending.value)} 30ms`);
    }
    pending = null;
  };

  for (const event of events) {
    if (event.type === "input" && event.atom) {
      if (pending && pending.atom !== event.atom) flush();
      pending = { atom: event.atom, value: event.value ?? "" };
      continue;
    }
    flush();
    if (event.type === "click" && event.atom) lines.push(`Click ${event.atom}`);
    if (event.type === "key" && event.key) lines.push(`Key ${event.key}`);
  }
  flush();
  return `${lines.join("\n")}\n`;
}

const RECORD_INIT = `(() => {
  const push = (data) => {
    const fn = window.__rolltapePush;
    if (typeof fn === "function") void fn(data);
  };
  const visible = (el) => (el.innerText || el.textContent || "").trim().replace(/\\s+/g, " ");
  const uniqueText = (el) => {
    const text = visible(el);
    if (!text || text.length > 48) return null;
    const nodes = document.querySelectorAll("button, a, [role='button'], label, summary, h1, h2, h3");
    const hits = [];
    for (const node of nodes) {
      if (visible(node) === text) hits.push(node);
    }
    if (hits.length === 1 && hits[0] === el) return text;
    return null;
  };
  const implicitRole = (el) => {
    const tag = el.tagName;
    if (tag === "BUTTON") return "button";
    if (tag === "A") return "link";
    if (tag === "TEXTAREA") return "textbox";
    if (tag === "INPUT") return "textbox";
    if (tag === "H1" || tag === "H2" || tag === "H3") return "heading";
    return el.getAttribute("role");
  };
  const cssPath = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.body) {
      if (node.id) {
        parts.unshift("#" + CSS.escape(node.id));
        break;
      }
      let part = node.tagName.toLowerCase();
      const parent = node.parentElement;
      if (parent) {
        const siblings = [...parent.children].filter((child) => child.tagName === node.tagName);
        if (siblings.length > 1) part += ":nth-of-type(" + (siblings.indexOf(node) + 1) + ")";
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(" > ");
  };
  const atomFor = (el) => {
    if (!(el instanceof Element)) return null;
    const field = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
    const text = uniqueText(el);
    if (text && !field) return JSON.stringify(text);
    const role = implicitRole(el);
    const name = el.getAttribute("aria-label") || text || "";
    if (role && name && !field && name.length <= 48) return "role=" + role + "[name=" + JSON.stringify(name) + "]";
    const testid = el.getAttribute("data-testid");
    if (testid) return "[data-testid=" + JSON.stringify(testid) + "]";
    if (el.id) return "#" + CSS.escape(el.id);
    return cssPath(el);
  };
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const el = target.closest("button, a, input, textarea, select, label, summary, h1, h2, h3, [role]") || target;
    const atom = atomFor(el);
    if (!atom) return;
    push({ type: "click", atom });
  }, true);
  document.addEventListener("input", (event) => {
    const el = event.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    if (el instanceof HTMLInputElement && el.type === "password") return;
    const atom = atomFor(el);
    if (!atom) return;
    push({ type: "input", atom, value: el.value });
  }, true);
  document.addEventListener("keydown", (event) => {
    const special = ["Enter", "Tab", "Escape", "Backspace", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    const chord = event.metaKey || event.ctrlKey || event.altKey;
    if (!special.includes(event.key) && !chord) return;
    if (event.key === "Meta" || event.key === "Control" || event.key === "Alt" || event.key === "Shift") return;
    const parts = [];
    if (event.metaKey) parts.push("Meta");
    if (event.ctrlKey) parts.push("Control");
    if (event.altKey) parts.push("Alt");
    if (event.shiftKey && event.key.length !== 1) parts.push("Shift");
    const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
    parts.push(key);
    push({ type: "key", key: parts.join("+") });
  }, true);
})();`;

export async function recordToTape(options: {
  url: string;
  output: string;
  headless?: boolean;
  width?: number;
  height?: number;
  script?: (page: Page) => Promise<void>;
}): Promise<string> {
  const width = options.width ?? 1280;
  const height = options.height ?? 800;
  const events: RecordedDomEvent[] = [];
  const browser = await launchBrowser(options.headless ?? false);
  try {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.exposeBinding("__rolltapePush", async (_source, data: RecordedDomEvent) => {
      events.push(data);
    });
    await page.addInitScript(RECORD_INIT);
    await page.goto(options.url, { waitUntil: "load", timeout: 45_000 });
    if (options.script) {
      await options.script(page);
      await page.waitForTimeout(80);
    } else {
      await new Promise<void>((resolve) => {
        page.once("close", () => resolve());
        browser.once("disconnected", () => resolve());
      });
    }
    const tape = eventsToTape(page.url() || options.url, events, { width, height });
    await mkdir(path.dirname(options.output), { recursive: true });
    await writeFile(options.output, tape);
    return tape;
  } finally {
    await browser.close().catch(() => undefined);
  }
}
