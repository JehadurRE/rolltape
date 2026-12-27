import type { SourceSpan } from "./errors.js";

export const COMMANDS = [
  "Output",
  "Set",
  "Goto",
  "Click",
  "Type",
  "Key",
  "Press",
  "Hover",
  "Scroll",
  "Wait",
  "Sleep",
  "Zoom",
  "Highlight",
  "Drag",
  "Caption",
  "Mask",
  "Screenshot",
  "Variant",
  "Upload",
  "Mock",
  "MockHar",
] as const;

export type CommandName = (typeof COMMANDS)[number];

export const SET_KEYS = [
  "Width",
  "Height",
  "Fps",
  "Theme",
  "Background",
  "Padding",
  "WindowFrame",
  "Cursor",
  "AutoZoom",
  "ZoomScale",
  "Scale",
  "Locale",
  "ColorScheme",
  "MaxGifSize",
  "CaptionStyle",
  "Viewport",
  "Social",
  "Watermark",
  "Quality",
  "WebmCodec",
  "WebpQuality",
  "MaxSize",
  "Aspect",
  "Aspects",
  "Font",
] as const;

export type SetKey = (typeof SET_KEYS)[number];

export interface Located {
  loc: SourceSpan;
}

export interface OutputStatement extends Located {
  type: "output";
  files: string[];
}

export interface SetStatement extends Located {
  type: "set";
  key: SetKey;
  value: string;
}

export interface GotoStatement extends Located {
  type: "goto";
  url: string;
}

export interface ClickStatement extends Located {
  type: "click";
  target: string;
}

export interface TypeStatement extends Located {
  type: "type";
  target?: string;
  text: string;
  delayMs?: number;
}

export interface KeyStatement extends Located {
  type: "key";
  key: string;
}

export interface HoverStatement extends Located {
  type: "hover";
  target: string;
}

export interface ScrollStatement extends Located {
  type: "scroll";
  target?: string;
  direction: "up" | "down" | "left" | "right";
  amount: number;
}

export interface WaitStatement extends Located {
  type: "wait";
  target?: string;
  text?: string;
  timeoutMs?: number;
}

export interface SleepStatement extends Located {
  type: "sleep";
  ms: number;
}

export interface ZoomStatement extends Located {
  type: "zoom";
  target: string;
  scale: number;
  durationMs: number;
}

export interface HighlightStatement extends Located {
  type: "highlight";
  target: string;
  durationMs: number;
}

export interface DragStatement extends Located {
  type: "drag";
  from: string;
  to: string;
  durationMs: number;
}

export interface CaptionStatement extends Located {
  type: "caption";
  text: string;
  durationMs: number;
}

export interface MaskStatement extends Located {
  type: "mask";
  selector: string;
}

export interface ScreenshotStatement extends Located {
  type: "screenshot";
  path?: string;
}

export interface VariantDimension {
  name: string;
  values: string[];
}

export interface VariantStatement extends Located {
  type: "variant";
  dimensions: VariantDimension[];
}

export interface UploadStatement extends Located {
  type: "upload";
  target: string;
  files: string[];
}

/** Body of a Mock: inline JSON text, or a fixture file relative to the tape. */
export type MockBody = { kind: "inline"; json: string } | { kind: "file"; file: string };

export interface MockStatement extends Located {
  type: "mock";
  /** HTTP method, upper-case, or "*" for any method. */
  method: string;
  /** Playwright URL glob matching the request URL. */
  pattern: string;
  status: number;
  body?: MockBody;
  delayMs?: number;
}

export interface MockHarStatement extends Located {
  type: "mockHar";
  file: string;
}

export type Statement =
  | OutputStatement
  | SetStatement
  | GotoStatement
  | ClickStatement
  | TypeStatement
  | KeyStatement
  | HoverStatement
  | ScrollStatement
  | WaitStatement
  | SleepStatement
  | ZoomStatement
  | HighlightStatement
  | DragStatement
  | CaptionStatement
  | MaskStatement
  | ScreenshotStatement
  | VariantStatement
  | UploadStatement
  | MockStatement
  | MockHarStatement;

export interface TapeDocument {
  file: string;
  source: string;
  statements: Statement[];
}

export type ScrollDirection = "up" | "down" | "left" | "right";

export type ThemeName = "light" | "dark" | "both";
export type WindowFrameName = "macos" | "browser" | "none";
export type CursorStyle = "smooth" | "none";
export type CaptionStyleName = "lower-third" | "subtitle" | "minimal";
export type ColorSchemeName = "light" | "dark" | "no-preference";
export type OutputFormat = "mp4" | "webm" | "gif" | "webp" | "png" | "apng" | "srt" | "vtt";
export type QualityName = "draft" | "standard" | "high";
export type WebmCodecName = "vp9" | "av1";
export type AspectName = "native" | "16:9" | "1:1" | "9:16" | "4:3";
/** Aspect presets that produce a fixed-size canvas (everything but native). */
export type AspectPreset = Exclude<AspectName, "native">;

export interface OutputSpec {
  file: string;
  format: OutputFormat;
}

export type Action =
  | { kind: "goto"; url: string; loc: SourceSpan }
  | { kind: "click"; target: string; loc: SourceSpan }
  | { kind: "type"; target?: string; text: string; delayMs: number; loc: SourceSpan }
  | { kind: "key"; key: string; loc: SourceSpan }
  | { kind: "hover"; target: string; loc: SourceSpan }
  | {
      kind: "scroll";
      target?: string;
      direction: ScrollDirection;
      amount: number;
      loc: SourceSpan;
    }
  | { kind: "wait"; target?: string; text?: string; timeoutMs: number; loc: SourceSpan }
  | { kind: "sleep"; ms: number; loc: SourceSpan }
  | { kind: "zoom"; target: string; scale: number; durationMs: number; loc: SourceSpan }
  | { kind: "highlight"; target: string; durationMs: number; loc: SourceSpan }
  | { kind: "drag"; from: string; to: string; durationMs: number; loc: SourceSpan }
  | { kind: "caption"; text: string; durationMs: number; loc: SourceSpan }
  | { kind: "screenshot"; path?: string; loc: SourceSpan }
  | { kind: "upload"; target: string; files: string[]; loc: SourceSpan }
  | {
      kind: "mock";
      method: string;
      pattern: string;
      status: number;
      body?: MockBody;
      delayMs: number;
      loc: SourceSpan;
    }
  | { kind: "mockHar"; file: string; loc: SourceSpan };

export interface VariantAxis {
  name: string;
  values: string[];
  loc: SourceSpan;
}

export interface TapeConfig {
  file: string;
  width: number;
  height: number;
  fps: number;
  theme: ThemeName;
  background?: string;
  backgroundExplicit: boolean;
  padding: number;
  windowFrame: WindowFrameName;
  cursor: CursorStyle;
  autoZoom: boolean;
  zoomScale: number;
  /** Capture density: 1, 2, or 3. Default 2 (retina). */
  scale: number;
  locale: string;
  colorScheme?: ColorSchemeName;
  colorSchemeExplicit: boolean;
  maxGifSize: number;
  captionStyle: CaptionStyleName;
  social: boolean;
  watermark: boolean;
  quality: QualityName;
  webmCodec: WebmCodecName;
  webpQuality: number;
  /** Primary canvas preset. "native" keeps the viewport-plus-padding size. */
  aspect: AspectName;
  /** Extra aspect canvases written beside each visual output. */
  aspects: AspectPreset[];
  /** Set Font value: a font file relative to the tape, or an installed family. */
  font?: string;
  fontLoc?: SourceSpan;
  outputs: OutputSpec[];
  actions: Action[];
  masks: string[];
  variants: VariantAxis[];
}

export interface ResolvedTape {
  id: string;
  label: string;
  values: Record<string, string>;
  config: TapeConfig;
}

export interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PointerKeyframe {
  t: number;
  x: number;
  y: number;
}

export interface ClickMark {
  t: number;
  x: number;
  y: number;
}

export interface CaptionMark {
  t: number;
  text: string;
  durationMs: number;
}

export interface ZoomMark {
  t: number;
  durationMs: number;
  scale: number;
  x: number;
  y: number;
}

export interface HighlightMark {
  t: number;
  durationMs: number;
  box: BBox;
}

export interface DragMark {
  t: number;
  durationMs: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

export interface KeyMark {
  t: number;
  combo: string;
}

export interface FrameRef {
  t: number;
  file: string;
}

export interface RecordingTimeline {
  version: 1;
  url: string;
  title: string;
  width: number;
  height: number;
  durationMs: number;
  frames: FrameRef[];
  pointer: PointerKeyframe[];
  clicks: ClickMark[];
  captions: CaptionMark[];
  zooms: ZoomMark[];
  highlights: HighlightMark[];
  drags: DragMark[];
  /** Capture density the frames were recorded at (deviceScaleFactor). */
  scale: number;
  keys: KeyMark[];
  posterTimes: number[];
  locale: string;
  colorScheme: ColorSchemeName;
}

export const DEFAULTS = {
  width: 1280,
  height: 800,
  fps: 24,
  theme: "dark" as ThemeName,
  padding: 72,
  windowFrame: "macos" as WindowFrameName,
  cursor: "smooth" as CursorStyle,
  autoZoom: true,
  zoomScale: 1.5,
  scale: 2,
  locale: "en-US",
  maxGifSize: 4 * 1024 * 1024,
  captionStyle: "lower-third" as CaptionStyleName,
  social: false,
  watermark: true,
  quality: "standard" as QualityName,
  webmCodec: "vp9" as WebmCodecName,
  webpQuality: 78,
  aspect: "native" as AspectName,
  typeDelayMs: 30,
  captionDurationMs: 2000,
  zoomDurationMs: 1000,
  highlightDurationMs: 1600,
  dragDurationMs: 900,
};

export const MAX_ACTION_MS = 30_000;
export const MAX_TAPE_MS = 120_000;
