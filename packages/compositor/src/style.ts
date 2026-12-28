import type {
  AspectName,
  AspectPreset,
  CameraPreset,
  CaptionStyleName,
  ColorSchemeName,
  CompareMode,
  CursorStyle,
  MotionName,
  TapeConfig,
  WindowFrameName,
} from "@rolltape/core";
import { isFontFile, resolveTapeFilePath } from "@rolltape/core";
import type { CustomFont } from "./fonts.js";

export interface CompositeStyle {
  pageWidth: number;
  pageHeight: number;
  fps: number;
  padding: number;
  windowFrame: WindowFrameName;
  cursor: CursorStyle;
  autoZoom: boolean;
  zoomScale: number;
  /** Capture/composite density: 1, 2, or 3. Layout stays in CSS pixels. */
  scale: number;
  captionStyle: CaptionStyleName;
  background?: string;
  watermark: boolean;
  theme: "light" | "dark";
  colorScheme: ColorSchemeName;
  /** Primary canvas preset; "native" is viewport plus padding. */
  aspect: AspectName;
  /** Extra aspect canvases to composite beside the primary. */
  aspects: AspectPreset[];
  /** Set Font, resolved against the tape directory when it is a file. */
  font?: CustomFont;
  fontLoc?: { line: number; column: number };
  tapeFile?: string;
  /** Device status bar (time/signal/battery) inside device frames. */
  statusBar: boolean;
  motion: MotionName;
  compareMode: CompareMode;
  followCursor: boolean;
  /** Camera preset: fit (fixed viewport) or zoom (auto-zoom). */
  camera: CameraPreset;
  /** Optional attribution footer text below the viewport. Off when unset. */
  attribution?: string;
  /** Before-state image for Compare, already resolved/recorded by the CLI. */
  compareImage?: string;
}

export function styleFromConfig(
  config: TapeConfig,
  options: { allowOutsidePaths?: boolean } = {},
): CompositeStyle {
  const theme = config.theme === "light" ? "light" : "dark";
  const style: CompositeStyle = {
    pageWidth: config.width,
    pageHeight: config.height,
    fps: config.fps,
    padding: config.padding,
    windowFrame: config.windowFrame,
    cursor: config.cursor,
    autoZoom: config.autoZoom,
    zoomScale: config.zoomScale,
    scale: config.scale,
    captionStyle: config.captionStyle,
    watermark: config.watermark,
    theme,
    // Frame/backdrop scheme only; the website scheme is the recorder's
    // effectiveColorScheme and never leaks from Set Theme.
    colorScheme: theme,
    aspect: config.aspect,
    aspects: [...config.aspects],
    tapeFile: config.file,
    statusBar: config.statusBar ?? true,
    motion: config.motion ?? "smooth",
    compareMode: config.compareMode ?? "split",
    followCursor: config.followCursor ?? false,
    camera: config.camera ?? "zoom",
    ...(config.attribution !== undefined ? { attribution: config.attribution } : {}),
  };
  if (config.font) {
    style.font = isFontFile(config.font)
      ? {
          file: resolveTapeFilePath(config.file, config.font, {
            allowOutsidePaths: options.allowOutsidePaths,
            label: "Set Font file",
            loc: config.fontLoc,
          }),
        }
      : { family: config.font };
    if (config.fontLoc) style.fontLoc = config.fontLoc;
  }
  if (config.backgroundExplicit && config.background) style.background = config.background;
  return style;
}

export function chromeHeight(frame: WindowFrameName): number {
  if (frame === "none") return 0;
  if (frame === "browser") return 58;
  if (frame === "iphone" || frame === "android") return DEVICE_BEZEL.phone;
  if (frame === "tablet") return DEVICE_BEZEL.tablet;
  return 42;
}

/** Bezel thickness (CSS px) around a device screen. */
export const DEVICE_BEZEL = { phone: 12, tablet: 20 } as const;

export interface FrameInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Space the frame takes around the page. Window chrome is top-only;
 * device frames wrap the screen in a bezel on every side.
 */
export function frameInsets(frame: WindowFrameName): FrameInsets {
  if (frame === "iphone" || frame === "android") {
    const bezel = DEVICE_BEZEL.phone;
    return { top: bezel, right: bezel, bottom: bezel, left: bezel };
  }
  if (frame === "tablet") {
    const bezel = DEVICE_BEZEL.tablet;
    return { top: bezel, right: bezel, bottom: bezel, left: bezel };
  }
  return { top: chromeHeight(frame), right: 0, bottom: 0, left: 0 };
}

export function isDeviceFrame(frame: WindowFrameName): boolean {
  return frame === "iphone" || frame === "android" || frame === "tablet";
}

/** Footer safe-area height (CSS px) reserved below the viewport when attribution is on. */
export const ATTRIBUTION_FOOTER_HEIGHT = 56;

export function attributionFooterHeight(style: Pick<CompositeStyle, "attribution">): number {
  return style.attribution ? ATTRIBUTION_FOOTER_HEIGHT : 0;
}

export function outputSize(
  style: Pick<CompositeStyle, "pageWidth" | "pageHeight" | "padding" | "windowFrame"> & {
    scale?: number;
    attribution?: string;
  },
): {
  width: number;
  height: number;
} {
  const scale = style.scale ?? 1;
  const insets = frameInsets(style.windowFrame);
  let width = (style.pageWidth + style.padding * 2 + insets.left + insets.right) * scale;
  let height =
    (style.pageHeight + style.padding * 2 + insets.top + insets.bottom + attributionFooterHeight(style)) * scale;
  if (width % 2 === 1) width += 1;
  if (height % 2 === 1) height += 1;
  return { width, height };
}

export const SOCIAL_SIZE = { width: 720, height: 1280 };

/** Fixed canvas for each Set Aspect / Set Aspects preset. */
export const ASPECT_SIZES: Record<AspectPreset, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "4:3": { width: 1440, height: 1080 },
};

/** Canvas size for a style: the aspect preset, or the native padded size. */
export function canvasSize(
  style: Pick<CompositeStyle, "pageWidth" | "pageHeight" | "padding" | "windowFrame" | "aspect"> & {
    scale?: number;
    attribution?: string;
  },
): { width: number; height: number } {
  if (style.aspect !== "native") return { ...ASPECT_SIZES[style.aspect] };
  return outputSize(style);
}

export const DARK_BACKGROUND = "linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)";
export const LIGHT_BACKGROUND = "linear-gradient(145deg, #f8fafc 0%, #e7eef8 50%, #f3e8ff 100%)";

export function backgroundOf(style: CompositeStyle): string {
  return style.background ?? (style.theme === "light" ? LIGHT_BACKGROUND : DARK_BACKGROUND);
}
