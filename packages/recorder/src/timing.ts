export const TIMING = {
  gotoHold: 420,
  clickHold: 180,
  moveBase: 180,
  movePerPx: 0.42,
  moveMin: 220,
  moveMax: 620,
  typeClickGap: 100,
  keyHold: 150,
  scrollHold: 340,
  hoverHold: 240,
  waitHold: 180,
  dragHold: 260,
  uploadHold: 340,
} as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function moveDuration(fromX: number, fromY: number, toX: number, toY: number): number {
  const distance = Math.hypot(toX - fromX, toY - fromY);
  return Math.round(clamp(TIMING.moveBase + distance * TIMING.movePerPx, TIMING.moveMin, TIMING.moveMax));
}
