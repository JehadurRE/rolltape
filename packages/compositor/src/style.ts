import type { CaptionStyleName, ColorSchemeName, CursorStyle, TapeConfig, WindowFrameName } from "@rolltape/core";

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
}

export function styleFromConfig(config: TapeConfig): CompositeStyle {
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
    colorScheme: config.colorScheme ?? theme,
  };
  if (config.backgroundExplicit && config.background) style.background = config.background;
  return style;
}

export function chromeHeight(frame: WindowFrameName): number {
  if (frame === "none") return 0;
  if (frame === "browser") return 58;
  return 42;
}

export function outputSize(
  style: Pick<CompositeStyle, "pageWidth" | "pageHeight" | "padding" | "windowFrame"> & { scale?: number },
): {
  width: number;
  height: number;
} {
  const scale = style.scale ?? 1;
  let width = (style.pageWidth + style.padding * 2) * scale;
  let height = (style.pageHeight + style.padding * 2 + chromeHeight(style.windowFrame)) * scale;
  if (width % 2 === 1) width += 1;
  if (height % 2 === 1) height += 1;
  return { width, height };
}

export const SOCIAL_SIZE = { width: 720, height: 1280 };

export const DARK_BACKGROUND = "linear-gradient(145deg, #070b16 0%, #16132b 46%, #2a1030 100%)";
export const LIGHT_BACKGROUND = "linear-gradient(145deg, #f8fafc 0%, #e7eef8 50%, #f3e8ff 100%)";

export function backgroundOf(style: CompositeStyle): string {
  return style.background ?? (style.theme === "light" ? LIGHT_BACKGROUND : DARK_BACKGROUND);
}
