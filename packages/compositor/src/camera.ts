import type { CaptionMark, ClickMark, MotionName, PointerKeyframe, RecordingTimeline, ZoomMark } from "@rolltape/core";
import { cursorAt } from "./cursor.js";
import { EASE_OUT, clamp, lerp } from "./easing.js";

export interface Camera {
  cx: number;
  cy: number;
  scale: number;
}

export interface ZoomSpan {
  t0: number;
  tIn: number;
  tOut: number;
  t1: number;
  cx: number;
  cy: number;
  scale: number;
  priority: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export function buildZoomSpans(
  timeline: Pick<RecordingTimeline, "clicks" | "zooms" | "captions" | "durationMs">,
  autoZoom: boolean,
  zoomScale: number,
): ZoomSpan[] {
  const spans: ZoomSpan[] = [];
  if (autoZoom) {
    for (const click of timeline.clicks) spans.push(autoSpan(click, zoomScale));
  }
  for (const zoom of timeline.zooms) spans.push(explicitSpan(zoom, timeline.captions));
  return spans;
}

function autoSpan(click: ClickMark, zoomScale: number): ZoomSpan {
  const t0 = Math.max(0, click.t - 200);
  const tIn = t0 + 300;
  const tOut = tIn + 640;
  const t1 = tOut + 420;
  return { t0, tIn, tOut, t1, cx: click.x, cy: click.y, scale: zoomScale, priority: 1 };
}

function explicitSpan(zoom: ZoomMark, captions: readonly CaptionMark[]): ZoomSpan {
  const easeIn = clamp(zoom.durationMs * 0.35, 160, 420);
  const t0 = zoom.t;
  const tIn = zoom.t + easeIn;
  let tOut = Math.max(tIn, zoom.t + zoom.durationMs);
  let t1 = tOut + 460;
  for (const caption of captions) {
    if (caption.t >= tOut - 80 && caption.t <= tOut + 80) {
      tOut = Math.max(tOut, caption.t + caption.durationMs);
      t1 = tOut + 460;
    }
  }
  return { t0, tIn, tOut, t1, cx: zoom.x, cy: zoom.y, scale: zoom.scale, priority: 2 };
}

export interface CameraOptions {
  motion?: MotionName;
  /** Pointer keyframes, for FollowCursor while zoomed. */
  pointer?: readonly PointerKeyframe[];
  followCursor?: boolean;
}

export function cameraAt(
  spans: readonly ZoomSpan[],
  t: number,
  viewport: Viewport,
  options: CameraOptions = {},
): Camera {
  if (options.motion === "spring") return springCameraAt(spans, t, viewport, options);
  const resting: Camera = { cx: viewport.width / 2, cy: viewport.height / 2, scale: 1 };
  const active = spans.filter((span) => t >= span.t0 && t <= span.t1);
  if (active.length === 0) return clampCamera(resting, viewport);
  active.sort((a, b) => a.priority - b.priority || a.t0 - b.t0);
  const span = active[active.length - 1]!;
  let camera: Camera;
  if (t < span.tIn) {
    const p = EASE_OUT(span.tIn === span.t0 ? 1 : clamp((t - span.t0) / (span.tIn - span.t0), 0, 1));
    camera = {
      cx: lerp(viewport.width / 2, span.cx, p),
      cy: lerp(viewport.height / 2, span.cy, p),
      scale: lerp(1, span.scale, p),
    };
  } else if (t < span.tOut) {
    camera = { cx: span.cx, cy: span.cy, scale: span.scale };
    if (options.followCursor && options.pointer) {
      const pointer = cursorAt(options.pointer, t);
      camera = { cx: pointer.x, cy: pointer.y, scale: span.scale };
    }
  } else {
    const p = EASE_OUT(span.t1 === span.tOut ? 1 : clamp((t - span.tOut) / (span.t1 - span.tOut), 0, 1));
    camera = {
      cx: lerp(span.cx, viewport.width / 2, p),
      cy: lerp(span.cy, viewport.height / 2, p),
      scale: lerp(span.scale, 1, p),
    };
  }
  return clampCamera(camera, viewport);
}

/** Keep the visible source rectangle inside the page. */
export function clampCamera(camera: Camera, viewport: Viewport): Camera {
  const scale = clamp(camera.scale, 1, 4);
  const viewW = viewport.width / scale;
  const viewH = viewport.height / scale;
  const cx = clamp(camera.cx, viewW / 2, viewport.width - viewW / 2);
  const cy = clamp(camera.cy, viewH / 2, viewport.height - viewH / 2);
  return { cx, cy, scale };
}

export interface SourceRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function sourceRect(camera: Camera, viewport: Viewport): SourceRect {
  const w = viewport.width / camera.scale;
  const h = viewport.height / camera.scale;
  const x = clamp(camera.cx - w / 2, 0, Math.max(0, viewport.width - w));
  const y = clamp(camera.cy - h / 2, 0, Math.max(0, viewport.height - h));
  return { x, y, w, h };
}

export function frameAt<T extends { t: number }>(frames: readonly T[], t: number): T | undefined {
  let current: T | undefined;
  for (const frame of frames) {
    if (frame.t <= t + 0.0001) current = frame;
    else break;
  }
  return current ?? frames[0];
}

/** Spring stiffness (rad/s). ~95% settled in 450ms, no overshoot. */
export const SPRING_OMEGA = 10.5;

export interface SpringState {
  value: number;
  velocity: number;
}

/**
 * One exact step of a critically damped spring (damping ratio 1) toward a
 * constant target. Analytic, so it is stable at any dt, never overshoots
 * from rest, and is a pure function of (state, target, dt) — the camera
 * stays deterministic on the virtual clock.
 */
export function springStep(state: SpringState, target: number, dtSeconds: number, omega = SPRING_OMEGA): SpringState {
  if (dtSeconds <= 0) return { ...state };
  const d = state.value - target;
  const b = state.velocity + omega * d;
  const decay = Math.exp(-omega * dtSeconds);
  const value = target + (d + b * dtSeconds) * decay;
  const velocity = (b - omega * (d + b * dtSeconds)) * decay;
  return { value, velocity };
}

interface SpringTrajectory {
  t: number;
  cx: SpringState;
  cy: SpringState;
  scale: SpringState;
  viewport: Viewport;
  followCursor: boolean;
  pointer: readonly PointerKeyframe[] | undefined;
}

const trajectories = new WeakMap<readonly ZoomSpan[], SpringTrajectory>();

function springTarget(
  spans: readonly ZoomSpan[],
  t: number,
  viewport: Viewport,
  options: CameraOptions,
): Camera {
  const resting: Camera = { cx: viewport.width / 2, cy: viewport.height / 2, scale: 1 };
  const active = spans.filter((span) => t >= span.t0 && t < span.tOut);
  if (active.length === 0) return resting;
  active.sort((a, b) => a.priority - b.priority || a.t0 - b.t0);
  const span = active[active.length - 1]!;
  if (options.followCursor && options.pointer && t >= span.tIn) {
    const pointer = cursorAt(options.pointer, t);
    return { cx: pointer.x, cy: pointer.y, scale: span.scale };
  }
  return { cx: span.cx, cy: span.cy, scale: span.scale };
}

/**
 * Critically damped spring camera: center and scale each spring toward
 * the active zoom target (or back to rest). Integrated in fixed 4ms
 * steps from t=0 and memoized per span list, so frame times can be
 * sampled in any order with identical results.
 */
export function springCameraAt(
  spans: readonly ZoomSpan[],
  t: number,
  viewport: Viewport,
  options: CameraOptions = {},
): Camera {
  const followCursor = Boolean(options.followCursor);
  let traj = trajectories.get(spans);
  if (
    !traj ||
    traj.t > t ||
    traj.viewport.width !== viewport.width ||
    traj.viewport.height !== viewport.height ||
    traj.followCursor !== followCursor ||
    traj.pointer !== options.pointer
  ) {
    traj = {
      t: 0,
      cx: { value: viewport.width / 2, velocity: 0 },
      cy: { value: viewport.height / 2, velocity: 0 },
      scale: { value: 1, velocity: 0 },
      viewport,
      followCursor,
      pointer: options.pointer,
    };
    trajectories.set(spans, traj);
  }
  const stepMs = 4;
  while (traj.t < t) {
    const next = Math.min(t, traj.t + stepMs);
    const target = springTarget(spans, next, viewport, options);
    const dt = (next - traj.t) / 1000;
    traj.cx = springStep(traj.cx, target.cx, dt);
    traj.cy = springStep(traj.cy, target.cy, dt);
    traj.scale = springStep(traj.scale, target.scale, dt);
    traj.t = next;
  }
  return clampCamera({ cx: traj.cx.value, cy: traj.cy.value, scale: traj.scale.value }, viewport);
}
