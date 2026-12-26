import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Locator, Page } from "playwright";
import {
  TapeError,
  effectiveColorScheme,
  parseTarget,
  type BBox,
  type RecordingTimeline,
  type TapeConfig,
} from "@rolltape/core";
import { launchBrowser, playwrightLocale } from "./browser.js";
import { clearCapture, readCapture, recordingCacheKey, writeCapture } from "./cache.js";
import { applyMasks } from "./mask.js";
import { MissingBoxError, expectedStateCount, simulateTimeline } from "./simulate.js";

export interface RecordResult {
  timeline: RecordingTimeline;
  fromCache: boolean;
  hash: string;
}

export async function recordTape(options: {
  config: TapeConfig;
  cacheDir: string;
  noCache?: boolean;
  verbose?: boolean;
  log?: (message: string) => void;
}): Promise<RecordResult> {
  const hash = recordingCacheKey(options.config);
  const log = options.log ?? (() => undefined);

  if (!options.noCache) {
    const cached = await readCapture(options.cacheDir, hash);
    if (cached) {
      try {
        const timeline = simulateTimeline({
          config: options.config,
          boxes: cached.boxes,
          states: cached.states,
          title: cached.title,
          url: cached.url,
        });
        log(`cache hit ${hash}`);
        return { timeline, fromCache: true, hash };
      } catch (error) {
        if (!(error instanceof MissingBoxError)) throw error;
        log(`cache incomplete for ${error.selector}, recording again`);
      }
    }
  }

  log(`cache miss ${hash}`);
  await clearCapture(options.cacheDir, hash);
  const dir = path.join(options.cacheDir, hash);
  const statesDir = path.join(dir, "states");
  await mkdir(statesDir, { recursive: true });

  try {
    const captured = await capture(options.config, statesDir, log);
    if (captured.states.length !== expectedStateCount(options.config.actions)) {
      throw new Error(
        `recorder captured ${captured.states.length} frames but the tape plan expected ${expectedStateCount(options.config.actions)}.`,
      );
    }
    await writeCapture(options.cacheDir, {
      version: 1,
      hash,
      width: options.config.width,
      height: options.config.height,
      scale: options.config.scale,
      title: captured.title,
      url: captured.url,
      boxes: captured.boxes,
      states: captured.states,
    });
    const timeline = simulateTimeline({
      config: options.config,
      boxes: captured.boxes,
      states: captured.states,
      title: captured.title,
      url: captured.url,
    });
    return { timeline, fromCache: false, hash };
  } catch (error) {
    await clearCapture(options.cacheDir, hash);
    throw error;
  }
}

async function capture(
  config: TapeConfig,
  statesDir: string,
  log: (message: string) => void,
): Promise<{ states: string[]; boxes: Record<string, BBox>; title: string; url: string }> {
  const browser = await launchBrowser(true);
  const states: string[] = [];
  const boxes: Record<string, BBox> = {};
  let title = "";
  let url = "";
  try {
    const scheme = config.colorScheme ?? effectiveColorScheme(config);
    const context = await browser.newContext({
      viewport: { width: config.width, height: config.height },
      deviceScaleFactor: config.scale,
      colorScheme: scheme === "no-preference" ? "light" : scheme,
      locale: playwrightLocale(config.locale),
      reducedMotion: "reduce",
    });
    await context.addInitScript(() => {
      const install = () => {
        if (document.getElementById("rolltape-deterministic")) return;
        const style = document.createElement("style");
        style.id = "rolltape-deterministic";
        style.textContent = `
          *, *::before, *::after {
            animation-duration: 0s !important;
            animation-delay: 0s !important;
            transition-duration: 0s !important;
            transition-delay: 0s !important;
            caret-color: transparent !important;
            scroll-behavior: auto !important;
          }
        `;
        document.documentElement.appendChild(style);
        document.documentElement.lang = document.documentElement.lang || "en";
      };
      if (document.documentElement) install();
      document.addEventListener("DOMContentLoaded", install);
    });
    const page = await context.newPage();

    const shoot = async () => {
      await applyMasks(page, config.masks);
      const file = path.join(statesDir, `${String(states.length).padStart(4, "0")}.png`);
      await page.screenshot({ path: file, type: "png", animations: "disabled" });
      states.push(file);
    };

    const measure = async (
      target: string,
      loc: { line: number; column: number },
      options?: { scroll?: boolean },
    ): Promise<BBox> => {
      const locator = resolveLocator(page, target);
      try {
        await locator.waitFor({ state: "visible", timeout: 10_000 });
        if (options?.scroll !== false) await locator.scrollIntoViewIfNeeded();
      } catch {
        await missing(page, config, target, loc);
      }
      const box = await locator.boundingBox();
      if (!box) await missing(page, config, target, loc);
      const measured = { x: box!.x, y: box!.y, width: box!.width, height: box!.height };
      boxes[target] = measured;
      return measured;
    };

    for (const action of config.actions) {
      switch (action.kind) {
        case "goto":
          log(`goto ${action.url}`);
          await page.goto(action.url, { waitUntil: "load", timeout: 45_000 });
          url = page.url();
          title = await page.title();
          await page.evaluate((locale) => {
            document.documentElement.lang = locale;
          }, config.locale);
          await shoot();
          break;
        case "click": {
          log(`click ${action.target}`);
          const box = await measure(action.target, action.loc);
          await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await shoot();
          break;
        }
        case "type": {
          log(`type ${action.target ?? "(focused)"}`);
          if (action.target) {
            const box = await measure(action.target, action.loc);
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            await shoot();
          }
          for (const char of action.text) {
            await page.keyboard.type(char);
            await shoot();
          }
          break;
        }
        case "key":
          log(`key ${action.key}`);
          await page.keyboard.press(action.key);
          await shoot();
          break;
        case "hover": {
          log(`hover ${action.target}`);
          const box = await measure(action.target, action.loc);
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await shoot();
          break;
        }
        case "scroll": {
          log(`scroll ${action.direction} ${action.amount}`);
          if (action.target) {
            const box = await measure(action.target, action.loc);
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          }
          const deltaY = action.direction === "down" ? action.amount : action.direction === "up" ? -action.amount : 0;
          const deltaX = action.direction === "right" ? action.amount : action.direction === "left" ? -action.amount : 0;
          await page.mouse.wheel(deltaX, deltaY);
          await page.waitForTimeout(40);
          await shoot();
          break;
        }
        case "wait": {
          if (!action.target && !action.text) break;
          log(`wait ${action.text ?? action.target}`);
          const locator = action.text
            ? page.getByText(action.text, { exact: false }).first()
            : resolveLocator(page, action.target!);
          try {
            await locator.waitFor({ state: "visible", timeout: action.timeoutMs });
          } catch {
            await missing(page, config, action.text ?? action.target ?? "element", action.loc);
          }
          await shoot();
          break;
        }
        case "zoom":
          log(`measure zoom ${action.target}`);
          await measure(action.target, action.loc);
          break;
        case "highlight":
          log(`measure highlight ${action.target}`);
          await measure(action.target, action.loc);
          break;
        case "drag": {
          log(`drag ${action.from} -> ${action.to}`);
          await measure(action.from, action.loc);
          await measure(action.to, action.loc);
          // Re-measure without scrolling: scrolling to the target may have
          // moved the source, and both boxes must describe one viewport.
          const from = await measure(action.from, action.loc, { scroll: false });
          const to = await measure(action.to, action.loc, { scroll: false });
          const fromX = from.x + from.width / 2;
          const fromY = from.y + from.height / 2;
          const toX = to.x + to.width / 2;
          const toY = to.y + to.height / 2;
          await page.mouse.move(fromX, fromY);
          await page.mouse.down();
          const steps = Math.max(8, Math.round(action.durationMs / 50));
          for (let step = 1; step <= steps; step++) {
            const u = step / steps;
            await page.mouse.move(fromX + (toX - fromX) * u, fromY + (toY - fromY) * u);
          }
          await page.mouse.up();
          await page.waitForTimeout(40);
          await shoot();
          break;
        }
        case "screenshot":
          await shoot();
          break;
        case "sleep":
        case "caption":
          break;
        default:
          break;
      }
    }
    return { states, boxes, title, url };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

function resolveLocator(page: Page, target: string): Locator {
  const parsed = parseTarget(target);
  switch (parsed.kind) {
    case "text":
      return page.getByText(parsed.text, { exact: true }).first();
    case "role":
      return (
        parsed.name
          ? page.getByRole(parsed.role as "button", { name: parsed.name })
          : page.getByRole(parsed.role as "button")
      ).first();
    case "testid":
      return page.getByTestId(parsed.testid).first();
    case "css":
      return page.locator(parsed.selector).first();
  }
}

async function missing(page: Page, config: TapeConfig, target: string, loc: { line: number; column: number }): Promise<never> {
  const suggestions = await page
    .evaluate(() => {
      const found: string[] = [];
      for (const el of document.querySelectorAll("button, a, [role], h1, h2, h3, label, summary")) {
        const text = (el.textContent || "").trim().replace(/\s+/g, " ");
        if (text && text.length <= 60 && !found.includes(text)) found.push(text);
        if (found.length >= 8) break;
      }
      return found;
    })
    .catch(() => [] as string[]);
  const hint = suggestions.length > 0 ? ` Did you mean ${suggestions.map((item) => `"${item}"`).join(", ")}?` : "";
  throw new TapeError(`selector not found: ${target}.${hint}`, {
    file: config.file,
    line: loc.line,
    column: loc.column,
  });
}
