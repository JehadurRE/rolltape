import type { CaptionMark, ChapterMark } from "@rolltape/core";
import { captionCues, chapterCues } from "./captions.js";

/** Click hotspot as canvas fractions (0..1), from the compositor. */
export interface PlayerHotspot {
  t: number;
  x: number;
  y: number;
}

export interface HtmlPlayerInput {
  title: string;
  theme: "dark" | "light";
  durationMs: number;
  width: number;
  height: number;
  /** Base64 MP4 (H.264/AAC) embedded as a data URI. */
  videoBase64: string;
  /** Base64 PNG poster embedded as a data URI. */
  posterBase64: string;
  chapters?: readonly ChapterMark[];
  /** Lead-in chapter name before the first declared chapter. */
  chapterLeadIn?: string;
  captions?: readonly CaptionMark[];
  hotspots?: readonly PlayerHotspot[];
}

/**
 * Escape a JSON string for safe embedding in a <script> block: a user
 * string containing `</script>` must never close the block, and the
 * JS line separators U+2028/U+2029 are escaped for older parsers.
 */
export function escapeJsonForScript(json: string): string {
  return json
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * A single self-contained HTML player: zero external dependencies,
 * works from file:// or any static host. All user strings (title,
 * chapters, captions) reach the DOM through textContent only; the
 * embedded timeline JSON is script-escaped.
 */
export function renderHtmlPlayer(input: HtmlPlayerInput): string {
  const durationMs = Math.max(1, Math.round(input.durationMs));
  const chapters = chapterCues(input.chapters ?? [], durationMs).map((cue) => ({
    startMs: cue.startMs,
    endMs: cue.endMs,
    name: cue.name,
  }));
  if (chapters.length > 0 && chapters[0]!.startMs > 0) {
    chapters.unshift({
      startMs: 0,
      endMs: chapters[0]!.startMs,
      name: input.chapterLeadIn ?? "Intro",
    });
  }
  const data = {
    title: input.title,
    theme: input.theme,
    durationMs,
    width: input.width,
    height: input.height,
    video: `data:video/mp4;base64,${input.videoBase64}`,
    poster: `data:image/png;base64,${input.posterBase64}`,
    chapters,
    captions: captionCues(input.captions ?? []).map((cue) => ({
      startMs: cue.startMs,
      endMs: cue.endMs,
      text: cue.text,
    })),
    hotspots: (input.hotspots ?? []).map((hotspot, index) => ({
      t: Math.round(hotspot.t),
      x: hotspot.x,
      y: hotspot.y,
      label: `Step ${index + 1}`,
    })),
  };
  const json = escapeJsonForScript(JSON.stringify(data));
  return `<!doctype html>
<html lang="en" data-theme="${input.theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>rolltape demo</title>
<style>
:root{color-scheme:dark;--bg:#0b0b10;--panel:#14141c;--text:#f4f4f8;--muted:#a1a1b3;--accent:#8b5cf6;--line:rgba(255,255,255,.12)}
html[data-theme="light"]{color-scheme:light;--bg:#f4f4f8;--panel:#ffffff;--text:#17171f;--muted:#5b5b6b;--accent:#7c3aed;--line:rgba(15,23,42,.14)}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;justify-content:center;padding:24px 16px}
.rt-player{width:min(960px,100%);background:var(--panel);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.rt-title{padding:14px 18px 10px;font-weight:650;font-size:17px}
.rt-stage{position:relative;background:#000;display:flex;justify-content:center;max-height:75vh}
.rt-video-wrap{position:relative;line-height:0;max-width:100%}
.rt-stage video{display:block;width:100%;height:100%;max-height:75vh}
.rt-hotspots{position:absolute;inset:0}
.rt-caption-bar{display:flex;justify-content:center;align-items:center;min-height:46px;padding:7px 18px}
.rt-caption{max-width:86%;background:rgba(0,0,0,.78);color:#fff;padding:6px 14px;border-radius:999px;text-align:center;pointer-events:none}
.rt-caption[hidden]{display:block;visibility:hidden}
.rt-hotspot{position:absolute;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;border:2px solid #fff;background:rgba(139,92,246,.55);cursor:pointer;padding:0}
.rt-hotspot::after{content:"";position:absolute;inset:-9px;border-radius:50%;border:2px solid rgba(139,92,246,.7);animation:rt-pulse 1.6s ease-out infinite}
@keyframes rt-pulse{from{transform:scale(.55);opacity:1}to{transform:scale(1.15);opacity:0}}
.rt-bar{padding:12px 18px 16px;display:flex;flex-direction:column;gap:10px}
.rt-scrub{position:relative;height:22px}
.rt-scrub input[type=range]{width:100%;accent-color:var(--accent);margin:0}
.rt-marker{position:absolute;top:1px;width:3px;height:12px;margin-left:-1px;background:var(--accent);border-radius:2px;pointer-events:none}
.rt-chapters{display:flex;flex-wrap:wrap;gap:6px}
.rt-chapters button,.rt-controls button,.rt-controls select{background:transparent;color:var(--text);border:1px solid var(--line);border-radius:999px;padding:5px 12px;cursor:pointer;font:inherit;font-size:13px}
.rt-chapters button[aria-current="true"]{background:var(--accent);border-color:var(--accent);color:#fff}
.rt-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rt-time{color:var(--muted);font-variant-numeric:tabular-nums;font-size:13px}
.rt-controls .rt-spacer{flex:1}
button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
</style>
</head>
<body>
<main class="rt-player" id="rt-player"></main>
<script>
"use strict";
const DATA = ${json};
const root = document.getElementById("rt-player");
document.title = DATA.title || "rolltape demo";
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
const title = el("div", "rt-title", DATA.title);
root.appendChild(title);
const stage = el("div", "rt-stage");
// The wrap is exactly the video box: width capped by the stage and by
// 75vh at the video aspect ratio, so portrait video fits the viewport
// height instead of stretching to the player width, and the hotspot
// overlay (percentages of the wrap) stays aligned to the video itself,
// never to the letterbox around it.
const videoWrap = el("div", "rt-video-wrap");
const aspect = DATA.width > 0 && DATA.height > 0 ? DATA.width / DATA.height : 16 / 9;
videoWrap.style.aspectRatio = String(aspect);
videoWrap.style.width = "min(100%, " + 75 * aspect + "vh)";
const video = document.createElement("video");
video.src = DATA.video;
video.poster = DATA.poster;
video.width = DATA.width;
video.height = DATA.height;
video.playsInline = true;
video.preload = "metadata";
video.setAttribute("aria-label", DATA.title);
videoWrap.appendChild(video);
const hotspotLayer = el("div", "rt-hotspots");
videoWrap.appendChild(hotspotLayer);
stage.appendChild(videoWrap);
root.appendChild(stage);
// Toggleable captions live in their own bar below the stage, never
// overlaid on the burned-in captions inside the video.
const captionBar = el("div", "rt-caption-bar");
const captionBox = el("div", "rt-caption");
captionBox.hidden = true;
captionBox.setAttribute("aria-live", "polite");
captionBar.appendChild(captionBox);
if (DATA.captions.length) root.appendChild(captionBar);

const bar = el("div", "rt-bar");
const scrubWrap = el("div", "rt-scrub");
const scrub = document.createElement("input");
scrub.type = "range";
scrub.min = "0";
scrub.max = String(DATA.durationMs);
scrub.step = "10";
scrub.value = "0";
scrub.setAttribute("aria-label", "Seek");
scrubWrap.appendChild(scrub);
for (const chapter of DATA.chapters) {
  const marker = el("span", "rt-marker");
  marker.style.left = (DATA.durationMs ? (chapter.startMs / DATA.durationMs) * 100 : 0) + "%";
  marker.title = chapter.name;
  scrubWrap.appendChild(marker);
}
bar.appendChild(scrubWrap);

const chapterRow = el("div", "rt-chapters");
const chapterButtons = DATA.chapters.map((chapter) => {
  const button = el("button", "", chapter.name);
  button.type = "button";
  button.addEventListener("click", () => { seek(chapter.startMs); video.play(); });
  chapterRow.appendChild(button);
  return button;
});
if (DATA.chapters.length) bar.appendChild(chapterRow);

const controls = el("div", "rt-controls");
const playBtn = el("button", "", "Play");
playBtn.type = "button";
const timeLabel = el("span", "rt-time", "0:00 / 0:00");
const spacer = el("span", "rt-spacer");
const captionBtn = el("button", "", "Captions on");
captionBtn.type = "button";
captionBtn.setAttribute("aria-pressed", "true");
const speed = document.createElement("select");
speed.setAttribute("aria-label", "Playback speed");
for (const rate of [0.75, 1, 1.5, 2]) {
  const option = document.createElement("option");
  option.value = String(rate);
  option.textContent = rate + "x";
  if (rate === 1) option.selected = true;
  speed.appendChild(option);
}
const muteBtn = el("button", "", "Mute");
muteBtn.type = "button";
const fullBtn = el("button", "", "Fullscreen");
fullBtn.type = "button";
controls.append(playBtn, timeLabel, spacer, captionBtn, speed, muteBtn, fullBtn);
bar.appendChild(controls);
root.appendChild(bar);

let captionsOn = true;
function fmt(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}
function seek(ms) {
  video.currentTime = Math.min(DATA.durationMs, Math.max(0, ms)) / 1000;
  sync();
}
function activeAt(list, ms, startKey, endKey) {
  return list.find((item) => ms >= item[startKey] && ms < item[endKey]);
}
function sync() {
  const ms = video.currentTime * 1000;
  if (document.activeElement !== scrub) scrub.value = String(Math.round(ms));
  timeLabel.textContent = fmt(ms) + " / " + fmt(DATA.durationMs);
  playBtn.textContent = video.paused ? "Play" : "Pause";
  const chapter = activeAt(DATA.chapters, ms, "startMs", "endMs");
  chapterButtons.forEach((button, index) => {
    button.setAttribute("aria-current", DATA.chapters[index] === chapter ? "true" : "false");
  });
  const cue = captionsOn ? activeAt(DATA.captions, ms, "startMs", "endMs") : undefined;
  captionBox.hidden = !cue;
  if (cue && captionBox.textContent !== cue.text) captionBox.textContent = cue.text;
  hotspotLayer.replaceChildren();
  for (const hotspot of DATA.hotspots) {
    if (Math.abs(ms - hotspot.t) > 900) continue;
    const dot = el("button", "rt-hotspot");
    dot.type = "button";
    dot.style.left = hotspot.x * 100 + "%";
    dot.style.top = hotspot.y * 100 + "%";
    dot.title = hotspot.label + " · " + fmt(hotspot.t);
    dot.setAttribute("aria-label", dot.title);
    dot.addEventListener("click", () => { seek(hotspot.t); video.play(); });
    hotspotLayer.appendChild(dot);
  }
}
playBtn.addEventListener("click", () => { if (video.paused) video.play(); else video.pause(); });
video.addEventListener("click", () => { if (video.paused) video.play(); else video.pause(); });
scrub.addEventListener("input", () => seek(Number(scrub.value)));
captionBtn.addEventListener("click", () => {
  captionsOn = !captionsOn;
  captionBtn.textContent = captionsOn ? "Captions on" : "Captions off";
  captionBtn.setAttribute("aria-pressed", String(captionsOn));
  sync();
});
speed.addEventListener("change", () => { video.playbackRate = Number(speed.value); });
muteBtn.addEventListener("click", () => {
  video.muted = !video.muted;
  muteBtn.textContent = video.muted ? "Unmute" : "Mute";
});
fullBtn.addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (root.requestFullscreen) root.requestFullscreen();
});
document.addEventListener("keydown", (event) => {
  if (event.target && /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
  if (event.code === "Space") { event.preventDefault(); if (video.paused) video.play(); else video.pause(); }
  else if (event.key === "ArrowRight") seek(video.currentTime * 1000 + 5000);
  else if (event.key === "ArrowLeft") seek(video.currentTime * 1000 - 5000);
});
video.addEventListener("timeupdate", sync);
video.addEventListener("play", sync);
video.addEventListener("pause", sync);
video.addEventListener("loadedmetadata", sync);
sync();
</script>
</body>
</html>
`;
}
