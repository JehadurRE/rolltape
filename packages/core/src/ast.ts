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
  "TitleCard",
  "OutroCard",
  "Chapter",
  "Cue",
  "Audio",
  "Compare",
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
  "Device",
  "StatusBar",
  "Sound",
  "Motion",
  "Compare",
  "FollowCursor",
  "Capture",
  "Camera",
  "Attribution",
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
  /** Await a URL pattern (glob, or substring when it has no *) after the click. */
  waitUrl?: string;
  /** Await a ready selector after the click, before the next snapshot. */
  waitTarget?: string;
  /** Timeout for waitUrl/waitTarget. Default 15s. */
  waitTimeoutMs?: number;
  /** Exact accessible-name / text match (role targets; text is exact by default). */
  exact?: boolean;
  /** 0-based occurrence among visible matches, or "last". */
  nth?: number | "last";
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
  exact?: boolean;
  nth?: number | "last";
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
  /** Place this caption at a named Cue/Chapter instead of the sequential clock. */
  atCue?: string;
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

export interface TitleCardStatement extends Located {
  type: "titleCard";
  title: string;
  subtitle?: string;
  durationMs: number;
}

export interface OutroCardStatement extends Located {
  type: "outroCard";
  title: string;
  subtitle?: string;
  durationMs: number;
}

export interface ChapterStatement extends Located {
  type: "chapter";
  name: string;
}

export interface CueStatement extends Located {
  type: "cue";
  name: string;
}

export type AudioKind = "music" | "voice";

export interface AudioStatement extends Located {
  type: "audio";
  file: string;
  volume: number;
  fadeMs: number;
  kind: AudioKind;
  /** Start this track at a named Cue/Chapter instead of t=0. */
  atCue?: string;
}

export interface CompareStatement extends Located {
  type: "compare";
  /** Before-state image (.png/.jpg/.webp) or a .tape recorded for its last frame. */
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
  | MockHarStatement
  | TitleCardStatement
  | OutroCardStatement
  | ChapterStatement
  | CueStatement
  | AudioStatement
  | CompareStatement;

export interface TapeDocument {
  file: string;
  source: string;
  statements: Statement[];
}

export type ScrollDirection = "up" | "down" | "left" | "right";

export type ThemeName = "light" | "dark" | "both";
export type WindowFrameName = "macos" | "browser" | "none" | "iphone" | "android" | "tablet";
export type DeviceName = "iphone-15" | "pixel-8" | "ipad";
export type MotionName = "smooth" | "spring";
export type CompareMode = "split" | "slider";

/** Set Device presets: viewport (CSS px), matching frame, capture density. */
export const DEVICE_PRESETS: Record<
  DeviceName,
  { width: number; height: number; frame: WindowFrameName; scale: number; playwrightDevice: string }
> = {
  // Screen sizes (not the shorter in-browser viewport Playwright reports),
  // so the composited device frame has real phone proportions. The
  // recorder still takes user agent / touch / isMobile from Playwright's
  // `devices` entry named here.
  "iphone-15": { width: 393, height: 852, frame: "iphone", scale: 3, playwrightDevice: "iPhone 15" },
  "pixel-8": { width: 412, height: 915, frame: "android", scale: 3, playwrightDevice: "Pixel 8" },
  ipad: { width: 810, height: 1080, frame: "tablet", scale: 2, playwrightDevice: "iPad (gen 7)" },
};

export interface CardSpec {
  title: string;
  subtitle?: string;
  durationMs: number;
  loc: SourceSpan;
}

export interface AudioTrack {
  file: string;
  volume: number;
  fadeMs: number;
  kind: AudioKind;
  atCue?: string;
  loc: SourceSpan;
}

export type CaptureMode = "steps" | "continuous";
/** fit: viewport fixed, no auto zoom/pan. zoom: existing auto-zoom camera. */
export type CameraPreset = "fit" | "zoom";
export type CursorStyle = "smooth" | "none";
export type CaptionStyleName = "lower-third" | "subtitle" | "minimal";
export type ColorSchemeName = "light" | "dark" | "no-preference";
export type OutputFormat = "mp4" | "webm" | "gif" | "webp" | "png" | "apng" | "srt" | "vtt" | "html";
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
  | {
      kind: "click";
      target: string;
      waitUrl?: string;
      waitTarget?: string;
      waitTimeoutMs?: number;
      exact?: boolean;
      nth?: number | "last";
      loc: SourceSpan;
    }
  | { kind: "type"; target?: string; text: string; delayMs: number; loc: SourceSpan }
  | { kind: "key"; key: string; loc: SourceSpan }
  | { kind: "hover"; target: string; exact?: boolean; nth?: number | "last"; loc: SourceSpan }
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
  | { kind: "caption"; text: string; durationMs: number; atCue?: string; loc: SourceSpan }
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
  | { kind: "mockHar"; file: string; loc: SourceSpan }
  | { kind: "chapter"; name: string; loc: SourceSpan }
  | { kind: "cue"; name: string; loc: SourceSpan };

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
  /** Set Device preset, when one was declared. */
  device?: DeviceName;
  /** Draw the device status bar (time, signal, battery). Default true. */
  statusBar: boolean;
  /** Set Sound on: mix click/keystroke SFX into MP4/WebM. */
  sound: boolean;
  /** Camera motion: current easing (smooth, default) or spring. */
  motion: MotionName;
  /** Compare <before> layout. Default split. */
  compareMode: CompareMode;
  /** While zoomed, keep following the cursor (spring/smooth camera). */
  followCursor: boolean;
  /** steps (default, deterministic stills) or continuous (real-time sampling during Wait/Sleep). */
  capture: CaptureMode;
  /** Camera preset: fit (fixed viewport) or zoom (auto-zoom, default). */
  camera: CameraPreset;
  /** Optional attribution footer text below the viewport. Off when unset. */
  attribution?: string;
  titleCard?: CardSpec;
  outroCard?: CardSpec;
  audio: AudioTrack[];
  compare?: { file: string; loc: SourceSpan };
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

export interface ChapterMark {
  t: number;
  name: string;
}

export type CueEventName = "pointer-down" | "selector-ready" | "navigation-ready";

export interface CueMark {
  t: number;
  name: string;
  kind: "cue" | "chapter" | "action" | "event";
  /** For kind "event": which media event this timestamp marks. */
  event?: CueEventName;
  /** For kind "event": the selector / URL the event belongs to. */
  target?: string;
}

export interface CardMark {
  title: string;
  subtitle?: string;
  durationMs: number;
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
  /** Chapter marks on the virtual clock (title-card offset included). */
  chapters?: ChapterMark[];
  /** Cue/Chapter/action/event timestamps on the exported clock, for narration alignment. */
  cues?: CueMark[];
  /** Camera preset the tape was recorded with (export hooks / manifest). */
  camera?: CameraPreset;
  /** Attribution footer text, when Set Attribution was declared. */
  attribution?: string;
  titleCard?: CardMark;
  outroCard?: CardMark;
  /** Typed-character timestamps, for keystroke SFX. */
  typed?: { t: number }[];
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
  cardDurationMs: 2000,
  statusBar: true,
  sound: false,
  motion: "smooth" as MotionName,
  compareMode: "split" as CompareMode,
  followCursor: false,
  capture: "steps" as CaptureMode,
  camera: "zoom" as CameraPreset,
};

export const MAX_ACTION_MS = 30_000;
export const MAX_TAPE_MS = 120_000;
