export interface ColorStop {
  color: string;
  at?: number;
}

export interface LinearGradient {
  angle: number;
  stops: ColorStop[];
}

export function parseLinearGradient(spec: string): LinearGradient | null {
  const match = /^linear-gradient\(\s*([\s\S]+)\)$/i.exec(spec.trim());
  if (!match?.[1]) return null;
  const parts = splitTopLevel(match[1]);
  if (parts.length === 0) return null;
  let angle = 180;
  let index = 0;
  const head = parts[0]!.trim().toLowerCase();
  if (head.endsWith("deg")) {
    const value = Number(head.slice(0, -3));
    if (!Number.isFinite(value)) return null;
    angle = value;
    index = 1;
  } else if (head.startsWith("to ")) {
    angle = directionAngle(head);
    index = 1;
  }
  const stops: ColorStop[] = [];
  for (const part of parts.slice(index)) {
    const stop = parseStop(part.trim());
    if (!stop) return null;
    stops.push(stop);
  }
  if (stops.length === 0) return null;
  return { angle, stops };
}

function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of input) {
    if (ch === "(") depth += 1;
    else if (ch === ")" && depth > 0) depth -= 1;
    if (ch === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseStop(part: string): ColorStop | null {
  const match = /^(.*?)(?:\s+(-?\d+(?:\.\d+)?)%)?$/.exec(part.trim());
  if (!match?.[1]) return null;
  const color = match[1].trim();
  if (!color) return null;
  if (match[2] !== undefined) return { color, at: Number(match[2]) / 100 };
  return { color };
}

function directionAngle(direction: string): number {
  switch (direction) {
    case "to top":
      return 0;
    case "to right":
      return 90;
    case "to bottom":
      return 180;
    case "to left":
      return 270;
    case "to top right":
    case "to right top":
      return 45;
    case "to bottom right":
    case "to right bottom":
      return 135;
    case "to bottom left":
    case "to left bottom":
      return 225;
    case "to top left":
    case "to left top":
      return 315;
    default:
      return 180;
  }
}
