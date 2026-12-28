import type {
  Action,
  AspectName,
  AspectPreset,
  AudioTrack,
  CaptionStyleName,
  CameraPreset,
  CaptureMode,
  CardSpec,
  ColorSchemeName,
  CompareMode,
  DeviceName,
  CursorStyle,
  OutputFormat,
  OutputSpec,
  MotionName,
  QualityName,
  SetStatement,
  Statement,
  TapeConfig,
  TapeDocument,
  ThemeName,
  VariantAxis,
  WebmCodecName,
  WindowFrameName,
} from "./ast.js";
import { DEFAULTS, DEVICE_PRESETS, MAX_ACTION_MS, MAX_TAPE_MS } from "./ast.js";
import { TapeError, TapeValidationError } from "./errors.js";
import { parseBoolean, parseBytes, parseNumber } from "./units.js";

const FORMATS = new Set<OutputFormat>(["mp4", "webm", "gif", "webp", "png", "apng", "srt", "vtt", "html"]);

export const OUTPUT_FORMATS: readonly OutputFormat[] = ["mp4", "webm", "gif", "webp", "png", "apng", "srt", "vtt", "html"];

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
  let quality: QualityName = DEFAULTS.quality;
  let webmCodec: WebmCodecName = DEFAULTS.webmCodec;
  let webpQuality = DEFAULTS.webpQuality;
  let aspect: AspectName = DEFAULTS.aspect;
  let aspects: AspectPreset[] = [];
  let font: string | undefined;
  let fontLoc: { line: number; column: number } | undefined;
  let device: DeviceName | undefined;
  let statusBar = DEFAULTS.statusBar;
  let sound = DEFAULTS.sound;
  let motion: MotionName = DEFAULTS.motion;
  let compareMode: CompareMode = DEFAULTS.compareMode;
  let followCursor = DEFAULTS.followCursor;
  let capture: CaptureMode = DEFAULTS.capture;
  let camera: CameraPreset = DEFAULTS.camera;
  let attribution: string | undefined;
  let titleCard: CardSpec | undefined;
  let outroCard: CardSpec | undefined;
  const audio: AudioTrack[] = [];
  let compare: { file: string; loc: { line: number; column: number } } | undefined;
  // Explicitness, so Set Device only fills in what the tape did not choose.
  let widthExplicit = false;
  let heightExplicit = false;
  let frameExplicit = false;
  let scaleExplicit = false;
  let cursorExplicit = false;
  let paddingExplicit = false;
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
                `unsupported output '${name}'. Use .mp4, .webm, .gif, .webp, .png, .apng, .srt, .vtt, or .html.`,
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
              widthExplicit = true;
            },
            setHeight: (value) => {
              height = value;
              heightExplicit = true;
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
              paddingExplicit = true;
            },
            setWindowFrame: (value) => {
              windowFrame = value;
              frameExplicit = true;
            },
            setCursor: (value) => {
              cursor = value;
              cursorExplicit = true;
            },
            setAutoZoom: (value) => {
              autoZoom = value;
            },
            setZoomScale: (value) => {
              zoomScale = value;
            },
            setScale: (value) => {
              scale = value;
              scaleExplicit = true;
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
            setQuality: (value) => {
              quality = value;
            },
            setWebmCodec: (value) => {
              webmCodec = value;
            },
            setWebpQuality: (value) => {
              webpQuality = value;
            },
            setAspect: (value) => {
              aspect = value;
            },
            setAspects: (value) => {
              aspects = value;
            },
            setFont: (value, loc) => {
              font = value;
              fontLoc = loc;
            },
            setDevice: (value) => {
              device = value;
            },
            setStatusBar: (value) => {
              statusBar = value;
            },
            setSound: (value) => {
              sound = value;
            },
            setMotion: (value) => {
              motion = value;
            },
            setCompareMode: (value) => {
              compareMode = value;
            },
            setFollowCursor: (value) => {
              followCursor = value;
            },
            setCapture: (value) => {
              capture = value;
            },
            setCamera: (value) => {
              camera = value;
            },
            setAttribution: (value) => {
              attribution = value;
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
        case "click": {
          if (statement.waitTimeoutMs !== undefined && (statement.waitTimeoutMs <= 0 || statement.waitTimeoutMs > 120_000)) {
            issue("Click timeout= must be between 1ms and 120s.", statement.loc.line, statement.loc.column);
          }
          if (statement.waitTimeoutMs !== undefined && !statement.waitUrl && !statement.waitTarget) {
            issue("Click timeout= needs wait-url= or wait= to bound.", statement.loc.line, statement.loc.column);
          }
          actions.push({
            kind: "click",
            target: statement.target,
            ...(statement.waitUrl !== undefined ? { waitUrl: statement.waitUrl } : {}),
            ...(statement.waitTarget !== undefined ? { waitTarget: statement.waitTarget } : {}),
            ...(statement.waitTimeoutMs !== undefined ? { waitTimeoutMs: statement.waitTimeoutMs } : {}),
            ...(statement.exact !== undefined ? { exact: statement.exact } : {}),
            ...(statement.nth !== undefined ? { nth: statement.nth } : {}),
            loc: statement.loc,
          });
          break;
        }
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
          actions.push({
            kind: "hover",
            target: statement.target,
            ...(statement.exact !== undefined ? { exact: statement.exact } : {}),
            ...(statement.nth !== undefined ? { nth: statement.nth } : {}),
            loc: statement.loc,
          });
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
            ...(statement.atCue !== undefined ? { atCue: statement.atCue } : {}),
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
        case "upload":
          if (!statement.target.trim()) {
            issue("Upload needs a target selector.", statement.loc.line, statement.loc.column);
          }
          if (statement.files.length === 0) {
            issue("Upload needs at least one file.", statement.loc.line, statement.loc.column);
          }
          actions.push({
            kind: "upload",
            target: statement.target,
            files: [...statement.files],
            loc: statement.loc,
          });
          break;
        case "mock": {
          if (statement.status < 100 || statement.status > 599) {
            issue(
              `Mock status must be between 100 and 599. Got ${statement.status}.`,
              statement.loc.line,
              statement.loc.column,
            );
          }
          const delayMs = statement.delayMs ?? 0;
          if (delayMs < 0 || delayMs > MAX_ACTION_MS) {
            issue("Mock delay must be between 0ms and 30s.", statement.loc.line, statement.loc.column);
          }
          if (statement.body?.kind === "inline") {
            try {
              JSON.parse(statement.body.json);
            } catch {
              issue(
                "Mock inline body must be valid JSON. Quote it and escape inner quotes, or point at a fixture file.",
                statement.loc.line,
                statement.loc.column,
              );
            }
          }
          const action: Action = {
            kind: "mock",
            method: statement.method,
            pattern: statement.pattern,
            status: statement.status,
            delayMs,
            loc: statement.loc,
          };
          if (statement.body) actions.push({ ...action, body: statement.body });
          else actions.push(action);
          break;
        }
        case "mockHar":
          if (!statement.file.trim()) {
            issue("MockHar needs a HAR file path.", statement.loc.line, statement.loc.column);
          }
          actions.push({ kind: "mockHar", file: statement.file, loc: statement.loc });
          break;
        case "titleCard":
        case "outroCard": {
          const label = statement.type === "titleCard" ? "TitleCard" : "OutroCard";
          if (statement.durationMs <= 0 || statement.durationMs > MAX_ACTION_MS) {
            issue(`${label} duration must be between 1ms and 30s.`, statement.loc.line, statement.loc.column);
          }
          const card: CardSpec = { title: statement.title, durationMs: statement.durationMs, loc: statement.loc };
          if (statement.subtitle !== undefined) card.subtitle = statement.subtitle;
          if (statement.type === "titleCard") {
            if (titleCard) issue("TitleCard is declared more than once.", statement.loc.line, statement.loc.column);
            else titleCard = card;
          } else {
            if (outroCard) issue("OutroCard is declared more than once.", statement.loc.line, statement.loc.column);
            else outroCard = card;
          }
          break;
        }
        case "chapter":
          actions.push({ kind: "chapter", name: statement.name, loc: statement.loc });
          break;
        case "cue":
          actions.push({ kind: "cue", name: statement.name, loc: statement.loc });
          break;
        case "audio": {
          if (!statement.file.trim()) issue("Audio needs a file path.", statement.loc.line, statement.loc.column);
          if (statement.volume < 0 || statement.volume > 2) {
            issue("Audio volume must be between 0 and 2.", statement.loc.line, statement.loc.column);
          }
          if (statement.fadeMs < 0 || statement.fadeMs > MAX_ACTION_MS) {
            issue("Audio fade must be between 0ms and 30s.", statement.loc.line, statement.loc.column);
          }
          audio.push({
            file: statement.file,
            volume: statement.volume,
            fadeMs: statement.fadeMs,
            kind: statement.kind,
            ...(statement.atCue !== undefined ? { atCue: statement.atCue } : {}),
            loc: statement.loc,
          });
          break;
        }
        case "compare": {
          if (!statement.file.trim()) issue("Compare needs a before file.", statement.loc.line, statement.loc.column);
          if (compare) issue("Compare is declared more than once.", statement.loc.line, statement.loc.column);
          else compare = { file: statement.file, loc: statement.loc };
          break;
        }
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

  {
    const cueNames = new Map<string, { line: number; column: number }>();
    for (const action of actions) {
      if (action.kind !== "cue" && action.kind !== "chapter") continue;
      if (cueNames.has(action.name)) {
        issue(`cue/chapter name '${action.name}' is declared more than once; Audio at= would be ambiguous.`, action.loc.line, action.loc.column);
      } else cueNames.set(action.name, action.loc);
    }
    for (const track of audio) {
      if (track.atCue !== undefined && !cueNames.has(track.atCue)) {
        issue(`Audio at=${track.atCue} has no matching Cue or Chapter. Add Cue "${track.atCue}" where the track should start.`, track.loc.line, track.loc.column);
      }
    }
    for (const action of actions) {
      if (action.kind === "caption" && action.atCue !== undefined && !cueNames.has(action.atCue)) {
        issue(
          `Caption at=${action.atCue} has no matching Cue or Chapter. Add Cue "${action.atCue}" where the caption should appear.`,
          action.loc.line,
          action.loc.column,
        );
      }
    }
  }

  if (!actions.some((action) => action.kind === "goto")) {
    issue("tape must contain a Goto URL.", 1, 1);
  }

  // Set Device fills in viewport, frame, density, padding, and cursor
  // only where the tape did not choose explicitly (any Set order).
  if (device) {
    const preset = DEVICE_PRESETS[device];
    if (!widthExplicit) width = preset.width;
    if (!heightExplicit) height = preset.height;
    if (!frameExplicit) windowFrame = preset.frame;
    if (!scaleExplicit) scale = preset.scale;
    if (!paddingExplicit) padding = 48;
    if (!cursorExplicit) cursor = "none";
  }

  const estimated =
    estimateDuration(actions) + (titleCard?.durationMs ?? 0) + (outroCard?.durationMs ?? 0);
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
    quality,
    webmCodec,
    webpQuality,
    aspect,
    aspects,
    statusBar,
    sound,
    motion,
    compareMode,
    followCursor,
    capture,
    camera,
    ...(attribution !== undefined ? { attribution } : {}),
    audio,
    outputs,
    actions,
    masks,
    variants,
  };
  if (device) config.device = device;
  if (titleCard) config.titleCard = titleCard;
  if (outroCard) config.outroCard = outroCard;
  if (compare) config.compare = compare;
  if (font !== undefined) {
    config.font = font;
    if (fontLoc) config.fontLoc = fontLoc;
  }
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
    setQuality: (value: QualityName) => void;
    setWebmCodec: (value: WebmCodecName) => void;
    setWebpQuality: (value: number) => void;
    setAspect: (value: AspectName) => void;
    setAspects: (value: AspectPreset[]) => void;
    setFont: (value: string, loc: { line: number; column: number }) => void;
    setDevice: (value: DeviceName) => void;
    setStatusBar: (value: boolean) => void;
    setSound: (value: boolean) => void;
    setMotion: (value: MotionName) => void;
    setCompareMode: (value: CompareMode) => void;
    setFollowCursor: (value: boolean) => void;
    setCapture: (value: CaptureMode) => void;
    setCamera: (value: CameraPreset) => void;
    setAttribution: (value: string | undefined) => void;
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
      if (!frame) bad("WindowFrame must be macos, browser, none, iphone, android, or tablet.");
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
    case "Quality": {
      const quality = value.trim().toLowerCase();
      if (quality !== "draft" && quality !== "standard" && quality !== "high") {
        bad("Quality must be draft, standard, or high.");
      } else sinks.setQuality(quality);
      break;
    }
    case "WebmCodec": {
      const codec = value.trim().toLowerCase();
      if (codec !== "vp9" && codec !== "av1") bad("WebmCodec must be vp9 or av1.");
      else sinks.setWebmCodec(codec);
      break;
    }
    case "WebpQuality": {
      const n = requireInt(value, 0, 100, "WebpQuality", bad);
      if (n !== null) sinks.setWebpQuality(n);
      break;
    }
    case "MaxSize": {
      const bytes = parseBytes(value);
      if (bytes === null || bytes < 50_000 || bytes > 50 * 1024 * 1024) {
        bad("MaxSize must look like 5MB and be between 50KB and 50MB.");
      } else sinks.setMaxGifSize(bytes);
      break;
    }
    case "Aspect": {
      const aspect = parseAspect(value);
      if (!aspect) bad("Aspect must be native, 16:9, 1:1, 9:16, or 4:3.");
      else sinks.setAspect(aspect);
      break;
    }
    case "Aspects": {
      const parts = value
        .split(/[\s,]+/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
      if (parts.length === 0) {
        bad("Aspects needs at least one preset, for example Set Aspects 16:9,1:1,9:16.");
        break;
      }
      const presets: AspectPreset[] = [];
      let valid = true;
      for (const part of parts) {
        const aspect = parseAspect(part);
        if (!aspect || aspect === "native") {
          bad(`Aspects entry '${part}' must be 16:9, 1:1, 9:16, or 4:3 (the primary canvas is Set Aspect).`);
          valid = false;
        } else if (!presets.includes(aspect)) presets.push(aspect);
      }
      if (valid) sinks.setAspects(presets);
      break;
    }
    case "Font": {
      const font = unquote(value.trim());
      if (!font) bad("Font needs a font file path or an installed family name.");
      else sinks.setFont(font, loc);
      break;
    }
    case "Device": {
      const name = value.trim().toLowerCase().replace(/[\s_]+/g, "-");
      if (name === "iphone-15" || name === "pixel-8" || name === "ipad") sinks.setDevice(name);
      else bad("Device must be iphone-15, pixel-8, or ipad.");
      break;
    }
    case "StatusBar": {
      const flag = parseBoolean(value);
      if (flag === null) bad("StatusBar must be true or false.");
      else sinks.setStatusBar(flag);
      break;
    }
    case "Sound": {
      const flag = parseBoolean(value);
      if (flag === null) bad("Sound must be on or off (true or false also work).");
      else sinks.setSound(flag);
      break;
    }
    case "Motion": {
      const name = value.trim().toLowerCase();
      if (name === "smooth" || name === "spring") sinks.setMotion(name);
      else bad("Motion must be smooth or spring.");
      break;
    }
    case "Compare": {
      const name = value.trim().toLowerCase();
      if (name === "split" || name === "slider") sinks.setCompareMode(name);
      else bad("Compare must be split or slider.");
      break;
    }
    case "FollowCursor": {
      const flag = parseBoolean(value);
      if (flag === null) bad("FollowCursor must be true or false.");
      else sinks.setFollowCursor(flag);
      break;
    }
    case "Capture": {
      const mode = value.trim().toLowerCase();
      if (mode === "steps" || mode === "continuous") sinks.setCapture(mode);
      else bad("Capture must be steps or continuous.");
      break;
    }
    case "Camera": {
      const preset = value.trim().toLowerCase();
      if (preset === "fit") sinks.setCamera("fit");
      else if (preset === "zoom" || preset === "auto") sinks.setCamera("zoom");
      else bad("Camera must be fit (fixed viewport, no auto zoom/pan) or zoom (auto-zoom camera).");
      break;
    }
    case "Attribution": {
      const text = unquote(value.trim());
      const lowered = text.toLowerCase();
      if (lowered === "off" || lowered === "false" || lowered === "none" || text === "") {
        sinks.setAttribution(undefined);
      } else if (text.length > 200) {
        bad("Attribution must be at most 200 characters.");
      } else sinks.setAttribution(text);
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

export function normalizeFrame(value: string): WindowFrameName | null {
  const text = value.trim().toLowerCase();
  if (text === "macos" || text === "mac" || text === "osx") return "macos";
  if (text === "browser" || text === "chrome") return "browser";
  if (text === "none" || text === "off") return "none";
  if (text === "iphone" || text === "ios") return "iphone";
  if (text === "android" || text === "pixel") return "android";
  if (text === "tablet" || text === "ipad") return "tablet";
  return null;
}

/** True for the device frames (bezel + rounded screen), not window chrome. */
export function isDeviceFrame(frame: WindowFrameName): boolean {
  return frame === "iphone" || frame === "android" || frame === "tablet";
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
      case "upload":
        total += 600;
        break;
      default:
        break;
    }
  }
  return total;
}

/**
 * The website's prefers-color-scheme. Deliberately decoupled from
 * Set Theme (which styles only the video frame/backdrop): without an
 * explicit Set ColorScheme the browser stays neutral
 * (no-preference), so a dark frame never restyles the page.
 */
export function effectiveColorScheme(config: TapeConfig): ColorSchemeName {
  if (config.colorSchemeExplicit && config.colorScheme) return config.colorScheme;
  return "no-preference";
}

export function parseAspect(raw: string): AspectName | null {
  const text = raw.trim().toLowerCase().replace(/x/g, ":");
  if (text === "native" || text === "16:9" || text === "1:1" || text === "9:16" || text === "4:3") return text;
  return null;
}

function unquote(value: string): string {
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) {
    return value.slice(1, -1).replace(/\\(.)/g, "$1");
  }
  return value;
}

/** True when a Set Font value names a file rather than an installed family. */
export function isFontFile(value: string): boolean {
  return /\.(ttf|otf|woff2?|ttc)$/i.test(value.trim()) || value.includes("/") || value.includes("\\");
}

/** Human label for a tape file reference, for positioned errors. */
export function tapeFileRefLabel(kind: TapeFileRef["kind"]): string {
  switch (kind) {
    case "upload":
      return "Upload file";
    case "mock":
      return "Mock fixture";
    case "mockHar":
      return "MockHar file";
    case "font":
      return "Set Font file";
    case "audio":
      return "Audio file";
    case "compare":
      return "Compare file";
  }
}

export interface TapeFileRef {
  /** Path as written in the tape, relative to the tape file. */
  file: string;
  kind: "upload" | "mock" | "mockHar" | "font" | "audio" | "compare";
  loc: { line: number; column: number };
}

/**
 * Files a tape reads from disk (Upload targets, Mock fixtures, HAR files,
 * a Set Font file). Callers resolve them against the tape's directory and
 * report missing ones at the returned position. Inline Mock JSON and
 * installed font families are not file references.
 */
export function tapeFileRefs(config: TapeConfig): TapeFileRef[] {
  const refs: TapeFileRef[] = [];
  for (const action of config.actions) {
    if (action.kind === "upload") {
      for (const file of action.files) refs.push({ file, kind: "upload", loc: action.loc });
    } else if (action.kind === "mock" && action.body?.kind === "file") {
      refs.push({ file: action.body.file, kind: "mock", loc: action.loc });
    } else if (action.kind === "mockHar") {
      refs.push({ file: action.file, kind: "mockHar", loc: action.loc });
    }
  }
  for (const track of config.audio ?? []) {
    refs.push({ file: track.file, kind: "audio", loc: track.loc });
  }
  if (config.compare) {
    refs.push({ file: config.compare.file, kind: "compare", loc: config.compare.loc });
  }
  if (config.font && isFontFile(config.font)) {
    refs.push({ file: config.font, kind: "font", loc: config.fontLoc ?? { line: 1, column: 1 } });
  }
  return refs;
}
