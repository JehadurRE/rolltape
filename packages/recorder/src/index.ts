export { launchBrowser, playwrightLocale } from "./browser.js";
export {
  CACHE_VERSION,
  captureFingerprint,
  readCapture,
  recordingCacheKey,
  resolveTapePath,
  stableStringify,
  writeCapture,
} from "./cache.js";
export type { CaptureManifest } from "./cache.js";
export { eventsToTape, recordToTape } from "./codegen.js";
export type { RecordedDomEvent } from "./codegen.js";
export { SENSITIVE_RULES, applyMasks, containsSensitive, findSensitiveMatches } from "./mask.js";
export type { SensitiveMatch } from "./mask.js";
export { assertTapeFiles, awaitClickDestination, deviceContextOptions, isNavigationError, recordTape, toFrameBox, visibleIndices, withNavigationRetry } from "./record.js";
export type { RecordResult } from "./record.js";
export { withDevServer, waitForHttp } from "./serve.js";
export { MissingBoxError, expectedStateCount, simulateTimeline } from "./simulate.js";
export type { ContinuousCapture } from "./simulate.js";
export { TIMING, moveDuration } from "./timing.js";
