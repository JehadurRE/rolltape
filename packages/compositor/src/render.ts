import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, loadImage, type Image } from "@napi-rs/canvas";
import { TapeError, type AspectName, type AspectPreset, type CaptionMark, type HighlightMark, type KeyMark, type RecordingTimeline } from "@rolltape/core";
import { buildZoomSpans, cameraAt, frameAt, sourceRect } from "./camera.js";
import { cursorAt, cursorPressed, dragPressed, ripplesAt } from "./cursor.js";
import { clamp } from "./easing.js";
import { ensureFonts } from "./fonts.js";
import { parseLinearGradient } from "./gradient.js";
import { ASPECT_SIZES, SOCIAL_SIZE, backgroundOf, chromeHeight, outputSize, type CompositeStyle } from "./style.js";

export { ensureFonts };

type DrawCtx = ReturnType<ReturnType<typeof createCanvas>["getContext"]>;

export function formatCombo(combo: string): string {
  return combo
    .split("+")
    .map((part) => {
      switch (part) {
        case "Meta":
          return "⌘";
        case "Control":
          return "⌃";
        case "Alt":
          return "⌥";
        case "Shift":
          return "⇧";
        case "Enter":
          return "↵";
        case "Escape":
          return "esc";
        case "Backspace":
          return "⌫";
        case "Tab":
          return "⇥";
        case "Space":
          return "space";
        case "ArrowUp":
          return "↑";
        case "ArrowDown":
          return "↓";
        case "ArrowLeft":
          return "←";
        case "ArrowRight":
          return "→";
        default:
          return part.length === 1 ? part.toUpperCase() : part;
      }
    })
    .join("");
}

export function captionOpacity(t: number, caption: CaptionMark): number {
  const fade = Math.min(200, Math.max(1, caption.durationMs / 4));
  if (t < caption.t || t > caption.t + caption.durationMs) return 0;
  const inAlpha = (t - caption.t) / fade;
  const outAlpha = (caption.t + caption.durationMs - t) / fade;
  return clamp(Math.min(inAlpha, outAlpha), 0, 1);
}

export interface CompositeResult {
  framesDir: string;
  frameCount: number;
  fps: number;
  width: number;
  height: number;
  posterIndex: number;
  social?: CompositeResult;
  /** Set Aspects extra canvases, one per preset. */
  aspects?: AspectComposite[];
}

export interface AspectComposite {
  aspect: AspectPreset;
  result: CompositeResult;
}

export async function compositeRecording(options: {
  timeline: RecordingTimeline;
  style: CompositeStyle;
  outDir: string;
  social?: boolean;
  log?: (message: string) => void;
}): Promise<CompositeResult> {
  if (options.style.font) {
    const loc = options.style.fontLoc ?? { line: 1, column: 1 };
    let stack: string | null;
    try {
      stack = ensureFonts(options.style.font);
    } catch (error) {
      // Corrupt/unreadable font file: keep the path-naming message, add the
      // Set Font tape position.
      throw new TapeError(error instanceof Error ? error.message : String(error), {
        file: options.style.tapeFile ?? "tape",
        line: loc.line,
        column: loc.column,
      });
    }
    if (stack === null) {
      throw new TapeError(
        `Set Font file not found or unreadable: ${options.style.font.file ?? options.style.font.family}. Paths are relative to the tape file.`,
        { file: options.style.tapeFile ?? "tape", line: loc.line, column: loc.column },
      );
    }
  }
  ensureFonts();
  const images = new Map<string, Image>();
  const load = async (file: string) => {
    const cached = images.get(file);
    if (cached) return cached;
    const image = await loadImage(file);
    images.set(file, image);
    return image;
  };

  const native = await renderSequence({
    timeline: options.timeline,
    style: options.style,
    outDir: options.outDir,
    mode: options.style.aspect,
    load,
    log: options.log,
  });

  const extras: AspectComposite[] = [];
  for (const aspect of options.style.aspects) {
    if (aspect === options.style.aspect) continue;
    const result = await renderSequence({
      timeline: options.timeline,
      style: options.style,
      outDir: path.join(options.outDir, `aspect-${aspect.replace(":", "x")}`),
      mode: aspect,
      load,
      log: options.log,
    });
    extras.push({ aspect, result });
  }
  if (extras.length > 0) native.aspects = extras;

  if (!options.social) return native;

  const social = await renderSequence({
    timeline: options.timeline,
    style: options.style,
    outDir: path.join(options.outDir, "social"),
    mode: "social",
    load,
    log: options.log,
  });
  return { ...native, social };
}

type FrameMode = AspectName | "social";

async function renderSequence(options: {
  timeline: RecordingTimeline;
  style: CompositeStyle;
  outDir: string;
  mode: FrameMode;
  load: (file: string) => Promise<Image>;
  log?: (message: string) => void;
}): Promise<CompositeResult> {
  const size =
    options.mode === "social"
      ? SOCIAL_SIZE
      : options.mode === "native"
        ? outputSize(options.style)
        : ASPECT_SIZES[options.mode];
  const fps = options.style.fps;
  const duration = Math.max(1, options.timeline.durationMs);
  const frameCount = Math.max(1, Math.round((duration / 1000) * fps));
  await mkdir(options.outDir, { recursive: true });
  const canvas = createCanvas(size.width, size.height);
  const ctx = canvas.getContext("2d");
  const spans = buildZoomSpans(options.timeline, options.style.autoZoom, options.style.zoomScale);

  for (let index = 0; index < frameCount; index++) {
    const t = Math.min(duration, (index / fps) * 1000);
    const frame = frameAt(options.timeline.frames, t);
    if (!frame) throw new Error("recording has no frames to composite.");
    const image = await options.load(frame.file);
    drawFrame(ctx, {
      style: options.style,
      timeline: options.timeline,
      image,
      t,
      mode: options.mode,
      spans,
    });
    const file = path.join(options.outDir, `frame_${String(index + 1).padStart(5, "0")}.png`);
    await writeFile(file, canvas.toBuffer("image/png"));
    if (options.log && (index === 0 || index === frameCount - 1 || index % 20 === 0)) {
      options.log(`composite ${index + 1}/${frameCount}${options.mode === "native" ? "" : ` ${options.mode}`}`);
    }
  }

  return {
    framesDir: options.outDir,
    frameCount,
    fps,
    width: size.width,
    height: size.height,
    posterIndex: posterIndex(options.timeline, frameCount, fps, duration),
  };
}

function posterIndex(timeline: RecordingTimeline, frameCount: number, fps: number, duration: number): number {
  const target = timeline.posterTimes[timeline.posterTimes.length - 1] ?? duration * 0.72;
  let best = 0;
  let bestDist = Infinity;
  for (let index = 0; index < frameCount; index++) {
    const t = Math.min(duration, (index / fps) * 1000);
    const dist = Math.abs(t - target);
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  }
  return best;
}

interface DrawInput {
  style: CompositeStyle;
  timeline: RecordingTimeline;
  image: Image;
  t: number;
  /** Legacy alias: social: true is the 720x1280 reframe. */
  social?: boolean;
  mode?: FrameMode;
  spans: ReturnType<typeof buildZoomSpans>;
}

export function drawFrame(ctx: DrawCtx, input: DrawInput): void {
  const { style, timeline, image, t, spans } = input;
  const mode: FrameMode = input.mode ?? (input.social ? "social" : style.aspect);
  const social = mode === "social";
  const family = (style.font ? ensureFonts(style.font) : null) ?? ensureFonts();
  const size = social ? SOCIAL_SIZE : mode === "native" ? outputSize(style) : ASPECT_SIZES[mode];
  // Layout, chrome, captions, and the cursor are authored in CSS pixels;
  // the native canvas is `scale` times denser so retina captures stay
  // sharp. Social and aspect canvases are fixed sizes (density 1); the
  // window is fitted onto the backdrop instead.
  const density = mode === "native" ? Math.max(1, style.scale) : 1;
  const logical = { width: size.width / density, height: size.height / density };
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.save();
  ctx.scale(density, density);
  paintBackground(ctx, logical.width, logical.height, backgroundOf(style));

  const camera = cameraAt(spans, t, { width: style.pageWidth, height: style.pageHeight });
  const focusY = style.pageHeight > 0 ? camera.cy / style.pageHeight : 0.5;
  const layout = layoutWindow(style, logical.width, logical.height, mode, focusY);
  const src = sourceRect(camera, { width: style.pageWidth, height: style.pageHeight });
  const dark = style.theme === "dark";

  ctx.save();
  ctx.shadowColor = dark ? "rgba(0,0,0,0.45)" : "rgba(15, 23, 42, 0.18)";
  ctx.shadowBlur = social ? 28 : 42;
  ctx.shadowOffsetY = social ? 16 : 24;
  roundedRect(ctx, layout.x, layout.y, layout.w, layout.h, layout.radius);
  ctx.fillStyle = dark ? "#121216" : "#ffffff";
  ctx.fill();
  ctx.restore();

  roundedRect(ctx, layout.x, layout.y, layout.w, layout.h, layout.radius);
  ctx.save();
  ctx.clip();

  if (layout.chrome > 0) {
    ctx.fillStyle = dark ? "#1c1c22" : "#f4f4f5";
    ctx.fillRect(layout.x, layout.y, layout.w, layout.chrome);
    ctx.strokeStyle = dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.06)";
    ctx.beginPath();
    ctx.moveTo(layout.x, layout.y + layout.chrome);
    ctx.lineTo(layout.x + layout.w, layout.y + layout.chrome);
    ctx.stroke();
    drawTrafficLights(ctx, layout.x + 18, layout.y + layout.chrome / 2);
    if (style.windowFrame === "browser") {
      drawUrlPill(ctx, layout, hostname(timeline.url), family, dark);
    } else {
      drawTitle(ctx, layout, timeline.title || hostname(timeline.url), family, dark);
    }
  }

  // The captured frame is pageWidth*scale pixels; src is in CSS pixels.
  const imageScale = image.width / style.pageWidth;
  ctx.drawImage(
    image,
    src.x * imageScale,
    src.y * imageScale,
    src.w * imageScale,
    src.h * imageScale,
    layout.contentX,
    layout.contentY,
    layout.contentW,
    layout.contentH,
  );

  const map = (px: number, py: number) => ({
    x: layout.contentX + ((px - src.x) / src.w) * layout.contentW,
    y: layout.contentY + ((py - src.y) / src.h) * layout.contentH,
  });

  const highlight = activeHighlight(timeline.highlights ?? [], t);
  if (highlight) drawHighlight(ctx, layout, highlight, map, dark, t);

  if (style.cursor === "smooth") {
    for (const ripple of ripplesAt(timeline.clicks, t)) {
      const point = map(ripple.x, ripple.y);
      ctx.beginPath();
      ctx.arc(point.x, point.y, ripple.radius * (layout.contentW / style.pageWidth), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,255,255,${ripple.alpha})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(point.x, point.y, ripple.radius * 0.55 * (layout.contentW / style.pageWidth), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(147, 197, 253, ${ripple.alpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const pointer = cursorAt(timeline.pointer, t);
    const screen = map(pointer.x, pointer.y);
    const pressed = cursorPressed(timeline.clicks, t) || dragPressed(timeline.drags ?? [], t);
    drawCursor(ctx, screen.x, screen.y, (pressed ? 0.9 : 1) * (social ? 0.85 : 1));
  }

  const caption = activeCaption(timeline.captions, t);
  if (caption) {
    drawCaption(ctx, layout, caption.text, caption.opacity, style.captionStyle, family, dark);
  }
  const combo = activeCombo(timeline.keys, t);
  if (combo) drawKeyBadge(ctx, layout, combo, family, dark);

  ctx.restore();

  roundedRect(ctx, layout.x + 0.5, layout.y + 0.5, layout.w - 1, layout.h - 1, layout.radius);
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.08)" : "rgba(15, 23, 42, 0.08)";
  ctx.lineWidth = 1;
  ctx.stroke();

  if (style.watermark) {
    ctx.font = `500 13px ${family}`;
    ctx.fillStyle = dark ? "rgba(255,255,255,0.55)" : "rgba(15,23,42,0.45)";
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText("made with rolltape", logical.width - 18, logical.height - 14);
  }
  ctx.restore();
}

/** Fade envelope for a Highlight: 250ms in, hold, 250ms out. */
export function highlightAlpha(t: number, mark: HighlightMark): number {
  const fade = Math.min(250, Math.max(1, mark.durationMs / 4));
  if (t < mark.t || t > mark.t + mark.durationMs) return 0;
  return clamp(Math.min((t - mark.t) / fade, (mark.t + mark.durationMs - t) / fade), 0, 1);
}

export function activeHighlight(
  highlights: readonly HighlightMark[],
  t: number,
): { mark: HighlightMark; alpha: number } | null {
  let best: { mark: HighlightMark; alpha: number } | null = null;
  for (const mark of highlights) {
    const alpha = highlightAlpha(t, mark);
    if (alpha <= 0) continue;
    if (!best || alpha >= best.alpha) best = { mark, alpha };
  }
  return best;
}

function drawHighlight(
  ctx: DrawCtx,
  layout: WindowLayout,
  active: { mark: HighlightMark; alpha: number },
  map: (px: number, py: number) => { x: number; y: number },
  dark: boolean,
  t: number,
): void {
  const { mark, alpha } = active;
  const topLeft = map(mark.box.x, mark.box.y);
  const bottomRight = map(mark.box.x + mark.box.width, mark.box.y + mark.box.height);
  const pad = 8;
  const x = topLeft.x - pad;
  const y = topLeft.y - pad;
  const w = bottomRight.x - topLeft.x + pad * 2;
  const h = bottomRight.y - topLeft.y + pad * 2;
  const radius = Math.min(14, w / 2, h / 2);

  ctx.save();
  // Spotlight: dim the page, leave the target lit. Even-odd fill cuts the
  // rounded-rect hole out of the dim layer.
  ctx.beginPath();
  ctx.rect(layout.contentX, layout.contentY, layout.contentW, layout.contentH);
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.fillStyle = `rgba(4, 6, 14, ${0.48 * alpha})`;
  ctx.fill("evenodd");
  // Glow ring, gently pulsing while held.
  const pulse = 0.75 + 0.25 * Math.sin((((t - mark.t) % 900) / 900) * Math.PI * 2);
  ctx.shadowColor = `rgba(245, 158, 11, ${0.85 * alpha})`;
  ctx.shadowBlur = 18 * pulse;
  roundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = dark ? `rgba(251, 191, 36, ${alpha})` : `rgba(217, 119, 6, ${alpha})`;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.shadowBlur = 0;
  roundedRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.55 * alpha})`;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function roundedRectPath(ctx: DrawCtx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

interface WindowLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  chrome: number;
  contentX: number;
  contentY: number;
  contentW: number;
  contentH: number;
  radius: number;
}

function layoutWindow(
  style: CompositeStyle,
  canvasW: number,
  canvasH: number,
  mode: FrameMode,
  focusY = 0.5,
): WindowLayout {
  const radius = 18;
  if (mode === "native") {
    const chrome = chromeHeight(style.windowFrame);
    return {
      x: style.padding,
      y: style.padding,
      w: style.pageWidth,
      h: style.pageHeight + chrome,
      chrome,
      contentX: style.padding,
      contentY: style.padding + chrome,
      contentW: style.pageWidth,
      contentH: style.pageHeight,
      radius,
    };
  }
  if (mode === "social") {
    const pad = 40;
    const chrome = style.windowFrame === "none" ? 0 : style.windowFrame === "browser" ? 44 : 34;
    const contentW = canvasW - pad * 2;
    const contentH = contentW * (style.pageHeight / style.pageWidth);
    const h = contentH + chrome;
    const y = clamp((canvasH - h) * 0.28, pad, canvasH - h - pad);
    return {
      x: pad,
      y,
      w: contentW,
      h,
      chrome,
      contentX: pad,
      contentY: y + chrome,
      contentW,
      contentH,
      radius: 22,
    };
  }
  // Aspect preset: fit the whole window (page + chrome) on the backdrop,
  // preserving the page aspect. 9:16 keeps the social placement bias —
  // upper third, drifting with the active zoom target — so captions and
  // platform UI have room below; the other presets centre the window.
  const margin = Math.round(Math.min(canvasW, canvasH) * 0.055);
  const chromeCss = chromeHeight(style.windowFrame);
  const fit = Math.min(
    (canvasW - margin * 2) / style.pageWidth,
    (canvasH - margin * 2) / (style.pageHeight + chromeCss),
  );
  const contentW = style.pageWidth * fit;
  const contentH = style.pageHeight * fit;
  const chrome = chromeCss * fit;
  const h = contentH + chrome;
  const x = (canvasW - contentW) / 2;
  const y =
    mode === "9:16"
      ? clamp((canvasH - h) * clamp(0.28 + (focusY - 0.5) * 0.24, 0.14, 0.44), margin, canvasH - h - margin)
      : (canvasH - h) / 2;
  return {
    x,
    y,
    w: contentW,
    h,
    chrome,
    contentX: x,
    contentY: y + chrome,
    contentW,
    contentH,
    radius: Math.max(10, 18 * fit),
  };
}

function paintBackground(ctx: DrawCtx, width: number, height: number, spec: string): void {
  const parsed = parseLinearGradient(spec);
  if (!parsed) {
    ctx.fillStyle = spec;
    ctx.fillRect(0, 0, width, height);
    return;
  }
  const rad = ((parsed.angle - 90) * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const len = Math.hypot(width, height) / 2;
  const gradient = ctx.createLinearGradient(
    cx - Math.cos(rad) * len,
    cy - Math.sin(rad) * len,
    cx + Math.cos(rad) * len,
    cy + Math.sin(rad) * len,
  );
  parsed.stops.forEach((stop, index) => {
    const at = stop.at ?? index / Math.max(1, parsed.stops.length - 1);
    gradient.addColorStop(clamp(at, 0, 1), stop.color);
  });
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function drawTrafficLights(ctx: DrawCtx, x: number, y: number): void {
  const colors = ["#ff5f57", "#febc2e", "#28c840"];
  colors.forEach((color, index) => {
    ctx.beginPath();
    ctx.arc(x + index * 20, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  });
}

function drawTitle(ctx: DrawCtx, layout: WindowLayout, title: string, family: string, dark: boolean): void {
  ctx.font = `500 14px ${family}`;
  ctx.fillStyle = dark ? "#e4e4e7" : "#3f3f46";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const max = layout.w - 140;
  ctx.fillText(ellipsize(ctx, title || "rolltape", max), layout.x + layout.w / 2, layout.y + layout.chrome / 2);
}

function drawUrlPill(ctx: DrawCtx, layout: WindowLayout, host: string, family: string, dark: boolean): void {
  const text = host || "localhost";
  ctx.font = `500 13px ${family}`;
  const width = clamp(ctx.measureText(text).width + 36, 180, layout.w - 120);
  const height = 28;
  const x = layout.x + (layout.w - width) / 2;
  const y = layout.y + (layout.chrome - height) / 2;
  roundedRect(ctx, x, y, width, height, 9);
  ctx.fillStyle = dark ? "#111114" : "#ffffff";
  ctx.fill();
  ctx.fillStyle = dark ? "#d4d4d8" : "#3f3f46";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ellipsize(ctx, text, width - 24), x + width / 2, y + height / 2 + 0.5);
}

function drawCursor(ctx: DrawCtx, x: number, y: number, scale: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 19);
  ctx.lineTo(4.8, 14.6);
  ctx.lineTo(8.4, 21.4);
  ctx.lineTo(11.5, 20.1);
  ctx.lineTo(7.8, 13.4);
  ctx.lineTo(14.2, 13.2);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.restore();
}

function drawCaption(
  ctx: DrawCtx,
  layout: WindowLayout,
  text: string,
  opacity: number,
  style: CompositeStyle["captionStyle"],
  family: string,
  dark: boolean,
): void {
  const maxWidth = layout.contentW - 64;
  const size = style === "minimal" ? 16 : 22;
  ctx.font = `600 ${size}px ${family}`;
  const label = ellipsize(ctx, text, maxWidth - 36);
  const textWidth = ctx.measureText(label).width;
  const padX = style === "minimal" ? 14 : 18;
  const height = style === "minimal" ? 34 : 48;
  const width = Math.min(maxWidth, textWidth + padX * 2);
  const x = style === "subtitle" ? layout.contentX + (layout.contentW - width) / 2 : layout.contentX + 28;
  const y = layout.contentY + layout.contentH - height - (style === "minimal" ? 18 : 26);
  ctx.save();
  ctx.globalAlpha = opacity;
  roundedRect(ctx, x, y, width, height, 12);
  ctx.fillStyle = dark ? "rgba(9, 10, 16, 0.82)" : "rgba(15, 23, 42, 0.88)";
  ctx.fill();
  ctx.fillStyle = "#f8fafc";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + padX, y + height / 2 + 0.5);
  ctx.restore();
}

function drawKeyBadge(ctx: DrawCtx, layout: WindowLayout, combo: string, family: string, dark: boolean): void {
  ctx.font = `600 16px ${family}`;
  const width = ctx.measureText(combo).width + 22;
  const height = 32;
  const x = layout.contentX + layout.contentW - width - 20;
  const y = layout.contentY + 16;
  roundedRect(ctx, x, y, width, height, 9);
  ctx.fillStyle = dark ? "rgba(9,10,16,0.8)" : "rgba(255,255,255,0.9)";
  ctx.fill();
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.08)";
  ctx.stroke();
  ctx.fillStyle = dark ? "#f8fafc" : "#111827";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(combo, x + width / 2, y + height / 2 + 0.5);
}

function activeCaption(captions: readonly CaptionMark[], t: number): { text: string; opacity: number } | null {
  let best: { text: string; opacity: number } | null = null;
  for (const caption of captions) {
    const opacity = captionOpacity(t, caption);
    if (opacity <= 0) continue;
    if (!best || opacity >= best.opacity) best = { text: caption.text, opacity };
  }
  return best;
}

function activeCombo(keys: readonly KeyMark[], t: number): string | null {
  for (let index = keys.length - 1; index >= 0; index--) {
    const key = keys[index];
    if (!key) continue;
    if (t >= key.t && t <= key.t + 880) return formatCombo(key.combo);
  }
  return null;
}

function ellipsize(ctx: DrawCtx, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let value = text;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1);
  return `${value}…`;
}

function hostname(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^https?:\/\//, "");
  }
}

function roundedRect(ctx: DrawCtx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
