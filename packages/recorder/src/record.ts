import { access, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { devices, type BrowserContext, type Locator, type Page } from "playwright";
import {
  DEVICE_PRESETS,
  TapeError,
  effectiveColorScheme,
  parseTarget,
  targetKey,
  tapeFileRefLabel,
  tapeFileRefs,
  type Action,
  type BBox,
  type RecordingTimeline,
  type TapeConfig,
} from "@rolltape/core";
import { launchBrowser, playwrightLocale } from "./browser.js";
import { CACHE_VERSION, clearCapture, readCapture, recordingCacheKey, resolveTapePath, writeCapture } from "./cache.js";
import { applyMasks } from "./mask.js";
import { MissingBoxError, expectedStateCount, simulateTimeline, type ContinuousCapture } from "./simulate.js";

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
  /** Trusted local opt-in: let Upload/Mock/MockHar/Set Font read outside the tape directory. */
  allowOutsidePaths?: boolean;
  log?: (message: string) => void;
}): Promise<RecordResult> {
  const pathOptions = { allowOutsidePaths: options.allowOutsidePaths };
  await assertTapeFiles(options.config, pathOptions);
  const hash = recordingCacheKey(options.config, pathOptions);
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
          continuous: cached.continuous,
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
    const captured = await capture(options.config, statesDir, log, options.allowOutsidePaths);
    if (captured.states.length !== expectedStateCount(options.config.actions)) {
      throw new Error(
        `recorder captured ${captured.states.length} frames but the tape plan expected ${expectedStateCount(options.config.actions)}.`,
      );
    }
    await writeCapture(options.cacheDir, {
      version: CACHE_VERSION,
      hash,
      width: options.config.width,
      height: options.config.height,
      scale: options.config.scale,
      title: captured.title,
      url: captured.url,
      boxes: captured.boxes,
      states: captured.states,
      ...(captured.continuous ? { continuous: captured.continuous } : {}),
    });
    const timeline = simulateTimeline({
      config: options.config,
      boxes: captured.boxes,
      states: captured.states,
      title: captured.title,
      url: captured.url,
      continuous: captured.continuous,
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
  allowOutsidePaths?: boolean,
): Promise<{ states: string[]; boxes: Record<string, BBox>; title: string; url: string; continuous?: ContinuousCapture }> {
  const browser = await launchBrowser(true);
  const states: string[] = [];
  const boxes: Record<string, BBox> = {};
  let title = "";
  let url = "";
  try {
    const scheme = config.colorScheme ?? effectiveColorScheme(config);
    const context = await browser.newContext(deviceContextOptions(config, scheme));
    if ((config.capture ?? "steps") !== "continuous") await context.addInitScript(() => {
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

    const continuousMode = (config.capture ?? "steps") === "continuous";
    const continuous: ContinuousCapture = { waits: {} };
    let continuousCount = 0;
    let lastMaskedUrl = "";
    const shootTo = async (file: string) => {
      await withNavigationRetry(page, async () => {
        // A click may have started a full-page redirect: let the new
        // document arrive (bounded) before evaluating/screenshotting.
        await page.waitForLoadState("domcontentloaded", { timeout: 2_000 }).catch(() => undefined);
        await applyMasks(page, config.masks);
        lastMaskedUrl = page.url();
        await page.screenshot({
          path: file,
          type: "png",
          animations: continuousMode ? "allow" : "disabled",
          timeout: 10_000,
        });
      });
    };
    const shoot = async () => {
      const file = path.join(statesDir, `${String(states.length).padStart(4, "0")}.png`);
      await shootTo(file);
      states.push(file);
    };
    // Intermediate continuous frame: no load-state wait, so loading /
    // scrolling / navigation states are sampled as they happen. Masks
    // still apply first; a frame whose mask pass races a navigation is
    // dropped rather than captured unmasked.
    const shootSample = async (file: string) => {
      // evaluate() hangs while a navigation is pending (the loading
      // state we want to sample), so race the mask pass. On timeout /
      // context loss, only capture when the visible document is the
      // already-masked one (or about:blank); a fresh unmasked document
      // frame is dropped instead.
      const masked = await Promise.race([
        applyMasks(page, config.masks).then(
          () => true,
          () => false,
        ),
        page.waitForTimeout(300).then(() => false),
      ]).catch(() => false);
      if (masked) lastMaskedUrl = page.url();
      else if (
        lastMaskedUrl !== "" &&
        page.url() !== "about:blank" &&
        page.url() !== lastMaskedUrl
      ) {
        // First navigation (nothing masked yet): the visible document
        // is still the blank/previous one while evaluate hangs, so the
        // loading frame is safe to keep.
        throw new Error("sample frame dropped: masks not applied to the new document yet");
      }
      try {
        await page.screenshot({ path: file, type: "png", animations: "allow", timeout: 3_000 });
      } catch (error) {
        // CDP can refuse a screenshot mid-navigation ("Unable to
        // capture screenshot" / detach); one short retry usually lands
        // the loading frame instead of dropping it.
        if (!isNavigationError(error)) throw error;
        await page.waitForTimeout(120).catch(() => undefined);
        await page.screenshot({ path: file, type: "png", animations: "allow", timeout: 3_000 });
      }
    };
    // Continuous capture: sample real frames while a Wait/Sleep runs so
    // intermediate transitions and browser pacing survive the export.
    const sampleDuring = async (actionIndex: number, run: () => Promise<void>): Promise<void> => {
      const started = Date.now();
      const frames: { offsetMs: number; file: string }[] = [];
      let done = false;
      const task = run().finally(() => {
        done = true;
      });
      while (!done) {
        await Promise.race([task, page.waitForTimeout(200).catch(() => undefined)]);
        if (done) break;
        const file = path.join(statesDir, `cont-${String(continuousCount++).padStart(4, "0")}.png`);
        const offsetMs = Date.now() - started;
        try {
          await shootSample(file);
          frames.push({ offsetMs, file });
        } catch {
          // A frame lost to a navigation race is not fatal in
          // continuous mode; the final state still captures cleanly.
        }
      }
      await task;
      continuous.waits[actionIndex] = { durationMs: Math.max(1, Date.now() - started), frames };
    };

    const measure = async (
      target: string,
      loc: { line: number; column: number },
      options?: { scroll?: boolean; exact?: boolean; nth?: number | "last" },
    ): Promise<BBox> => {
      const key = targetKey(target, options ?? {});
      const base = resolveLocator(page, key);
      const parsed = parseTarget(key);
      // Wait for at least one visible match, polling so a hidden first
      // match does not mask a visible later one. Context loss during a
      // redirect retries against the new document.
      let visible: number[] = [];
      const deadline = Date.now() + 10_000;
      for (;;) {
        visible = await withNavigationRetry(page, () => visibleIndices(base)).catch(() => [] as number[]);
        if (visible.length > 0 || Date.now() >= deadline) break;
        await page.waitForTimeout(100).catch(() => undefined);
      }
      if (visible.length === 0) await missing(page, config, target, loc);
      if (parsed.nth === undefined && visible.length > 1) {
        throw new TapeError(
          `ambiguous selector: ${target} matches ${visible.length} visible elements. ` +
            `Add nth=<0-based occurrence> (or nth=last), exact=true for an exact accessible name, ` +
            `or a more specific role=/testid=/CSS target instead of clicking the first match.`,
          { file: config.file, line: loc.line, column: loc.column },
        );
      }
      const chosen =
        parsed.nth === undefined
          ? visible[0]!
          : parsed.nth === "last"
            ? visible[visible.length - 1]!
            : visible[parsed.nth];
      if (chosen === undefined) {
        throw new TapeError(
          `selector occurrence out of range: ${target} nth=${parsed.nth} but only ${visible.length} visible element(s) match.`,
          { file: config.file, line: loc.line, column: loc.column },
        );
      }
      const locator = base.nth(chosen);
      if (options?.scroll !== false) {
        await withNavigationRetry(page, () => locator.scrollIntoViewIfNeeded()).catch(() => undefined);
      }
      const box = await withNavigationRetry(page, () => locator.boundingBox()).catch(() => null);
      if (!box) await missing(page, config, target, loc);
      const measured = { x: box!.x, y: box!.y, width: box!.width, height: box!.height };
      // boundingBox() and page.mouse share the layout-viewport coordinate
      // space. On a mobile device (isMobile) a page without a viewport
      // meta lays out ~980 CSS px wide and Chromium scales that into the
      // device viewport (visualViewport.scale = 393/980 on iphone-15), so
      // the captured screenshot shows the box scaled by that factor.
      // Store the box in captured-frame coordinates (config.width x
      // config.height) for the timeline/compositor/hotspots, but return
      // the unscaled box: mouse input must stay in layout coordinates or
      // the click itself would miss.
      const visualScale = await page
        .evaluate(() => window.visualViewport?.scale ?? 1)
        .catch(() => 1);
      boxes[key] = toFrameBox(measured, visualScale);
      return measured;
    };

    let actionIndex = -1;
    for (const action of config.actions) {
      actionIndex += 1;
      switch (action.kind) {
        case "goto":
          log(`goto ${action.url}`);
          if (continuousMode) {
            await sampleDuring(actionIndex, () =>
              page.goto(action.url, { waitUntil: "load", timeout: 45_000 }).then(() => undefined),
            );
          } else {
            await page.goto(action.url, { waitUntil: "load", timeout: 45_000 });
          }
          url = page.url();
          title = await withNavigationRetry(page, () => page.title());
          await withNavigationRetry(page, () =>
            page.evaluate((locale) => {
              document.documentElement.lang = locale;
            }, config.locale),
          ).catch(() => undefined);
          await shoot();
          break;
        case "click": {
          log(`click ${action.target}`);
          const box = await measure(action.target, action.loc, action);
          const runClick = async () => {
            await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
            await awaitClickDestination(page, config, action);
            if (continuousMode && !action.waitUrl && !action.waitTarget) {
              // Retain post-click loading/transition states briefly.
              await page.waitForLoadState("domcontentloaded", { timeout: 2_000 }).catch(() => undefined);
              await page.waitForTimeout(250).catch(() => undefined);
            }
          };
          if (continuousMode) await sampleDuring(actionIndex, runClick);
          else await runClick();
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
          const box = await measure(action.target, action.loc, action);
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
          if (continuousMode) {
            await sampleDuring(actionIndex, async () => {
              await page.mouse.wheel(deltaX, deltaY);
              // Sample the scroll motion itself, not just the landing.
              await page.waitForTimeout(400);
            });
          } else {
            await page.mouse.wheel(deltaX, deltaY);
            await page.waitForTimeout(40);
          }
          await shoot();
          break;
        }
        case "wait": {
          if (!action.target && !action.text) {
            if (continuousMode && action.timeoutMs > 0) {
              await sampleDuring(actionIndex, () => page.waitForTimeout(action.timeoutMs));
            }
            break;
          }
          log(`wait ${action.text ?? action.target}`);
          const locator = action.text
            ? page.getByText(action.text, { exact: false }).first()
            : nthLocator(resolveLocator(page, action.target!), parseTarget(action.target!).nth);
          try {
            if (continuousMode) {
              await sampleDuring(actionIndex, () =>
                locator.waitFor({ state: "visible", timeout: action.timeoutMs }),
              );
            } else {
              await locator.waitFor({ state: "visible", timeout: action.timeoutMs });
            }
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
        case "upload": {
          log(`upload ${action.files.join(", ")} -> ${action.target}`);
          const base = resolveLocator(page, action.target);
          const parsedUpload = parseTarget(action.target);
          const locator = nthLocator(base, parsedUpload.nth);
          try {
            // Hidden file inputs are the norm (a styled button triggers
            // them), so wait for attached, not visible.
            await base.first().waitFor({ state: "attached", timeout: 10_000 });
            const attached = await base.count();
            if (parsedUpload.nth === undefined && attached > 1) {
              throw new TapeError(
                `ambiguous selector: ${action.target} matches ${attached} elements. Add nth=<0-based occurrence> or a more specific target.`,
                { file: config.file, line: action.loc.line, column: action.loc.column },
              );
            }
            await locator.setInputFiles(
              action.files.map((file) =>
                resolveTapePath(config, file, { allowOutsidePaths, label: "Upload file", loc: action.loc }),
              ),
            );
          } catch (error) {
            if (error instanceof TapeError) throw error;
            const detail = error instanceof Error ? error.message.split("\n")[0] : String(error);
            throw new TapeError(
              `Upload could not set files on ${action.target}. The target must be an <input type="file"> (hidden is fine). ${detail}`,
              { file: config.file, line: action.loc.line, column: action.loc.column },
            );
          }
          await page.waitForTimeout(40);
          await shoot();
          break;
        }
        case "mock":
          log(`mock ${action.method} ${action.pattern} -> ${action.status}`);
          await installMock(context, config, action, allowOutsidePaths);
          break;
        case "mockHar":
          log(`mockHar ${action.file}`);
          await context.routeFromHAR(
            resolveTapePath(config, action.file, { allowOutsidePaths, label: "MockHar file", loc: action.loc }),
            { notFound: "fallback" },
          );
          break;
        case "sleep":
          if (continuousMode && action.ms > 0) {
            await sampleDuring(actionIndex, () => page.waitForTimeout(action.ms));
          }
          break;
        case "caption":
        case "chapter":
        case "cue":
          // Chapters/cues are timeline marks; they capture no state.
          break;
        default:
          break;
      }
    }
    return { states, boxes, title, url, ...(continuousMode ? { continuous } : {}) };
  } finally {
    await browser.close().catch(() => undefined);
  }
}

/** True for Playwright errors caused by a navigation destroying the execution context. */
export function isNavigationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /execution context was destroyed|most likely because of a navigation|frame was detached|navigation.*interrupted|page\.screenshot: Timeout|not attached to an active page|session closed|target closed|cannot find context with specified id|no frame with given id|context.*destroyed|detached from (the )?page|page.*has been closed|unable to capture screenshot/i.test(
    message,
  );
}

/**
 * Run a page operation that can race a click-triggered full-page
 * redirect (form submit -> redirect): on a navigation-destroyed
 * context, wait bounded for the new document to load/settle and
 * retry cleanly instead of aborting the capture.
 */
export async function withNavigationRetry<T>(
  page: Pick<Page, "waitForLoadState" | "waitForTimeout">,
  run: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      if (!isNavigationError(error) || attempt === attempts - 1) throw error;
      // Wait for the new document to arrive and settle, then retry the
      // evaluate/screenshot against it.
      await page.waitForLoadState("domcontentloaded", { timeout: 5_000 }).catch(() => undefined);
      await page.waitForLoadState("load", { timeout: 5_000 }).catch(() => undefined);
      await page.waitForTimeout(50).catch(() => undefined);
    }
  }
  throw lastError;
}

/**
 * Map a layout-viewport box (Playwright boundingBox/mouse space) into
 * captured-frame coordinates by the visual viewport scale. The scale is
 * 1 on desktop and on mobile pages with a viewport meta; without the
 * meta Chromium lays out ~980px wide scaled into the device viewport,
 * so e.g. iphone-15 reports 393/980 and a box at layout x=700 lands at
 * frame x=280.7 of the 393px-wide screenshot. Invalid scales fall back
 * to 1 (no mapping) rather than corrupting the box.
 */
export function toFrameBox(box: BBox, visualScale: number): BBox {
  const scale = Number.isFinite(visualScale) && visualScale > 0 ? visualScale : 1;
  if (scale === 1) return { ...box };
  return {
    x: box.x * scale,
    y: box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

/** Base locator for a target (all matches; exact/nth applied by callers). */
function resolveLocator(page: Page, target: string): Locator {
  const parsed = parseTarget(target);
  switch (parsed.kind) {
    case "text":
      // Text targets are exact by default; exact=false opts into substring.
      return page.getByText(parsed.text, { exact: parsed.exact ?? true });
    case "role":
      return parsed.name
        ? page.getByRole(parsed.role as "button", { name: parsed.name, exact: parsed.exact ?? false })
        : page.getByRole(parsed.role as "button");
    case "testid":
      return page.getByTestId(parsed.testid);
    case "css":
      return page.locator(parsed.selector);
  }
}

function nthLocator(base: Locator, nth: number | "last" | undefined): Locator {
  if (nth === undefined) return base.first();
  return nth === "last" ? base.last() : base.nth(nth);
}

/** Indices (among all matches) of the currently visible matches. */
export async function visibleIndices(base: Locator): Promise<number[]> {
  const flags = await base.evaluateAll((elements) =>
    elements.map((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    }),
  );
  const indices: number[] = [];
  flags.forEach((visible, index) => {
    if (visible) indices.push(index);
  });
  return indices;
}

type ClickAction = Extract<Action, { kind: "click" }>;

/**
 * URL glob to RegExp: `**` crosses path segments, `*` stays inside
 * one, `?` is one character. A pattern without a query/hash also
 * matches when the destination carries one, so a done-page glob
 * also matches the same path with a query string.
 */
export function globToRegExp(pattern: string): RegExp {
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i]!;
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        source += ".*";
        i += 1;
        if (pattern[i + 1] === "/") {
          i += 1;
          source += "/?";
        }
      } else source += "[^/]*";
    } else if (ch === "?") source += ".";
    else source += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  const suffix = /[?#]/.test(pattern) || pattern.endsWith("*") ? "" : "(?:[?#].*)?";
  return new RegExp(`^${source}${suffix}$`);
}

/**
 * Optional post-click destination await: wait-url=<pattern> (Playwright
 * glob when it contains *, a /regex/, or a plain substring) and/or
 * wait=<selector> (visible), before the next snapshot is taken.
 */
export async function awaitClickDestination(
  page: Page,
  config: TapeConfig,
  action: ClickAction,
): Promise<void> {
  const timeout = action.waitTimeoutMs ?? 15_000;
  if (action.waitUrl) {
    const pattern = action.waitUrl;
    try {
      if (/^\/.+\/[a-z]*$/i.test(pattern)) {
        const flags = pattern.slice(pattern.lastIndexOf("/") + 1);
        await page.waitForURL(new RegExp(pattern.slice(1, pattern.lastIndexOf("/")), flags), { timeout });
      } else if (pattern.includes("*")) {
        await page.waitForURL(globToRegExp(pattern), { timeout });
      } else {
        await page.waitForURL((url) => url.href.includes(pattern), { timeout });
      }
    } catch {
      throw new TapeError(
        `Click wait-url=${pattern} did not match within ${timeout}ms (current URL: ${page.url()}).`,
        { file: config.file, line: action.loc.line, column: action.loc.column },
      );
    }
    await page.waitForLoadState("domcontentloaded", { timeout: 5_000 }).catch(() => undefined);
  }
  if (action.waitTarget) {
    const locator = nthLocator(resolveLocator(page, action.waitTarget), parseTarget(action.waitTarget).nth);
    try {
      await withNavigationRetry(page, () => locator.waitFor({ state: "visible", timeout }));
    } catch {
      throw new TapeError(
        `Click wait=${action.waitTarget} was not visible within ${timeout}ms after clicking ${action.target}.`,
        { file: config.file, line: action.loc.line, column: action.loc.column },
      );
    }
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

/**
 * Upload files, Mock fixtures, HAR files, and a Set Font file must exist
 * before recording (or a cache hit) — reported at the tape position that
 * named them, resolved relative to the tape file and confined to the tape
 * directory unless `allowOutsidePaths` is set.
 */
export async function assertTapeFiles(
  config: TapeConfig,
  options: { allowOutsidePaths?: boolean } = {},
): Promise<void> {
  for (const ref of tapeFileRefs(config)) {
    const label = tapeFileRefLabel(ref.kind);
    // Confinement first: an escaping path is a positioned error even when
    // the outside file exists (and before anything reads it).
    const resolved = resolveTapePath(config, ref.file, {
      allowOutsidePaths: options.allowOutsidePaths,
      label,
      loc: ref.loc,
    });
    try {
      await access(resolved);
    } catch {
      throw new TapeError(`${label} not found: ${ref.file} (looked for ${resolved}). Paths are relative to the tape file.`, {
        file: config.file,
        line: ref.loc.line,
        column: ref.loc.column,
      });
    }
  }
}

type MockAction = Extract<Action, { kind: "mock" }>;

/**
 * Stub one route with context.route + route.fulfill. Mocks declared
 * before the first Goto are installed as the tape runs, i.e. before
 * navigation; a later Mock applies from that point and overrides an
 * earlier stub for the same pattern. Request headers are never logged.
 */
async function installMock(
  context: BrowserContext,
  config: TapeConfig,
  action: MockAction,
  allowOutsidePaths?: boolean,
): Promise<void> {
  let body: string | undefined;
  if (action.body?.kind === "inline") body = action.body.json;
  else if (action.body?.kind === "file")
    body = await readFile(
      resolveTapePath(config, action.body.file, { allowOutsidePaths, label: "Mock fixture", loc: action.loc }),
      "utf8",
    );
  await context.route(action.pattern, async (route) => {
    if (action.method !== "*" && route.request().method().toUpperCase() !== action.method) {
      await route.fallback();
      return;
    }
    if (action.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, action.delayMs));
    if (action.status === 204 || action.status === 304 || body === undefined) {
      await route.fulfill({ status: action.status });
    } else {
      await route.fulfill({ status: action.status, contentType: "application/json", body });
    }
  });
}

/**
 * Browser context options for a tape. With `Set Device`, the mobile user
 * agent, touch, and isMobile come from Playwright's `devices` entry for
 * the preset; viewport and density stay the tape's (the preset filled
 * them in during validation, explicit Set Width/Height/Scale win).
 */
export function deviceContextOptions(
  config: Pick<TapeConfig, "width" | "height" | "scale" | "locale" | "device">,
  scheme: string,
): {
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  colorScheme: "light" | "dark" | "no-preference";
  locale: string;
  reducedMotion: "reduce";
  userAgent?: string;
  hasTouch?: boolean;
  isMobile?: boolean;
} {
  const options: ReturnType<typeof deviceContextOptions> = {
    viewport: { width: config.width, height: config.height },
    deviceScaleFactor: config.scale,
    // Neutral unless Set ColorScheme says otherwise: Set Theme must
    // never leak into the website's prefers-color-scheme.
    colorScheme: scheme === "dark" || scheme === "light" ? scheme : "no-preference",
    locale: playwrightLocale(config.locale),
    reducedMotion: "reduce",
  };
  if (config.device) {
    const preset = devices[DEVICE_PRESETS[config.device].playwrightDevice];
    if (preset) {
      options.userAgent = preset.userAgent;
      options.hasTouch = preset.hasTouch;
      options.isMobile = preset.isMobile;
    }
  }
  return options;
}
