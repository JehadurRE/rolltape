import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import {
  audioFingerprint,
  buildAudioGraph,
  mp4Chapters,
  planSfxEvents,
  renderFfmetadata,
  sfxPath,
} from "./audio.js";
import { chapterCues, renderVtt } from "./captions.js";
import { encodeOutputs, type EncodeRequest } from "./encode.js";
import { resolveFfmpeg } from "./ffmpeg.js";

const exec = promisify(execFile);

async function probe(file: string): Promise<string> {
  try {
    await exec(resolveFfmpeg(), ["-hide_banner", "-i", file]);
    return "";
  } catch (error) {
    return String((error as { stderr?: string }).stderr ?? "");
  }
}

async function frames(dir: string, count = 12): Promise<string> {
  const framesDir = path.join(dir, "frames");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(framesDir, { recursive: true });
  const canvas = createCanvas(320, 200);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1e3a8a";
  ctx.fillRect(0, 0, 320, 200);
  for (let i = 1; i <= count; i++) {
    await writeFile(path.join(framesDir, `frame_${String(i).padStart(5, "0")}.png`), canvas.toBuffer("image/png"));
  }
  return framesDir;
}

function request(dir: string, framesDir: string, overrides: Partial<EncodeRequest> = {}): EncodeRequest {
  return {
    framesDir,
    frameCount: 12,
    fps: 12,
    width: 320,
    height: 200,
    outputs: [{ file: path.join(dir, "out.mp4"), format: "mp4" }],
    maxGifSize: 4 * 1024 * 1024,
    posterIndex: 0,
    durationMs: 1000,
    ...overrides,
  };
}

describe("audio graph", () => {
  it("ducks music under voice, fades, and loudnorms to -16 LUFS", () => {
    const graph = buildAudioGraph(
      {
        tracks: [
          { file: "music.mp3", volume: 0.3, fadeMs: 1000, kind: "music" },
          { file: "voice.wav", volume: 1, fadeMs: 0, kind: "voice" },
        ],
        sfx: [{ tMs: 250, kind: "click" }],
      },
      4000,
    );
    expect(graph).not.toBeNull();
    expect(graph!.filter).toContain("sidechaincompress");
    expect(graph!.filter).toContain("afade=t=in");
    expect(graph!.filter).toContain("afade=t=out");
    expect(graph!.filter).toContain("loudnorm=I=-16");
    expect(graph!.filter).toContain("adelay=250|250");
    expect(graph!.inputs[0]).toBe("music.mp3");
    expect(graph!.inputs.at(-1)).toContain("click.wav");
  });

  it("returns null with nothing to mix and plans bounded SFX", () => {
    expect(buildAudioGraph({ tracks: [], sfx: [] }, 1000)).toBeNull();
    const many = Array.from({ length: 1000 }, (_, i) => ({ tMs: i * 100, kind: "key" as const }));
    expect(planSfxEvents(many, 200_000).length).toBeLessThanOrEqual(240);
    const merged = planSfxEvents(
      [
        { tMs: 100, kind: "key" },
        { tMs: 120, kind: "key" },
        { tMs: 500, kind: "click" },
      ],
      1000,
    );
    expect(merged).toHaveLength(2);
  });

  it("bundled SFX assets exist and fingerprint tracks audio edits", async () => {
    expect(sfxPath("click")).toContain(path.join("assets", "sfx", "click.wav"));
    expect(sfxPath("key")).toContain("key.wav");
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-audio-fp-"));
    const music = path.join(dir, "music.wav");
    await copyFile(sfxPath("click"), music);
    const base = { tracks: [{ file: music, volume: 0.3, fadeMs: 1000, kind: "music" as const }] };
    const louder = { tracks: [{ file: music, volume: 0.6, fadeMs: 1000, kind: "music" as const }] };
    expect(audioFingerprint(base)).not.toBe(audioFingerprint(louder));
    await copyFile(sfxPath("key"), music);
    expect(audioFingerprint(base)).not.toBe(audioFingerprint(louder));
  });
});

describe("chapters", () => {
  const chapters = [
    { t: 2000, name: "Intro" },
    { t: 5000, name: "Checkout; done" },
  ];
  it("renders ffmetadata with next-chapter ends and escaping", () => {
    const meta = renderFfmetadata(chapters, 8000);
    expect(meta).toContain(";FFMETADATA1");
    expect(meta).toContain("START=2000\nEND=5000\ntitle=Intro");
    expect(meta).toContain("START=5000\nEND=8000\ntitle=Checkout\\; done");
  });

  it("adds an MP4 lead-in chapter so declared times are not clamped", () => {
    expect(mp4Chapters(chapters, "আমার সোনার বাংলা")).toEqual([
      { t: 0, name: "আমার সোনার বাংলা" },
      ...chapters,
    ]);
    expect(mp4Chapters([{ t: 0, name: "Intro" }])).toEqual([{ t: 0, name: "Intro" }]);
  });

  it("renders VTT chapter cues beside caption cues", () => {
    expect(chapterCues(chapters, 8000)).toEqual([
      { startMs: 2000, endMs: 5000, name: "Intro" },
      { startMs: 5000, endMs: 8000, name: "Checkout; done" },
    ]);
    const vtt = renderVtt([{ t: 2500, text: "Hi", durationMs: 1000 }], chapters, 8000);
    expect(vtt).toContain("chapter-1\n00:00:02.000 --> 00:00:05.000\nIntro");
    expect(vtt).toContain("00:00:02.500 --> 00:00:03.500\nHi");
  });
});

describe("encode with audio and chapters", () => {
  it("MP4 gets AAC + chapter metadata, WebM gets Opus, GIF ignores audio", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-encode-audio-"));
    const framesDir = await frames(dir);
    const music = path.join(dir, "music.wav");
    await copyFile(sfxPath("click"), music);
    const audio = {
      tracks: [{ file: music, volume: 0.3, fadeMs: 200, kind: "music" as const }],
      sfx: [
        { tMs: 100, kind: "click" as const },
        { tMs: 400, kind: "key" as const },
      ],
    };
    const chapters = [{ t: 0, name: "Intro" }];
    const outputs = await encodeOutputs(
      request(dir, framesDir, {
        outputs: [
          { file: path.join(dir, "out.mp4"), format: "mp4" },
          { file: path.join(dir, "out.webm"), format: "webm" },
          { file: path.join(dir, "out.gif"), format: "gif" },
          { file: path.join(dir, "out.vtt"), format: "vtt" },
        ],
        audio,
        chapters,
        captions: [{ t: 100, text: "Hi", durationMs: 500 }],
      }),
    );
    expect(outputs).toHaveLength(4);
    const mp4 = await probe(path.join(dir, "out.mp4"));
    expect(mp4).toContain("Audio: aac");
    expect(mp4).toContain("Chapter #0:0");
    expect(mp4).toContain("Intro");
    const webm = await probe(path.join(dir, "out.webm"));
    expect(webm).toContain("Audio: opus");
    const gif = await readFile(path.join(dir, "out.gif"));
    expect(gif.subarray(0, 6).toString()).toMatch(/^GIF8/);
    const vtt = await readFile(path.join(dir, "out.vtt"), "utf8");
    expect(vtt).toContain("chapter-1");
  });

  it("no audio request keeps MP4 silent", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "rolltape-encode-silent-"));
    const framesDir = await frames(dir);
    await encodeOutputs(request(dir, framesDir));
    const mp4 = await probe(path.join(dir, "out.mp4"));
    expect(mp4).not.toContain("Audio:");
  });
});
