export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function bezier(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const mt = 1 - t;
  return mt * mt * mt * p0 + 3 * mt * mt * t * p1 + 3 * mt * t * t * p2 + t * t * t * p3;
}

function bezierDerivative(t: number, p0: number, p1: number, p2: number, p3: number): number {
  const mt = 1 - t;
  return 3 * mt * mt * (p1 - p0) + 6 * mt * t * (p2 - p1) + 3 * t * t * (p3 - p2);
}

/** CSS-style cubic-bezier. The returned function maps x in [0, 1] to y. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  if (x1 === y1 && x2 === y2) return (x) => clamp(x, 0, 1);
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const xt = bezier(t, 0, x1, x2, 1);
      const dx = bezierDerivative(t, 0, x1, x2, 1);
      if (Math.abs(dx) < 1e-6) break;
      t = clamp(t - (xt - x) / dx, 0, 1);
    }
    return bezier(t, 0, y1, y2, 1);
  };
}

/** Smooth deceleration used for the cursor and camera. */
export const EASE_OUT = cubicBezier(0.22, 1, 0.36, 1);

/** Symmetric ease for camera moves that need to leave and arrive gently. */
export const EASE_IN_OUT = cubicBezier(0.65, 0, 0.35, 1);
