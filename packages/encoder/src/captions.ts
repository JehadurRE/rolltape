import type { CaptionMark, ChapterMark } from "@rolltape/core";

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

export interface ChapterCue {
  startMs: number;
  endMs: number;
  name: string;
}

/** Chapter cues: each chapter runs to the next chapter or the video end. */
export function chapterCues(chapters: readonly ChapterMark[], durationMs: number): ChapterCue[] {
  const sorted = [...chapters].sort((a, b) => a.t - b.t);
  return sorted.map((chapter, index) => ({
    startMs: chapter.t,
    endMs: Math.max(chapter.t + 1, sorted[index + 1]?.t ?? durationMs),
    name: chapter.name,
  }));
}

/**
 * WebVTT sidecar: caption cues, plus chapter cues (with `chapter-N`
 * identifiers) when the tape declares chapters. Chapter times already
 * include any title-card offset from the timeline.
 */
export function renderVtt(
  captions: readonly CaptionMark[],
  chapters: readonly ChapterMark[] = [],
  durationMs = 0,
): string {
  const cues = captionCues(captions);
  const chapterList = chapterCues(chapters, durationMs);
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  if (cues.length === 0 && chapterList.length === 0) return "WEBVTT\n";
  const blocks: { startMs: number; text: string }[] = [
    ...cues.map((cue) => ({
      startMs: cue.startMs,
      text: `${timestamp(cue.startMs, ".")} --> ${timestamp(cue.endMs, ".")}\n${escape(cue.text)}`,
    })),
    ...chapterList.map((cue, index) => ({
      startMs: cue.startMs,
      text: `chapter-${index + 1}\n${timestamp(cue.startMs, ".")} --> ${timestamp(cue.endMs, ".")}\n${escape(cue.name)}`,
    })),
  ].sort((a, b) => a.startMs - b.startMs);
  return `WEBVTT\n\n${blocks.map((block) => block.text).join("\n\n")}\n`;
}
