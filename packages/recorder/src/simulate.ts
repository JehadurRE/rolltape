import type { Action, BBox, CueEventName, RecordingTimeline, TapeConfig } from "@rolltape/core";
import { effectiveColorScheme, targetKey } from "@rolltape/core";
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

/** Real-time capture data for Set Capture continuous, keyed by action index. */
export interface ContinuousCapture {
  waits: Record<
    number,
    { durationMs: number; frames: { offsetMs: number; file: string }[] }
  >;
}

export function simulateTimeline(options: {
  config: TapeConfig;
  boxes: Record<string, BBox>;
  states: readonly string[];
  title?: string;
  url?: string;
  continuous?: ContinuousCapture;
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
    cues: [],
    typed: [],
    posterTimes: [],
    locale: config.locale,
    colorScheme: config.colorScheme ?? effectiveColorScheme(config),
    camera: config.camera ?? "zoom",
    ...(config.attribution !== undefined ? { attribution: config.attribution } : {}),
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

  const event = (eventName: CueEventName, target: string) => {
    timeline.cues!.push({ t, name: `${eventName}:${target}`, kind: "event", event: eventName, target });
  };
  const pendingCaptions: { text: string; durationMs: number; atCue: string }[] = [];

  const actionLabel = (action: Action): string => {
    switch (action.kind) {
      case "goto": return `goto:${action.url}`;
      case "click": return `click:${action.target}`;
      case "type": return action.target ? `type:${action.target}` : "type";
      case "key": return `key:${action.key}`;
      case "hover": return `hover:${action.target}`;
      case "scroll": return `scroll:${action.direction}`;
      case "wait": return `wait:${action.text ?? action.target ?? action.timeoutMs}`;
      case "sleep": return `sleep:${action.ms}`;
      case "zoom": return `zoom:${action.target}`;
      case "highlight": return `highlight:${action.target}`;
      case "drag": return `drag:${action.from}`;
      case "caption": return `caption:${action.text}`;
      case "screenshot": return "screenshot";
      case "upload": return `upload:${action.target}`;
      default: return action.kind;
    }
  };
  let actionIndex = -1;
  for (const action of config.actions) {
    actionIndex += 1;
    if (action.kind !== "cue" && action.kind !== "chapter" && action.kind !== "mock" && action.kind !== "mockHar") {
      timeline.cues!.push({ t, name: actionLabel(action), kind: "action" });
    }
    switch (action.kind) {
      case "goto": {
        const cont = options.continuous?.waits[actionIndex];
        if (cont) {
          // Continuous: loading frames sampled while navigation runs;
          // navigation-ready lands on the first settled frame.
          for (const frame of cont.frames) timeline.frames.push({ t: t + frame.offsetMs, file: frame.file });
          t += cont.durationMs;
        }
        take();
        event("navigation-ready", action.url);
        t += TIMING.gotoHold;
        break;
      }
      case "click": {
        const box = boxOf(targetKey(action.target, action));
        arrive(box.x + box.width / 2, box.y + box.height / 2);
        timeline.clicks.push({ t, x, y });
        event("pointer-down", action.target);
        const cont = options.continuous?.waits[actionIndex];
        if (cont) {
          // Continuous: post-click loading/navigation sampled in real
          // time (including any wait=/wait-url= await), so the ready
          // events and the result frame share the media timestamp.
          for (const frame of cont.frames) timeline.frames.push({ t: t + frame.offsetMs, file: frame.file });
          t += cont.durationMs;
        }
        take();
        if (action.waitTarget) event("selector-ready", action.waitTarget);
        if (action.waitUrl) event("navigation-ready", action.waitUrl);
        // An awaited click already held on the result; skipping the
        // click hold keeps a following Cue within one frame of it.
        if (!action.waitTarget && !action.waitUrl) t += TIMING.clickHold;
        break;
      }
      case "type": {
        if (action.target) {
          const box = boxOf(action.target);
          arrive(box.x + box.width / 2, box.y + box.height / 2);
          timeline.clicks.push({ t, x, y });
          event("pointer-down", action.target);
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
        const box = boxOf(targetKey(action.target, action));
        arrive(box.x + box.width / 2, box.y + box.height / 2);
        t += TIMING.hoverHold;
        take();
        break;
      }
      case "scroll": {
        if (action.target) boxOf(action.target);
        const cont = options.continuous?.waits[actionIndex];
        if (cont) {
          for (const frame of cont.frames) timeline.frames.push({ t: t + frame.offsetMs, file: frame.file });
          t += cont.durationMs;
          take();
        } else {
          t += TIMING.scrollHold;
          take();
        }
        break;
      }
      case "wait": {
        const cont = options.continuous?.waits[actionIndex];
        if (!action.target && !action.text) {
          if (cont) {
            for (const frame of cont.frames) timeline.frames.push({ t: t + frame.offsetMs, file: frame.file });
            t += cont.durationMs;
          } else t += action.timeoutMs;
          break;
        }
        if (cont) {
          // Continuous: real browser pacing + intermediate frames.
          for (const frame of cont.frames) timeline.frames.push({ t: t + frame.offsetMs, file: frame.file });
          t += cont.durationMs;
          take();
        } else {
          t += TIMING.waitHold;
          take();
        }
        event("selector-ready", action.text ?? action.target ?? "");
        break;
      }
      case "sleep": {
        const cont = options.continuous?.waits[actionIndex];
        if (cont) {
          for (const frame of cont.frames) timeline.frames.push({ t: t + frame.offsetMs, file: frame.file });
          t += cont.durationMs;
        } else t += action.ms;
        break;
      }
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
        event("pointer-down", action.from);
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
        if (action.atCue !== undefined) {
          // Cue-placed caption (like Audio at=): an overlay at the cue
          // timestamp; it does not advance the sequential clock.
          pendingCaptions.push({ text: action.text, durationMs: action.durationMs, atCue: action.atCue });
        } else {
          timeline.captions.push({ t, text: action.text, durationMs: action.durationMs });
          t += action.durationMs;
        }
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
        timeline.cues!.push({ t, name: action.name, kind: "chapter" });
        break;
      case "cue":
        timeline.cues!.push({ t, name: action.name, kind: "cue" });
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

  for (const pending of pendingCaptions) {
    const mark = timeline.cues!.find(
      (cue) => (cue.kind === "cue" || cue.kind === "chapter") && cue.name === pending.atCue,
    );
    if (!mark) throw new Error(`Caption at=${pending.atCue} has no matching Cue or Chapter in the recording.`);
    timeline.captions.push({ t: mark.t, text: pending.text, durationMs: pending.durationMs });
  }
  timeline.captions.sort((a, b) => a.t - b.t);
  timeline.frames.sort((a, b) => a.t - b.t);
  timeline.cues!.sort((a, b) => a.t - b.t);
  const captionEnd = timeline.captions.reduce((end, caption) => Math.max(end, caption.t + caption.durationMs), 0);
  timeline.durationMs = Math.max(t + (config.outroCard?.durationMs ?? 0), captionEnd, 1);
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
