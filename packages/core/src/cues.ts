import type { CueMark, RecordingTimeline } from "./ast.js";

export interface CueManifestEntry {
  name: string;
  kind: CueMark["kind"];
  startMs: number;
  endMs: number;
}

export interface CueManifest {
  version: 1;
  durationMs: number;
  cues: CueManifestEntry[];
}

/**
 * Exported cue times for narration alignment: every Cue, Chapter, and
 * action with its exact start on the exported (virtual/continuous)
 * clock. A cue/chapter ends at the next cue/chapter (or the video
 * end); an action ends at the next action (or the video end).
 */
export function buildCueManifest(
  timeline: Pick<RecordingTimeline, "cues" | "chapters" | "durationMs">,
): CueManifest {
  const marks: CueMark[] = [...(timeline.cues ?? [])];
  if (!timeline.cues) {
    for (const chapter of timeline.chapters ?? []) marks.push({ t: chapter.t, name: chapter.name, kind: "chapter" });
  }
  marks.sort((a, b) => a.t - b.t);
  const durationMs = Math.max(0, Math.round(timeline.durationMs));
  const cues = marks.map((mark, index) => {
    const peers = mark.kind === "action" ? marks.filter((m) => m.kind === "action") : marks.filter((m) => m.kind !== "action");
    const next = peers.find((m) => m.t > mark.t);
    void index;
    return {
      name: mark.name,
      kind: mark.kind,
      startMs: Math.max(0, Math.round(mark.t)),
      endMs: Math.min(durationMs, Math.max(Math.round(mark.t), Math.round(next?.t ?? durationMs))),
    };
  });
  return { version: 1, durationMs, cues };
}
