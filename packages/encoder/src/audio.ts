import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AudioKind, ChapterMark } from "@rolltape/core";

export interface AudioTrackInput {
  /** Absolute path, already resolved/confined by the caller. */
  file: string;
  volume: number;
  fadeMs: number;
  kind: AudioKind;
  /** Start offset on the exported clock (Audio at=<cue>). Default 0. */
  startMs?: number;
}

export interface SfxEvent {
  tMs: number;
  kind: "click" | "key";
}

export interface AudioRequest {
  tracks: AudioTrackInput[];
  /** Click/keystroke events, when Set Sound is on. */
  sfx?: SfxEvent[];
}

/** Directories that may hold the bundled SFX, depending on how we run. */
export function sfxAssetDirs(moduleDir = path.dirname(fileURLToPath(import.meta.url))): string[] {
  return [
    // packages/encoder/src (tests) and packages/encoder/dist (published)
    path.join(moduleDir, "..", "assets", "sfx"),
    // Published CLI: encoder is bundled into dist/, assets copied beside it
    path.join(moduleDir, "assets", "sfx"),
  ];
}

export function sfxPath(kind: "click" | "key"): string {
  for (const dir of sfxAssetDirs()) {
    const file = path.join(dir, `${kind}.wav`);
    if (existsSync(file)) return file;
  }
  throw new Error(`bundled SFX asset ${kind}.wav not found (looked in ${sfxAssetDirs().join(", ")}).`);
}

/**
 * SFX events worth mixing: sorted, events closer than 45ms merged (a
 * fast typist is one patter, not forty overlapping samples), and capped
 * so the ffmpeg filter graph stays bounded on long tapes.
 */
export const MAX_SFX_EVENTS = 240;

export function planSfxEvents(events: readonly SfxEvent[], durationMs: number): SfxEvent[] {
  const sorted = [...events]
    .filter((event) => event.tMs >= 0 && event.tMs < durationMs)
    .sort((a, b) => a.tMs - b.tMs);
  const merged: SfxEvent[] = [];
  for (const event of sorted) {
    const last = merged[merged.length - 1];
    if (last && event.tMs - last.tMs < 45 && event.kind === last.kind) continue;
    merged.push(event);
  }
  if (merged.length <= MAX_SFX_EVENTS) return merged;
  const stride = merged.length / MAX_SFX_EVENTS;
  return Array.from({ length: MAX_SFX_EVENTS }, (_, index) => merged[Math.floor(index * stride)]!);
}

export interface AudioGraph {
  /** Extra ffmpeg inputs after the frame sequence (input 0). */
  inputs: string[];
  /** filter_complex graph producing [aout]. */
  filter: string;
}

/**
 * Build the audio filter graph: tracks trimmed/faded to the video
 * duration, music ducked under voiceover with sidechaincompress, SFX
 * delayed to their timestamps, everything mixed and loudnormed to
 * about -16 LUFS. Returns null when there is nothing to mix.
 */
export function buildAudioGraph(audio: AudioRequest, durationMs: number): AudioGraph | null {
  const duration = Math.max(0.1, durationMs / 1000);
  const sfx = planSfxEvents(audio.sfx ?? [], durationMs);
  if (audio.tracks.length === 0 && sfx.length === 0) return null;

  const inputs: string[] = [];
  const chains: string[] = [];
  const mixLabels: string[] = [];

  const trackLabels: Record<AudioKind, string[]> = { music: [], voice: [] };
  audio.tracks.forEach((track, index) => {
    const inputIndex = 1 + inputs.length;
    inputs.push(track.file);
    const startMs = Math.max(0, Math.round(track.startMs ?? 0));
    const start = startMs / 1000;
    const fade = Math.min(track.fadeMs / 1000, Math.max(0, duration - start) / 2);
    const label = `track${index}`;
    const fadeOutStart = Math.max(start, duration - fade);
    const delay = startMs > 0 ? `adelay=${startMs}|${startMs},` : "";
    chains.push(
      `[${inputIndex}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
        `volume=${track.volume.toFixed(3)},${delay}apad,atrim=0:${duration.toFixed(3)},` +
        `afade=t=in:st=${start.toFixed(3)}:d=${fade.toFixed(3)},afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fade.toFixed(3)}[${label}]`,
    );
    trackLabels[track.kind].push(label);
  });

  const group = (labels: string[], name: string): string | null => {
    if (labels.length === 0) return null;
    if (labels.length === 1) return labels[0]!;
    chains.push(
      `${labels.map((label) => `[${label}]`).join("")}amix=inputs=${labels.length}:duration=first:normalize=0[${name}]`,
    );
    return name;
  };
  const music = group(trackLabels.music, "musicmix");
  const voice = group(trackLabels.voice, "voicemix");

  if (music && voice) {
    // Duck the music under the voiceover.
    chains.push(`[${voice}]asplit=2[voicemain][voiceside]`);
    chains.push(
      `[${music}][voiceside]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=300:makeup=1[ducked]`,
    );
    mixLabels.push("ducked", "voicemain");
  } else {
    if (music) mixLabels.push(music);
    if (voice) mixLabels.push(voice);
  }

  const sfxKinds = [...new Set(sfx.map((event) => event.kind))];
  for (const kind of sfxKinds) {
    const events = sfx.filter((event) => event.kind === kind);
    const inputIndex = 1 + inputs.length;
    inputs.push(sfxPath(kind));
    const volume = kind === "click" ? 0.5 : 0.32;
    if (events.length === 1) {
      const label = `sfx-${kind}-0`;
      chains.push(
        `[${inputIndex}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${volume},adelay=${Math.round(events[0]!.tMs)}|${Math.round(events[0]!.tMs)}[${label}]`,
      );
      mixLabels.push(label);
      continue;
    }
    const splitLabels = events.map((_, index) => `sfxsrc-${kind}-${index}`);
    chains.push(
      `[${inputIndex}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${volume},asplit=${events.length}${splitLabels.map((label) => `[${label}]`).join("")}`,
    );
    events.forEach((event, index) => {
      const label = `sfx-${kind}-${index}`;
      chains.push(`[${splitLabels[index]}]adelay=${Math.round(event.tMs)}|${Math.round(event.tMs)}[${label}]`);
      mixLabels.push(label);
    });
  }

  // Silent base track, exactly the video duration, as the FIRST amix
  // input with duration=first. Without it, Set Sound with no background
  // Audio track fed split+delayed SFX into amix=duration=longest
  // followed by apad, which hangs ffmpeg forever (100% CPU, frame 0)
  // for 2+ SFX events on both MP4 and WebM.
  chains.push(
    `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[silence]`,
  );
  const allLabels = ["silence", ...mixLabels];
  chains.push(
    `${allLabels.map((label) => `[${label}]`).join("")}amix=inputs=${allLabels.length}:duration=first:normalize=0[mix]`,
  );
  const mixed = "mix";
  chains.push(
    `[${mixed}]apad,atrim=0:${duration.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,atrim=0:${duration.toFixed(3)},asetpts=PTS-STARTPTS[aout]`,
  );
  return { inputs, filter: chains.join(";") };
}

function escapeMetadata(value: string): string {
  return value.replace(/([=;#\\])/g, "\\$1").replace(/\r?\n/g, " ");
}

/**
 * ffmetadata chapter list for `-map_metadata`. Chapter ends are the next
 * chapter's start, or the end of the video.
 */
/**
 * Chapters for the MP4 container, which requires the first chapter to
 * start at 0: when the first declared chapter starts later (a title
 * card, the opening hold), a lead-in chapter covers that span so the
 * declared chapter times stay exact instead of being clamped to 0.
 */
export function mp4Chapters(
  chapters: readonly ChapterMark[],
  leadInName = "Start",
): ChapterMark[] {
  const sorted = [...chapters].sort((a, b) => a.t - b.t);
  if (sorted.length === 0 || sorted[0]!.t <= 250) return sorted;
  return [{ t: 0, name: leadInName }, ...sorted];
}

export function renderFfmetadata(chapters: readonly ChapterMark[], durationMs: number): string {
  const sorted = [...chapters].sort((a, b) => a.t - b.t);
  const lines = [";FFMETADATA1"];
  sorted.forEach((chapter, index) => {
    const end = sorted[index + 1]?.t ?? durationMs;
    lines.push(
      "[CHAPTER]",
      "TIMEBASE=1/1000",
      `START=${Math.max(0, Math.round(chapter.t))}`,
      `END=${Math.max(Math.round(chapter.t) + 1, Math.round(end))}`,
      `title=${escapeMetadata(chapter.name)}`,
    );
  });
  return `${lines.join("\n")}\n`;
}

/**
 * Fingerprint of everything audio/chapter that changes the encoded
 * output without changing the visual frames: track contents and mix
 * parameters, SFX events, chapters. The CLI mixes this into its
 * encoded-output cache key, so an audio edit re-encodes without
 * re-recording or re-compositing.
 */
export function audioFingerprint(audio: AudioRequest | undefined, chapters: readonly ChapterMark[] = []): string {
  const hash = createHash("sha256");
  for (const track of audio?.tracks ?? []) {
    hash.update(`${track.kind}:${track.volume}:${track.fadeMs}:${track.startMs ?? 0}:`);
    try {
      hash.update(readFileSync(track.file));
    } catch {
      hash.update("missing");
    }
  }
  hash.update(JSON.stringify(audio?.sfx ?? []));
  hash.update(JSON.stringify(chapters));
  return hash.digest("hex").slice(0, 24);
}
