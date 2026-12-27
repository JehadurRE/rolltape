import type { Action, BBox, RecordingTimeline, TapeConfig } from "@rolltape/core";
import { effectiveColorScheme } from "@rolltape/core";
import { TIMING, moveDuration } from "./timing.js";

export class MissingBoxError extends Error {
  readonly selector: string;

  constructor(selector: string) {
    super(`no measured box for selector ${selector}`);
    this.name = "MissingBoxError";
    this.selector = selector;
  }
}

export function expectedStateCount(actions: readonly Action[]): number {
  let count = 0;
  for (const action of actions) {
    switch (action.kind) {
      case "goto":
      case "click":
      case "key":
      case "hover":
      case "scroll":
      case "drag":
      case "screenshot":
      case "upload":
        count += 1;
        break;
      case "wait":
        if (action.target || action.text) count += 1;
        break;
      case "type":
        count += action.text.length + (action.target ? 1 : 0);
        break;
      default:
        break;
    }
  }
  return count;
}

export function simulateTimeline(options: {
  config: TapeConfig;
  boxes: Record<string, BBox>;
  states: readonly string[];
  title?: string;
  url?: string;
}): RecordingTimeline {
  const { config, boxes, states } = options;
  const timeline: RecordingTimeline = {
    version: 1,
    url: options.url ?? firstUrl(config) ?? "",
    title: options.title ?? "",
    width: config.width,
    height: config.height,
    durationMs: 0,
    frames: [],
    pointer: [{ t: config.titleCard?.durationMs ?? 0, x: config.width / 2, y: config.height / 2 }],
    clicks: [],
    captions: [],
    zooms: [],
    highlights: [],
    drags: [],
    scale: config.scale,
    keys: [],
    chapters: [],
    typed: [],
    posterTimes: [],
    locale: config.locale,
    colorScheme: config.colorScheme ?? effectiveColorScheme(config),
  };

  // Title/outro cards live on the virtual clock: every mark below is
  // offset by the title card, and the outro extends the duration, so
  // captions, chapters, and SFX timestamps line up with the composite.
  if (config.titleCard) {
    timeline.titleCard = {
      title: config.titleCard.title,
      durationMs: config.titleCard.durationMs,
      ...(config.titleCard.subtitle !== undefined ? { subtitle: config.titleCard.subtitle } : {}),
    };
  }
  if (config.outroCard) {
    timeline.outroCard = {
      title: config.outroCard.title,
      durationMs: config.outroCard.durationMs,
      ...(config.outroCard.subtitle !== undefined ? { subtitle: config.outroCard.subtitle } : {}),
    };
  }
  let t = config.titleCard?.durationMs ?? 0;
  let x = config.width / 2;
  let y = config.height / 2;
  let stateIndex = 0;

  const take = () => {
    const file = states[stateIndex];
    if (!file) {
      throw new Error(
        `capture is missing state ${stateIndex + 1} of ${expectedStateCount(config.actions)} (have ${states.length}).`,
      );
    }
    timeline.frames.push({ t, file });
    stateIndex += 1;
  };

  const boxOf = (selector: string): BBox => {
    const box = boxes[selector];
    if (!box) throw new MissingBoxError(selector);
    return box;
  };

  const arrive = (nx: number, ny: number) => {
    t += moveDuration(x, y, nx, ny);
    x = nx;
    y = ny;
    timeline.pointer.push({ t, x, y });
  };

  for (const action of config.actions) {
    switch (action.kind) {
      case "goto":
        take();
        t += TIMING.gotoHold;
        break;
      case "click": {
        const box = boxOf(action.target);
        arrive(box.x + box.width / 2, box.y + box.height / 2);
        timeline.clicks.push({ t, x, y });
        take();
        t += TIMING.clickHold;
        break;
      }
      case "type": {
        if (action.target) {
          const box = boxOf(action.target);
          arrive(box.x + box.width / 2, box.y + box.height / 2);
          timeline.clicks.push({ t, x, y });
          take();
          t += TIMING.typeClickGap;
        }
        for (const _char of action.text) {
          t += action.delayMs;
          timeline.typed!.push({ t });
          take();
        }
        break;
      }
      case "key":
        timeline.keys.push({ t, combo: action.key });
        t += TIMING.keyHold;
        take();
        break;
      case "hover": {
        const box = boxOf(action.target);
        arrive(box.x + box.width / 2, box.y + box.height / 2);
        t += TIMING.hoverHold;
        take();
        break;
      }
      case "scroll":
        if (action.target) boxOf(action.target);
        t += TIMING.scrollHold;
        take();
        break;
      case "wait":
        if (!action.target && !action.text) {
          t += action.timeoutMs;
          break;
        }
        t += TIMING.waitHold;
        take();
        break;
      case "sleep":
        t += action.ms;
        break;
      case "zoom": {
        const box = boxOf(action.target);
        timeline.zooms.push({
          t,
          durationMs: action.durationMs,
          scale: action.scale,
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
        });
        t += action.durationMs;
        break;
      }
      case "highlight": {
        const box = boxOf(action.target);
        arrive(box.x + box.width / 2, box.y + box.height / 2);
        timeline.highlights.push({ t, durationMs: action.durationMs, box: { ...box } });
        t += action.durationMs;
        break;
      }
      case "drag": {
        const fromBox = boxOf(action.from);
        const toBox = boxOf(action.to);
        const from = { x: fromBox.x + fromBox.width / 2, y: fromBox.y + fromBox.height / 2 };
        const to = { x: toBox.x + toBox.width / 2, y: toBox.y + toBox.height / 2 };
        arrive(from.x, from.y);
        const start = t;
        timeline.drags.push({ t: start, durationMs: action.durationMs, from, to });
        // Intermediate keyframes keep the held pointer on a near-straight
        // path; cursorAt eases each short segment, endpoints stay exact.
        const steps = Math.max(2, Math.round(action.durationMs / 120));
        for (let step = 1; step <= steps; step++) {
          const u = step / steps;
          timeline.pointer.push({
            t: start + Math.round(action.durationMs * u),
            x: from.x + (to.x - from.x) * u,
            y: from.y + (to.y - from.y) * u,
          });
        }
        t = start + action.durationMs;
        x = to.x;
        y = to.y;
        take();
        t += TIMING.dragHold;
        break;
      }
      case "caption":
        timeline.captions.push({ t, text: action.text, durationMs: action.durationMs });
        t += action.durationMs;
        break;
      case "screenshot":
        timeline.posterTimes.push(t);
        take();
        break;
      case "upload":
        // The file input is usually hidden, so there is no box to glide
        // to: hold on the state after the files land.
        take();
        t += TIMING.uploadHold;
        break;
      case "chapter":
        timeline.chapters!.push({ t, name: action.name });
        break;
      case "mock":
      case "mockHar":
        // Network stubbing captures no state and takes no virtual time.
        break;
      default:
        break;
    }
  }

  if (stateIndex !== states.length) {
    throw new Error(`capture produced ${states.length} states but the timeline consumed ${stateIndex}.`);
  }

  timeline.durationMs = Math.max(t + (config.outroCard?.durationMs ?? 0), 1);
  if (timeline.frames.length === 0) {
    throw new Error("tape did not capture any frames. Add a Goto.");
  }
  return timeline;
}

function firstUrl(config: TapeConfig): string | undefined {
  for (const action of config.actions) {
    if (action.kind === "goto") return action.url;
  }
  return undefined;
}
