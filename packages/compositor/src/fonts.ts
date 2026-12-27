import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GlobalFonts } from "@napi-rs/canvas";

/**
 * Caption, chrome, and badge text is drawn with a single canvas font string.
 * A lone family (Inter/DejaVu/Liberation) has no Bengali, Devanagari, Arabic,
 * or CJK glyphs, and the canvas rasterizer does not fall back on its own —
 * those captions came out as tofu boxes. So `ensureFonts` returns a fallback
 * stack: the primary Latin face first, then a bundled Noto Sans Bengali (so
 * Bangla works even on machines and CI runners with no Bengali system font),
 * then the usual per-script system families, then generic sans-serif.
 * Families that are not installed are skipped by the rasterizer.
 */
const SCRIPT_FALLBACKS = [
  "Rolltape Bengali",
  "Noto Sans Bengali",
  "Kohinoor Bangla",
  "Nirmala UI",
  "Noto Sans Devanagari",
  "Noto Sans Arabic",
  "Noto Naskh Arabic",
  "Noto Sans Hebrew",
  "Noto Sans Thai",
  "Noto Sans Lao",
  "Noto Sans Khmer",
  "Noto Sans Myanmar",
  "Noto Sans Ethiopic",
  "Noto Sans Georgian",
  "Noto Sans Armenian",
  "Noto Sans Sinhala",
  "Noto Sans Malayalam",
  "Noto Sans Tamil",
  "Noto Sans Telugu",
  "Noto Sans Kannada",
  "Noto Sans Gujarati",
  "Noto Sans Gurmukhi",
  "Noto Sans Oriya",
  "Noto Sans CJK SC",
  "Noto Sans CJK JP",
  "Noto Sans CJK KR",
  "PingFang SC",
  "Hiragino Sans",
  "Microsoft YaHei",
  "Malgun Gothic",
  "Noto Color Emoji",
  "Apple Color Emoji",
  "Segoe UI Emoji",
  "Noto Sans",
];

const PRIMARY_CANDIDATES = [
  "/usr/share/fonts/truetype/macos/Inter-Regular.ttf",
  "/usr/share/fonts/truetype/macos/Inter-SemiBold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
];

const BUNDLED_BENGALI = ["NotoSansBengali-Regular.ttf", "NotoSansBengali-SemiBold.ttf"];

/** Directories that may hold the bundled fonts, depending on how we run. */
export function bundledFontDirs(moduleDir = path.dirname(fileURLToPath(import.meta.url))): string[] {
  return [
    // packages/compositor/src (tests) and packages/compositor/dist (published)
    path.join(moduleDir, "..", "fonts"),
    // Published CLI: compositor is bundled into dist/, fonts copied beside it
    path.join(moduleDir, "fonts"),
  ];
}

function register(file: string, family: string): boolean {
  if (!existsSync(file)) return false;
  try {
    // registerFromPath returns null for a corrupt or unreadable font file
    // (and a face object on success, including an already-registered face),
    // so the return value decides — existence alone is not enough.
    const registered = GlobalFonts.registerFromPath(file, family) as unknown;
    if (registered === null || registered === false) {
      return GlobalFonts.families.some((entry) => entry.family === family);
    }
    return true;
  } catch {
    // A face that is already registered still leaves the family usable.
    return GlobalFonts.families.some((entry) => entry.family === family);
  }
}

let fontStack: string | null = null;
const customStacks = new Map<string, string>();

export interface CustomFont {
  /** Installed family name, used as-is at the front of the stack. */
  family?: string;
  /** Absolute path to a font file to register and put first. */
  file?: string;
}

/**
 * The caption/chrome font stack. With a Set Font custom font, that family
 * (or registered file) goes first and the script fallbacks stay after it,
 * so a Latin display face never brings back tofu for Bangla captions.
 * Returns null when a font file is missing. A file that exists but cannot
 * be registered (corrupt or unreadable) throws an error naming the path,
 * instead of silently falling back to another face.
 */
export function ensureFonts(): string;
export function ensureFonts(custom: CustomFont): string | null;
export function ensureFonts(custom?: CustomFont): string | null {
  const base = baseFontStack();
  if (!custom?.family && !custom?.file) return base;
  const key = custom.file ?? `family:${custom.family}`;
  const cached = customStacks.get(key);
  if (cached) return cached;
  let family = custom.family;
  if (custom.file) {
    family = `Rolltape Custom ${createHash("sha256").update(custom.file).digest("hex").slice(0, 10)}`;
    if (!register(custom.file, family)) {
      if (existsSync(custom.file)) {
        throw new Error(
          `Set Font file could not be registered: ${custom.file}. The font file may be corrupt or unreadable.`,
        );
      }
      return null;
    }
  }
  const stack = `"${family}", ${base}`;
  customStacks.set(key, stack);
  return stack;
}

function baseFontStack(): string {
  if (fontStack) return fontStack;

  let primary = false;
  for (const file of PRIMARY_CANDIDATES) {
    if (register(file, "Rolltape Sans")) primary = true;
  }

  for (const dir of bundledFontDirs()) {
    let bundled = false;
    for (const name of BUNDLED_BENGALI) {
      if (register(path.join(dir, name), "Rolltape Bengali")) bundled = true;
    }
    if (bundled) break;
  }

  const families = [...(primary ? ["Rolltape Sans"] : []), ...SCRIPT_FALLBACKS];
  fontStack = [...families.map((family) => `"${family}"`), "sans-serif"].join(", ");
  return fontStack;
}
