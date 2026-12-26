import type {
  Action,
  CaptionStyleName,
  ColorSchemeName,
  CursorStyle,
  OutputFormat,
  OutputSpec,
  SetStatement,
  Statement,
  TapeConfig,
  TapeDocument,
  ThemeName,
  VariantAxis,
  WindowFrameName,
} from "./ast.js";
import { DEFAULTS, MAX_ACTION_MS, MAX_TAPE_MS } from "./ast.js";
import { TapeError, TapeValidationError } from "./errors.js";
import { parseBoolean, parseBytes, parseNumber } from "./units.js";

const FORMATS = new Set<OutputFormat>(["mp4", "webm", "gif", "webp", "png"]);

const NAMED_COLORS = new Set([
  "black",
  "white",
  "transparent",
  "red",
  "blue",
  "green",
  "gray",
  "grey",
  "orange",
  "purple",
  "pink",
  "teal",
  "navy",
  "silver",
  "maroon",
  "olive",
  "lime",
  "aqua",
  "fuchsia",
  "yellow",
  "cyan",
  "magenta",
]);

export function validateTape(doc: TapeDocument): TapeConfig {
  const issues: TapeError[] = [];
  const file = doc.file;
  const source = doc.source;

  let width = DEFAULTS.width;
  let height = DEFAULTS.height;
  let fps = DEFAULTS.fps;
  let theme: ThemeName = DEFAULTS.theme;
  let background: string | undefined;
  let backgroundExplicit = false;
  let padding = DEFAULTS.padding;
  let windowFrame: WindowFrameName = DEFAULTS.windowFrame;
  let cursor: CursorStyle = DEFAULTS.cursor;
  let autoZoom = DEFAULTS.autoZoom;
  let zoomScale = DEFAULTS.zoomScale;
  let scale = DEFAULTS.scale;
  let locale = DEFAULTS.locale;
  let colorScheme: ColorSchemeName | undefined;
  let colorSchemeExplicit = false;
  let maxGifSize = DEFAULTS.maxGifSize;
  let captionStyle: CaptionStyleName = DEFAULTS.captionStyle;
  let social = DEFAULTS.social;
  let watermark = DEFAULTS.watermark;
  const outputs: OutputSpec[] = [];
  const actions: Action[] = [];
  const masks: string[] = [];
  const variants: VariantAxis[] = [];
  const seenVariant = new Set<string>();
  let sawOutput = false;

  const issue = (message: string, line: number, column: number) => {
    issues.push(new TapeError(message, { file, line, column, source }));
  };

  for (const statement of doc.statements) {
    try {
      switch (statement.type) {
        case "output": {
          sawOutput = true;
          for (const name of statement.files) {
            const format = formatFromFile(name);
            if (!format) {
              issue(
                `unsupported output '${name}'. Use .mp4, .webm, .gif, .webp, or .png.`,
                statement.loc.line,
                statement.loc.column,
              );
              continue;
            }
            outputs.push({ file: name, format });
          }
          break;
        }
        case "set":
          applySet(statement, {
            issue,
            setWidth: (value) => {
              width = value;
            },
            setHeight: (value) => {
              height = value;
            },
            setFps: (value) => {
              fps = value;
            },
            setTheme: (value) => {
              theme = value;
            },
            setBackground: (value) => {
              background = value;
              backgroundExplicit = true;
            },
            setPadding: (value) => {
              padding = value;
            },
            setWindowFrame: (value) => {
              windowFrame = value;
            },
            setCursor: (value) => {
              cursor = value;
            },
            setAutoZoom: (value) => {
              autoZoom = value;
            },
            setZoomScale: (value) => {
              zoomScale = value;
            },
            setScale: (value) => {
              scale = value;
            },
            setLocale: (value) => {
              locale = value;
            },
            setColorScheme: (value) => {
              colorScheme = value;
              colorSchemeExplicit = true;
            },
            setMaxGifSize: (value) => {
              maxGifSize = value;
            },
            setCaptionStyle: (value) => {
              captionStyle = value;
            },
            setSocial: (value) => {
              social = value;
            },
            setWatermark: (value) => {
              watermark = value;
            },
          });
          break;
        case "goto": {
          if (!isUrl(statement.url)) {
            issue(`Goto URL must be http, https, or file. Got '${statement.url}'.`, statement.loc.line, statement.loc.column);
          }
          actions.push({ kind: "goto", url: statement.url, loc: statement.loc });
          break;
        }
        case "click":
          actions.push({ kind: "click", target: statement.target, loc: statement.loc });
          break;
        case "type": {
          const delayMs = statement.delayMs ?? DEFAULTS.typeDelayMs;
          if (delayMs < 0 || delayMs > 2000) {
            issue("Type delay must be between 0ms and 2000ms.", statement.loc.line, statement.loc.column);
          }
          const action: Action = { kind: "type", text: statement.text, delayMs, loc: statement.loc };
          if (statement.target) actions.push({ ...action, target: statement.target });
          else actions.push(action);
          break;
        }
        case "key":
          actions.push({ kind: "key", key: normalizeKey(statement.key), loc: statement.loc });
          break;
        case "hover":
          actions.push({ kind: "hover", target: statement.target, loc: statement.loc });
          break;
        case "scroll": {
          if (statement.amount === 0 || Math.abs(statement.amount) > 20000) {
            issue("Scroll distance must be between 1 and 20000 pixels.", statement.loc.line, statement.loc.column);
          }
          const action: Action = {
            kind: "scroll",
            direction: statement.direction,
            amount: statement.amount,
            loc: statement.loc,
          };
          if (statement.target) actions.push({ ...action, target: statement.target });
          else actions.push(action);
          break;
        }
        case "wait": {
          const timeoutMs = statement.timeoutMs ?? 15_000;
          if (timeoutMs < 0 || timeoutMs > 120_000) {
            issue("Wait timeout must be between 0 and 120s.", statement.loc.line, statement.loc.column);
          }
          if (!statement.target && !statement.text && statement.timeoutMs === undefined) {
            issue("Wait needs a target or a duration.", statement.loc.line, statement.loc.column);
          }
          const action: Action = { kind: "wait", timeoutMs, loc: statement.loc };
          if (statement.target) actions.push({ ...action, target: statement.target });
          else if (statement.text) actions.push({ ...action, text: statement.text });
          else actions.push(action);
          break;
        }
        case "sleep":
          if (statement.ms > MAX_ACTION_MS) {
            issue(`Sleep cannot exceed ${MAX_ACTION_MS / 1000}s.`, statement.loc.line, statement.loc.column);
          }
          actions.push({ kind: "sleep", ms: statement.ms, loc: statement.loc });
          break;
        case "zoom":
          if (statement.scale < 1 || statement.scale > 4) {
            issue("Zoom scale must be between 1 and 4.", statement.loc.line, statement.loc.column);
          }
          if (statement.durationMs <= 0 || statement.durationMs > MAX_ACTION_MS) {
            issue("Zoom duration must be between 1ms and 30s.", statement.loc.line, statement.loc.column);
          }
          actions.push({
            kind: "zoom",
            target: statement.target,
            scale: statement.scale,
            durationMs: statement.durationMs,
            loc: statement.loc,
          });
          break;
        case "highlight":
          if (statement.durationMs <= 0 || statement.durationMs > MAX_ACTION_MS) {
            issue("Highlight duration must be between 1ms and 30s.", statement.loc.line, statement.loc.column);
          }
          actions.push({
            kind: "highlight",
            target: statement.target,
            durationMs: statement.durationMs,
            loc: statement.loc,
          });
          break;
        case "drag":
          if (statement.durationMs < 100 || statement.durationMs > MAX_ACTION_MS) {
            issue("Drag duration must be between 100ms and 30s.", statement.loc.line, statement.loc.column);
          }
          actions.push({
            kind: "drag",
            from: statement.from,
            to: statement.to,
            durationMs: statement.durationMs,
            loc: statement.loc,
          });
          break;
        case "caption":
          if (statement.durationMs <= 0 || statement.durationMs > MAX_ACTION_MS) {
            issue("Caption duration must be between 1ms and 30s.", statement.loc.line, statement.loc.column);
          }
          actions.push({
            kind: "caption",
            text: statement.text,
            durationMs: statement.durationMs,
            loc: statement.loc,
          });
          break;
        case "mask":
          if (!statement.selector.trim()) {
            issue("Mask needs a CSS selector.", statement.loc.line, statement.loc.column);
          }
          masks.push(statement.selector);
          break;
        case "screenshot":
          actions.push(
            statement.path
              ? { kind: "screenshot", path: statement.path, loc: statement.loc }
              : { kind: "screenshot", loc: statement.loc },
          );
          break;
        case "variant":
          for (const dimension of statement.dimensions) {
            const name = dimension.name.toLowerCase();
            if (seenVariant.has(name)) {
              issue(`variant '${dimension.name}' is declared more than once.`, statement.loc.line, statement.loc.column);
            }
            seenVariant.add(name);
            if (name === "theme") {
              for (const value of dimension.values) {
                if (value !== "light" && value !== "dark") {
                  issue(`theme variant '${value}' must be light or dark.`, statement.loc.line, statement.loc.column);
                }
              }
            }
            if (name === "locale") {
              for (const value of dimension.values) {
                if (!isLocale(value)) {
                  issue(`locale variant '${value}' is not a BCP 47 language tag.`, statement.loc.line, statement.loc.column);
                }
              }
            }
            variants.push({ name: dimension.name, values: dimension.values, loc: statement.loc });
          }
          break;
        default:
          break;
      }
    } catch (error) {
      if (error instanceof TapeError) issues.push(error);
      else throw error;
    }
  }

  if (!actions.some((action) => action.kind === "goto")) {
    issue("tape must contain a Goto URL.", 1, 1);
  }

  const estimated = estimateDuration(actions);
  if (estimated > MAX_TAPE_MS) {
    issue(`tape is about ${Math.round(estimated / 1000)}s, which is over the ${MAX_TAPE_MS / 1000}s limit.`, 1, 1);
  }

  if (!sawOutput) {
    outputs.push({ file: "rolltape.gif", format: "gif" }, { file: "rolltape.png", format: "png" });
  }

  if (issues.length > 0) throw new TapeValidationError(issues);

  const config: TapeConfig = {
    file,
    width,
    height,
    fps,
    theme,
    backgroundExplicit,
    padding,
    windowFrame,
    cursor,
    autoZoom,
    zoomScale,
    scale,
    locale,
    colorSchemeExplicit,
    maxGifSize,
    captionStyle,
    social,
    watermark,
    outputs,
    actions,
    masks,
    variants,
  };
  if (background !== undefined) config.background = background;
  if (colorScheme !== undefined) config.colorScheme = colorScheme;
  return config;
}

function applySet(
  statement: SetStatement,
  sinks: {
    issue: (message: string, line: number, column: number) => void;
    setWidth: (value: number) => void;
    setHeight: (value: number) => void;
    setFps: (value: number) => void;
    setTheme: (value: ThemeName) => void;
    setBackground: (value: string) => void;
    setPadding: (value: number) => void;
    setWindowFrame: (value: WindowFrameName) => void;
    setCursor: (value: CursorStyle) => void;
    setAutoZoom: (value: boolean) => void;
    setZoomScale: (value: number) => void;
    setScale: (value: number) => void;
    setLocale: (value: string) => void;
    setColorScheme: (value: ColorSchemeName) => void;
    setMaxGifSize: (value: number) => void;
    setCaptionStyle: (value: CaptionStyleName) => void;
    setSocial: (value: boolean) => void;
    setWatermark: (value: boolean) => void;
  },
): void {
  const { key, value, loc } = statement;
  const bad = (message: string) => sinks.issue(message, loc.line, loc.column);

  switch (key) {
    case "Width": {
      const n = requireInt(value, 200, 3840, "Width", bad);
      if (n !== null) sinks.setWidth(n);
      break;
    }
    case "Height": {
      const n = requireInt(value, 200, 2160, "Height", bad);
      if (n !== null) sinks.setHeight(n);
      break;
    }
    case "Viewport": {
      const match = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(value.trim());
      if (!match) {
        bad("Viewport must look like 1280x800.");
        break;
      }
      const w = requireInt(match[1]!, 200, 3840, "Width", bad);
      const h = requireInt(match[2]!, 200, 2160, "Height", bad);
      if (w !== null) sinks.setWidth(w);
      if (h !== null) sinks.setHeight(h);
      break;
    }
    case "Fps": {
      const n = requireInt(value, 1, 60, "Fps", bad);
      if (n !== null) sinks.setFps(n);
      break;
    }
    case "Theme": {
      const theme = value.trim().toLowerCase();
      if (theme !== "light" && theme !== "dark" && theme !== "both") {
        bad("Theme must be light, dark, or both.");
      } else sinks.setTheme(theme);
      break;
    }
    case "Background":
      if (!isBackground(value)) bad(`Background '${value}' is not a color or linear-gradient().`);
      else sinks.setBackground(value.trim());
      break;
    case "Padding": {
      const n = requireInt(value, 0, 400, "Padding", bad);
      if (n !== null) sinks.setPadding(n);
      break;
    }
    case "WindowFrame": {
      const frame = normalizeFrame(value);
      if (!frame) bad("WindowFrame must be macos, browser, or none.");
      else sinks.setWindowFrame(frame);
      break;
    }
    case "Cursor": {
      const cursor = value.trim().toLowerCase();
      if (cursor === "smooth") sinks.setCursor("smooth");
      else if (cursor === "none" || cursor === "off" || cursor === "hidden") sinks.setCursor("none");
      else bad("Cursor must be smooth or none.");
      break;
    }
    case "AutoZoom": {
      const flag = parseBoolean(value);
      if (flag === null) bad("AutoZoom must be true or false.");
      else sinks.setAutoZoom(flag);
      break;
    }
    case "ZoomScale": {
      const n = parseNumber(value);
      if (n === null || n < 1 || n > 4) bad("ZoomScale must be a number between 1 and 4.");
      else sinks.setZoomScale(n);
      break;
    }
    case "Scale": {
      const n = parseNumber(value);
      if (n === null || !Number.isInteger(n) || n < 1 || n > 3) {
        bad("Scale must be 1, 2, or 3 (capture density; 2 is retina).");
      } else sinks.setScale(n);
      break;
    }
    case "Locale":
      if (!isLocale(value.trim())) bad(`Locale '${value}' is not a BCP 47 language tag.`);
      else sinks.setLocale(value.trim());
      break;
    case "ColorScheme": {
      const scheme = value.trim().toLowerCase();
      if (scheme !== "light" && scheme !== "dark" && scheme !== "no-preference") {
        bad("ColorScheme must be light, dark, or no-preference.");
      } else sinks.setColorScheme(scheme);
      break;
    }
    case "MaxGifSize": {
      const bytes = parseBytes(value);
      if (bytes === null || bytes < 50_000 || bytes > 50 * 1024 * 1024) {
        bad("MaxGifSize must look like 5MB and be between 50KB and 50MB.");
      } else sinks.setMaxGifSize(bytes);
      break;
    }
    case "CaptionStyle": {
      const style = value.trim().toLowerCase().replace(/[_\s]+/g, "-");
      if (style === "lower-third" || style === "lowerthird") sinks.setCaptionStyle("lower-third");
      else if (style === "subtitle") sinks.setCaptionStyle("subtitle");
      else if (style === "minimal") sinks.setCaptionStyle("minimal");
      else bad("CaptionStyle must be lower-third, subtitle, or minimal.");
      break;
    }
    case "Social": {
      const flag = parseBoolean(value);
      if (flag === null) bad("Social must be true or false.");
      else sinks.setSocial(flag);
      break;
    }
    case "Watermark": {
      const flag = parseBoolean(value);
      if (flag === null) bad("Watermark must be true or false.");
      else sinks.setWatermark(flag);
      break;
    }
    default:
      bad(`unknown setting '${key}'.`);
  }
}

function requireInt(
  raw: string,
  min: number,
  max: number,
  label: string,
  bad: (message: string) => void,
): number | null {
  const n = parseNumber(raw);
  if (n === null || !Number.isInteger(n) || n < min || n > max) {
    bad(`${label} must be an integer between ${min} and ${max}.`);
    return null;
  }
  return n;
}

export function formatFromFile(file: string): OutputFormat | null {
  const match = /\.([a-z0-9]+)$/i.exec(file);
  if (!match) return null;
  const ext = match[1]!.toLowerCase();
  if (FORMATS.has(ext as OutputFormat)) return ext as OutputFormat;
  return null;
}

export function isUrl(value: string): boolean {
  return /^(https?:|file:)/i.test(value.trim());
}

export function isLocale(value: string): boolean {
  return /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(value);
}

export function isBackground(value: string): boolean {
  const text = value.trim();
  if (!text || /[;{}]|url\s*\(/i.test(text)) return false;
  if (/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(text)) return true;
  if (/^(rgb|rgba|hsl|hsla)\(\s*[\d.%\s,/+-]+\)$/i.test(text)) return true;
  if (NAMED_COLORS.has(text.toLowerCase())) return true;
  if (/^linear-gradient\(\s*.+\)$/i.test(text)) return true;
  return false;
}

function normalizeFrame(value: string): WindowFrameName | null {
  const text = value.trim().toLowerCase();
  if (text === "macos" || text === "mac" || text === "osx") return "macos";
  if (text === "browser" || text === "chrome") return "browser";
  if (text === "none" || text === "off") return "none";
  return null;
}

export function normalizeKey(raw: string): string {
  return raw
    .split("+")
    .map((part) => {
      const token = part.trim();
      const lower = token.toLowerCase();
      if (lower === "cmd" || lower === "command" || lower === "meta" || lower === "super") return "Meta";
      if (lower === "ctrl" || lower === "control") return "Control";
      if (lower === "alt" || lower === "option" || lower === "opt") return "Alt";
      if (lower === "shift") return "Shift";
      if (lower === "enter" || lower === "return") return "Enter";
      if (lower === "esc" || lower === "escape") return "Escape";
      if (lower === "space" || lower === "spacebar") return "Space";
      if (lower === "tab") return "Tab";
      if (lower === "backspace") return "Backspace";
      if (lower === "up" || lower === "arrowup") return "ArrowUp";
      if (lower === "down" || lower === "arrowdown") return "ArrowDown";
      if (lower === "left" || lower === "arrowleft") return "ArrowLeft";
      if (lower === "right" || lower === "arrowright") return "ArrowRight";
      if (token.length === 1) return token.toUpperCase();
      return token;
    })
    .join("+");
}

export function estimateDuration(actions: Action[]): number {
  let total = 0;
  for (const action of actions) {
    switch (action.kind) {
      case "goto":
        total += 900;
        break;
      case "click":
        total += 900;
        break;
      case "type":
        total += action.text.length * action.delayMs + (action.target ? 700 : 80);
        break;
      case "key":
        total += 250;
        break;
      case "hover":
        total += 700;
        break;
      case "scroll":
        total += 500;
        break;
      case "wait":
        total += 200;
        break;
      case "sleep":
        total += action.ms;
        break;
      case "zoom":
        total += action.durationMs;
        break;
      case "caption":
        total += action.durationMs;
        break;
      case "highlight":
        total += action.durationMs + 400;
        break;
      case "drag":
        total += action.durationMs + 700;
        break;
      case "screenshot":
        total += 40;
        break;
      default:
        break;
    }
  }
  return total;
}

export function effectiveColorScheme(config: TapeConfig): ColorSchemeName {
  if (config.colorSchemeExplicit && config.colorScheme) return config.colorScheme;
  if (config.theme === "light" || config.theme === "dark") return config.theme;
  return "dark";
}
