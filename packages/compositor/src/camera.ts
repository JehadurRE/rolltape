import type { CaptionMark, ClickMark, RecordingTimeline, ZoomMark } from "@rolltape/core";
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

export function cameraAt(spans: readonly ZoomSpan[], t: number, viewport: Viewport): Camera {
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
