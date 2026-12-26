import type { CaptionMark } from "@rolltape/core";

export interface CaptionCue {
  startMs: number;
  endMs: number;
  text: string;
}

/**
 * Caption cues for the .srt/.vtt sidecars: same timing as the burned-in
 * captions. A cue ends at its own duration or when the next caption
 * starts, whichever comes first, so cues never overlap. Captions that
 * start at the same instant collapse to the last one.
 */
export function captionCues(captions: readonly CaptionMark[]): CaptionCue[] {
  const sorted = [...captions].sort((a, b) => a.t - b.t);
  const cues: CaptionCue[] = [];
  for (let index = 0; index < sorted.length; index++) {
    const caption = sorted[index]!;
    const next = sorted[index + 1];
    if (next && next.t <= caption.t) continue;
    const end = Math.min(caption.t + caption.durationMs, next ? next.t : Number.POSITIVE_INFINITY);
    cues.push({ startMs: caption.t, endMs: Math.max(end, caption.t + 1), text: caption.text });
  }
  return cues;
}

function timestamp(ms: number, separator: "," | "."): string {
  const total = Math.max(0, Math.round(ms));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}${separator}${pad(millis, 3)}`;
}

export function renderSrt(captions: readonly CaptionMark[]): string {
  const cues = captionCues(captions);
  if (cues.length === 0) return "";
  return `${cues
    .map(
      (cue, index) =>
        `${index + 1}\n${timestamp(cue.startMs, ",")} --> ${timestamp(cue.endMs, ",")}\n${cue.text}`,
    )
    .join("\n\n")}\n`;
}

export function renderVtt(captions: readonly CaptionMark[]): string {
  const cues = captionCues(captions);
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (cues.length === 0) return "WEBVTT\n";
  return `WEBVTT\n\n${cues
    .map((cue) => `${timestamp(cue.startMs, ".")} --> ${timestamp(cue.endMs, ".")}\n${escape(cue.text)}`)
    .join("\n\n")}\n`;
}
