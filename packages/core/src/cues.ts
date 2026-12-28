import type { CameraPreset, ColorSchemeName, CueEventName, CueMark, RecordingTimeline } from "./ast.js";

export interface CueManifestEntry {
  name: string;
  kind: CueMark["kind"];
  startMs: number;
  endMs: number;
  /** For kind "event": pointer-down | selector-ready | navigation-ready. */
  event?: CueEventName;
  /** For kind "event": the selector / URL the event belongs to. */
  target?: string;
}

export interface CueManifestSettings {
  /** Effective browser color scheme (independent of Set Theme). */
  colorScheme?: ColorSchemeName;
  camera?: CameraPreset;
  /** Attribution footer text, when Set Attribution was declared. */
  attribution?: string;
}

export interface CueManifest {
  version: 1;
  durationMs: number;
  settings: CueManifestSettings;
  cues: CueManifestEntry[];
}

/**
 * Exported cue times for narration alignment: every Cue, Chapter,
 * action, and media event (pointer-down, selector-ready,
 * navigation-ready) with its exact start on the exported media clock —
 * in continuous capture that is the wall-clock-paced timeline, so a
 * 2.5s async wait lands the selector-ready/cue timestamp on the frame
 * where the result renders. A cue/chapter ends at the next
 * cue/chapter (or the video end); an action ends at the next action
 * (or the video end); events are points (endMs == startMs).
 */
export function buildCueManifest(
  timeline: Pick<RecordingTimeline, "cues" | "chapters" | "durationMs"> &
    Partial<Pick<RecordingTimeline, "colorScheme" | "camera" | "attribution">>,
  settings: CueManifestSettings = {},
): CueManifest {
  const marks: CueMark[] = [...(timeline.cues ?? [])];
  if (!timeline.cues) {
    for (const chapter of timeline.chapters ?? []) marks.push({ t: chapter.t, name: chapter.name, kind: "chapter" });
  }
  marks.sort((a, b) => a.t - b.t);
  const durationMs = Math.max(0, Math.round(timeline.durationMs));
  const cues = marks.map((mark) => {
    const startMs = Math.max(0, Math.round(mark.t));
    let endMs: number;
    if (mark.kind === "event") {
      endMs = startMs;
    } else {
      const peers =
        mark.kind === "action"
          ? marks.filter((m) => m.kind === "action")
          : marks.filter((m) => m.kind === "cue" || m.kind === "chapter");
      const next = peers.find((m) => m.t > mark.t);
      endMs = Math.min(durationMs, Math.max(startMs, Math.round(next?.t ?? durationMs)));
    }
    const entry: CueManifestEntry = { name: mark.name, kind: mark.kind, startMs, endMs };
    if (mark.event !== undefined) entry.event = mark.event;
    if (mark.target !== undefined) entry.target = mark.target;
    return entry;
  });
  const merged: CueManifestSettings = {
    ...(timeline.colorScheme !== undefined ? { colorScheme: timeline.colorScheme } : {}),
    ...(timeline.camera !== undefined ? { camera: timeline.camera } : {}),
    ...(timeline.attribution !== undefined ? { attribution: timeline.attribution } : {}),
    ...settings,
  };
  return { version: 1, durationMs, settings: merged, cues };
}
