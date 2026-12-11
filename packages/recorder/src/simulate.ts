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
      case "screenshot":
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
    pointer: [{ t: 0, x: config.width / 2, y: config.height / 2 }],
    clicks: [],
    captions: [],
    zooms: [],
    keys: [],
    posterTimes: [],
    locale: config.locale,
    colorScheme: config.colorScheme ?? effectiveColorScheme(config),
  };

  let t = 0;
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
      case "caption":
        timeline.captions.push({ t, text: action.text, durationMs: action.durationMs });
        t += action.durationMs;
        break;
      case "screenshot":
        timeline.posterTimes.push(t);
        take();
        break;
      default:
        break;
    }
  }

  if (stateIndex !== states.length) {
    throw new Error(`capture produced ${states.length} states but the timeline consumed ${stateIndex}.`);
  }

  timeline.durationMs = Math.max(t, 1);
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
