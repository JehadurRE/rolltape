export {
  COMMANDS,
  DEFAULTS,
  MAX_ACTION_MS,
  MAX_TAPE_MS,
  SET_KEYS,
} from "./ast.js";
export type {
  Action,
  BBox,
  CaptionMark,
  CaptionStyleName,
  ClickMark,
  ColorSchemeName,
  CursorStyle,
  DragMark,
  DragStatement,
  FrameRef,
  HighlightMark,
  HighlightStatement,
  KeyMark,
  OutputFormat,
  OutputSpec,
  PointerKeyframe,
  RecordingTimeline,
  ResolvedTape,
  ScrollDirection,
  SetKey,
  Statement,
  TapeConfig,
  TapeDocument,
  ThemeName,
  VariantAxis,
  WindowFrameName,
  ZoomMark,
} from "./ast.js";
export { TapeError, TapeValidationError, formatTapeError, formatTapeIssues, suggest } from "./errors.js";
export { isBlankOrComment, lex, stripComment } from "./lexer.js";
export type { Token } from "./lexer.js";
export { parseTape } from "./parser.js";
export { printStatement, printTape } from "./print.js";
export { parseTarget, quoteTape } from "./selector.js";
export type { Target } from "./selector.js";
export { formatBytes, formatDuration, parseBoolean, parseBytes, parseDuration, parseNumber } from "./units.js";
export {
  effectiveColorScheme,
  estimateDuration,
  formatFromFile,
  isBackground,
  isLocale,
  isUrl,
  normalizeKey,
  validateTape,
} from "./validator.js";
export {
  expandVariants,
  filterVariants,
  insertSuffix,
  overrideFormats,
  relocateOutputs,
  suffixOutputs,
} from "./variants.js";
