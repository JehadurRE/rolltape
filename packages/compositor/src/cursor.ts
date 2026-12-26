import type { ClickMark, DragMark, PointerKeyframe } from "@rolltape/core";
import { EASE_OUT, clamp } from "./easing.js";

export interface CursorPoint {
  x: number;
  y: number;
}

/**
 * Position of the synthetic cursor. Motion between keyframes follows
 * cubic-bezier(0.22, 1, 0.36, 1) and a small perpendicular bow so the path
 * is not a straight robotic line. Endpoints are exact.
 */
export function cursorAt(keys: readonly PointerKeyframe[], t: number): CursorPoint {
  const first = keys[0];
  if (!first) return { x: 0, y: 0 };
  if (t <= first.t) return { x: first.x, y: first.y };
  const last = keys[keys.length - 1]!;
  if (t >= last.t) return { x: last.x, y: last.y };

  let index = 0;
  while (index < keys.length - 1 && (keys[index + 1]?.t ?? Infinity) < t) index += 1;
  const from = keys[index]!;
  const to = keys[index + 1]!;
  const span = to.t - from.t;
  if (span <= 0) return { x: to.x, y: to.y };
  const u = clamp((t - from.t) / span, 0, 1);
  const eased = EASE_OUT(u);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const bow = Math.min(16, length * 0.06) * Math.sin(u * Math.PI);
  return {
    x: from.x + dx * eased + (-dy / length) * bow,
    y: from.y + dy * eased + (dx / length) * bow,
  };
}

export interface Ripple {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

const RIPPLE_MS = 460;

export function ripplesAt(clicks: readonly ClickMark[], t: number): Ripple[] {
  const ripples: Ripple[] = [];
  for (const click of clicks) {
    if (t < click.t || t > click.t + RIPPLE_MS) continue;
    const p = (t - click.t) / RIPPLE_MS;
    const eased = EASE_OUT(p);
    ripples.push({
      x: click.x,
      y: click.y,
      radius: 7 + eased * 38,
      alpha: (1 - p) * 0.55,
    });
  }
  return ripples;
}

export function cursorPressed(clicks: readonly ClickMark[], t: number): boolean {
  return clicks.some((click) => t >= click.t && t <= click.t + 130);
}

/** True while a Drag holds the pointer down. */
export function dragPressed(drags: readonly DragMark[], t: number): boolean {
  return drags.some((drag) => t >= drag.t && t <= drag.t + drag.durationMs);
}
