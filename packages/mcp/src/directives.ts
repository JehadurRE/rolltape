import { COMMANDS, DEFAULTS, SET_KEYS } from "@rolltape/core";

export interface CommandDoc {
  name: (typeof COMMANDS)[number];
  syntax: string;
  summary: string;
  example: string;
}

export interface SettingDoc {
  key: (typeof SET_KEYS)[number];
  values: string;
  default: string;
  summary: string;
  example: string;
}

export interface DirectiveCatalog {
  caseSensitive: true;
  commands: CommandDoc[];
  settings: SettingDoc[];
  notes: string[];
  example: string;
}

const COMMAND_DOCS = {
  Output: {
    syntax: "Output <file> [file...]",
    summary: "Files to write. Extensions choose the format: .gif .mp4 .webm .webp .png .apng, .srt/.vtt caption sidecars, and .html for a self-contained interactive embed player.",
    example: "Output demo.gif demo.mp4 demo.png",
  },
  Set: {
    syntax: "Set <Key> <value>",
    summary: "Set one option. Keys are PascalCase, for example Set Theme dark.",
    example: "Set Theme dark",
  },
  Goto: {
    syntax: "Goto <url>",
    summary: "Open an http(s) or file URL. A tape needs one Goto.",
    example: "Goto http://localhost:3000",
  },
  Click: {
    syntax: 'Click <target> [exact=true] [nth=<n>|last] [wait-url=<pattern>] [wait=<selector>] [timeout=<duration>]',
    summary:
      'Click visible text, a CSS selector, role=button[name="Save"] (add exact inside the brackets or exact=true for an exact accessible name), or testid=submit. nth= picks the 0-based occurrence among visible matches; without it, multiple visible matches are an ambiguity error with the match count. wait-url=/wait= await a destination URL pattern (glob, /regex/, or substring) and/or a ready selector before the next snapshot.',
    example: 'Click "Submit" wait-url="**/done" wait="#result"',
  },
  Type: {
    syntax: 'Type [target] <text> [delay]',
    summary: "Type into the focused element, or into a target. Delay defaults to 30ms.",
    example: 'Type "#email" "ada@example.com" 40ms',
  },
  Key: {
    syntax: "Key <key>",
    summary: "Press a key or chord. Cmd and Meta become Meta. Example: Key Enter, Key Control+K.",
    example: "Key Enter",
  },
  Press: {
    syntax: "Press <key>",
    summary: "Alias of Key.",
    example: "Press Control+K",
  },
  Hover: {
    syntax: "Hover <target> [exact=true] [nth=<n>|last]",
    summary: "Move the pointer over a target. exact=/nth= disambiguate repeated controls, as with Click.",
    example: 'Hover "Save" nth=1',
  },
  Scroll: {
    syntax: "Scroll [target] <up|down|left|right> <pixels>",
    summary: "Scroll the page or a target by a pixel distance.",
    example: "Scroll down 600",
  },
  Wait: {
    syntax: 'Wait <target>|text="..."|<duration>',
    summary: 'Wait until text or a selector is visible, or wait a duration such as Wait 1s.',
    example: 'Wait "Dashboard"',
  },
  Sleep: {
    syntax: "Sleep <duration>",
    summary: "Hold the last frame. Durations look like 500ms or 1.5s.",
    example: "Sleep 1.5s",
  },
  Zoom: {
    syntax: "Zoom <target> <scale> [duration]",
    summary: "Move the camera onto a target. Scale is between 1 and 4.",
    example: 'Zoom "#chart" 1.6 1.2s',
  },
  Highlight: {
    syntax: "Highlight <target> [duration]",
    summary: "Spotlight a target: dim the page, glow an outline around it. Default duration is 1.6s.",
    example: 'Highlight "#chart" 1.6s',
  },
  Drag: {
    syntax: "Drag <from> <to> [duration]",
    summary: "Press on one target, drag to another, release. Default duration is 900ms. Both targets should share a viewport.",
    example: 'Drag "#card" "#done" 900ms',
  },
  Caption: {
    syntax: 'Caption <text> [duration] [at=<cue>|@<cue>]',
    summary:
      "Draw a lower-third caption. Default duration is 2s. at=<cue> (or @<cue>) places the caption at a named Cue/Chapter timestamp as an overlay, matching Audio at=, instead of advancing the sequential clock.",
    example: 'Caption "Result ready" at=ready',
  },
  Mask: {
    syntax: "Mask <selector>",
    summary: "Redact a CSS selector. Emails, passwords, and common API-key shapes are masked automatically.",
    example: 'Mask "[data-private]"',
  },
  Screenshot: {
    syntax: "Screenshot [file]",
    summary: "Write a PNG of the current composited frame.",
    example: "Screenshot shot.png",
  },
  Upload: {
    syntax: "Upload <target> <file> [file...]",
    summary: "Set files on an <input type=file>, hidden inputs included. Paths are relative to the tape file and must exist.",
    example: 'Upload "#file-input" demo/sample.docx',
  },
  Mock: {
    syntax: 'Mock <METHOD|*> <urlPattern> <status> [json|fixture] [delay=<duration>]',
    summary: "Stub a network route deterministically. Body is inline JSON or a fixture file relative to the tape. Declared before Goto, it is installed before navigation. Fixtures must not contain real tokens.",
    example: 'Mock POST "**/api/convert/**" 200 fixtures/convert.json',
  },
  MockHar: {
    syntax: "MockHar <file.har>",
    summary: "Replay recorded responses from a HAR file relative to the tape. Unmatched requests fall through to the network.",
    example: "MockHar fixtures/session.har",
  },
  TitleCard: {
    syntax: 'TitleCard "<title>" ["<subtitle>"] [duration]',
    summary: "Prepend a title card (backdrop + title/subtitle) on the virtual clock. Default duration is 2s. Bangla titles use the bundled font fallback.",
    example: 'TitleCard "Launch day" "What is new" 2s',
  },
  OutroCard: {
    syntax: 'OutroCard "<title>" ["<subtitle>"] [duration]',
    summary: "Append an outro card after the recording. Default duration is 2s.",
    example: 'OutroCard "Try it today" "example.com" 2s',
  },
  Chapter: {
    syntax: 'Chapter "<name>"',
    summary: "Mark a chapter at this point. Emitted as MP4 chapter metadata and VTT chapter cues; times include any title card.",
    example: 'Chapter "Checkout"',
  },
  Cue: {
    syntax: 'Cue "<name>"',
    summary:
      "Mark a named narration cue at this point. Exported with Chapter/action and pointer-down/selector-ready/navigation-ready event times via --cues <file>; Audio at=<name> starts a track here and Caption at=<name> places a caption here.",
    example: 'Cue "ready"',
  },
  Audio: {
    syntax: "Audio <file> [volume=0.3] [fade=1s] [kind=music|voice] [at=<cue>]",
    summary: "Mix background music or a voiceover into MP4 (AAC) and WebM (Opus); GIF/WebP/APNG ignore audio. at=<cue> (or @<cue>) starts the track at a named Cue/Chapter for narration alignment. Music ducks under voice with sidechaincompress, loudnorm targets -16 LUFS. Path is relative to the tape and confined to its directory.",
    example: "Audio narration.mp3 kind=voice at=ready",
  },
  Compare: {
    syntax: "Compare <before.png|before.tape>",
    summary: "Before/after: the before image (or a tape recorded for its last frame) beside the recording. Layout is Set Compare split|slider. Path is confined to the tape directory.",
    example: "Compare before.png",
  },
  Variant: {
    syntax: "Variant <name=a,b> [name=a,b...]",
    summary: "Render every combination. theme accepts light and dark. locale is a BCP 47 tag. Each Goto receives rt.<name> query parameters.",
    example: "Variant theme=light,dark locale=en,bn",
  },
} satisfies Record<(typeof COMMANDS)[number], Omit<CommandDoc, "name">>;

const SETTING_DOCS = {
  Width: {
    values: "200–3840",
    default: String(DEFAULTS.width),
    summary: "Viewport width in pixels.",
    example: "Set Width 1280",
  },
  Height: {
    values: "200–2160",
    default: String(DEFAULTS.height),
    summary: "Viewport height in pixels.",
    example: "Set Height 800",
  },
  Viewport: {
    values: "<width>x<height>",
    default: `${DEFAULTS.width}x${DEFAULTS.height}`,
    summary: "Set width and height together.",
    example: "Set Viewport 1280x800",
  },
  Fps: {
    values: "1–60",
    default: String(DEFAULTS.fps),
    summary: "Frames per second of the composited output, up to 60. GIF output stays capped at 15 fps.",
    example: "Set Fps 12",
  },
  Theme: {
    values: "light | dark | both",
    default: DEFAULTS.theme,
    summary: "Video frame/backdrop theme only; it never sets the website prefers-color-scheme. both renders light and dark frames.",
    example: "Set Theme dark",
  },
  Background: {
    values: "color or linear-gradient()",
    default: "from the theme",
    summary: "Padding color behind the window.",
    example: "Set Background #111827",
  },
  Padding: {
    values: "0–400",
    default: String(DEFAULTS.padding),
    summary: "Pixels of background around the window.",
    example: "Set Padding 72",
  },
  WindowFrame: {
    values: "macos | browser | none | iphone | android | tablet",
    default: DEFAULTS.windowFrame,
    summary: "Chrome drawn around the page. iphone/android/tablet draw a device bezel, rounded screen, and notch/camera hole.",
    example: "Set WindowFrame iphone",
  },
  Device: {
    values: "iphone-15 | pixel-8 | ipad",
    default: "none",
    summary: "Device preset: viewport (393x852, 412x915, 810x1080), matching frame, and Playwright mobile user agent/touch. Explicit Width/Height/Scale/WindowFrame/Cursor/Padding win.",
    example: "Set Device iphone-15",
  },
  StatusBar: {
    values: "true | false",
    default: "true",
    summary: "Time/signal/battery status bar inside device frames.",
    example: "Set StatusBar true",
  },
  Sound: {
    values: "on | off",
    default: "off",
    summary: "Mix subtle bundled click/keystroke SFX at click and typed-character timestamps (MP4/WebM only).",
    example: "Set Sound on",
  },
  Motion: {
    values: "smooth | spring",
    default: "smooth",
    summary: "Camera motion. smooth is the current easing; spring is a critically damped spring with no overshoot.",
    example: "Set Motion spring",
  },
  Compare: {
    values: "split | slider",
    default: "split",
    summary: "Compare layout: fixed side-by-side split, or an animated divider sweeping the frame.",
    example: "Set Compare slider",
  },
  FollowCursor: {
    values: "true | false",
    default: "false",
    summary: "While zoomed, keep the camera following the cursor.",
    example: "Set FollowCursor true",
  },
  Cursor: {
    values: "smooth | none",
    default: DEFAULTS.cursor,
    summary: "Synthetic cursor. The real cursor is never captured.",
    example: "Set Cursor smooth",
  },
  AutoZoom: {
    values: "true | false",
    default: String(DEFAULTS.autoZoom),
    summary: "Zoom toward clicks and typing.",
    example: "Set AutoZoom true",
  },
  ZoomScale: {
    values: "1–4",
    default: String(DEFAULTS.zoomScale),
    summary: "How far auto-zoom pushes in.",
    example: "Set ZoomScale 1.5",
  },
  Scale: {
    values: "1 | 2 | 3",
    default: String(DEFAULTS.scale),
    summary: "Capture density (deviceScaleFactor). 2 is retina: outputs are twice the CSS size, GIFs still respect MaxGifSize.",
    example: "Set Scale 2",
  },
  Locale: {
    values: "BCP 47 tag",
    default: DEFAULTS.locale,
    summary: "Browser locale, for example en, bn, or ja.",
    example: "Set Locale bn",
  },
  ColorScheme: {
    values: "light | dark | no-preference",
    default: "no-preference (neutral)",
    summary: "The website's prefers-color-scheme, decoupled from Set Theme. Without it the page stays neutral; set dark/light only when the page itself should restyle.",
    example: "Set ColorScheme dark",
  },
  Capture: {
    values: "steps | continuous",
    default: "steps",
    summary:
      "steps is the deterministic still-state clock. continuous samples real frames during Goto/Click/Scroll/Wait/Sleep (loading, scrolling, and navigation included) and keeps real browser pacing, for narrated walkthroughs.",
    example: "Set Capture continuous",
  },
  Camera: {
    values: "fit | zoom",
    default: "zoom",
    summary:
      "fit keeps the viewport fixed (no auto zoom/pan, explicit Zoom held) for forms and long tutorials. zoom is the auto-zoom camera; nearby clicks merge and each move starts from the current interpolated position.",
    example: "Set Camera fit",
  },
  Attribution: {
    values: '"<text>" | off',
    default: "off",
    summary:
      "Optional attribution footer in a dedicated safe area below the viewport, readable in light/dark themes and native/16:9/9:16 exports. Off by default; exposed in the cues manifest and render/action manifest settings.",
    example: 'Set Attribution "Built with Acme"',
  },
  MaxGifSize: {
    values: "50KB–50MB",
    default: "4MB",
    summary: "GIF encoder shrinks fps and scale until the file fits.",
    example: "Set MaxGifSize 4MB",
  },
  CaptionStyle: {
    values: "lower-third | subtitle | minimal",
    default: DEFAULTS.captionStyle,
    summary: "Caption treatment.",
    example: "Set CaptionStyle lower-third",
  },
  Social: {
    values: "true | false",
    default: String(DEFAULTS.social),
    summary: "Also write a 9:16 MP4 reframed along the camera path.",
    example: "Set Social false",
  },
  Watermark: {
    values: "true | false",
    default: String(DEFAULTS.watermark),
    summary: "Draw the small rolltape mark.",
    example: "Set Watermark true",
  },
  Quality: {
    values: "draft | standard | high",
    default: DEFAULTS.quality,
    summary: "Encoder quality: H.264 CRF 26/20/17, VP9/AV1 CRF 40/34/28.",
    example: "Set Quality high",
  },
  WebmCodec: {
    values: "vp9 | av1",
    default: DEFAULTS.webmCodec,
    summary: "WebM video codec. av1 (libaom) is smaller but much slower to encode.",
    example: "Set WebmCodec vp9",
  },
  WebpQuality: {
    values: "0–100",
    default: String(DEFAULTS.webpQuality),
    summary: "Animated WebP quality.",
    example: "Set WebpQuality 78",
  },
  MaxSize: {
    values: "50KB–50MB",
    default: "4MB",
    summary: "Alias of MaxGifSize: the GIF size budget. The encoder drops palette colours (256/128/64) before lowering fps and width.",
    example: "Set MaxSize 4MB",
  },
  Aspect: {
    values: "native | 16:9 | 1:1 | 9:16 | 4:3",
    default: DEFAULTS.aspect,
    summary: "Primary canvas: native is viewport plus padding; presets are 1920x1080, 1080x1080, 1080x1920, 1440x1080 with the window fitted on the backdrop.",
    example: "Set Aspect 16:9",
  },
  Aspects: {
    values: "comma list of 16:9, 1:1, 9:16, 4:3",
    default: "none",
    summary: "Also write each visual output at these aspect canvases, suffixed -16x9, -1x1, -9x16, -4x3.",
    example: "Set Aspects 16:9,1:1,9:16",
  },
  Font: {
    values: "font file path or installed family",
    default: "built-in stack",
    summary: "Caption, title, key badge, and watermark font. A file path is relative to the tape; script fallbacks stay after it. Composite-only: changing it reuses the capture cache.",
    example: "Set Font fonts/Display.ttf",
  },
} satisfies Record<(typeof SET_KEYS)[number], Omit<SettingDoc, "key">>;

const EXAMPLE = `Output demo.gif demo.mp4 demo.png

Set Viewport 1280x800
Set Fps 12
Set Theme dark
Set Padding 64
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom true
Set Scale 2
Set CaptionStyle lower-third
Set MaxGifSize 4MB

Goto http://localhost:3000
Wait "Welcome"
Click "Get started"
Type "#email" "ada@example.com" 40ms
Caption "From a 10-line tape to a polished demo" 2s
Sleep 800ms
`;

export function listDirectives(): DirectiveCatalog {
  return {
    caseSensitive: true,
    commands: COMMANDS.map((name) => ({ name, ...COMMAND_DOCS[name] })),
    settings: SET_KEYS.map((key) => ({ key, ...SETTING_DOCS[key] })),
    notes: [
      "Commands and Set keys are case-sensitive. Write Click, not click, and Set Theme, not Set theme.",
      "Quote targets and text that contain spaces. Selectors that start with # . or [ are CSS.",
      "Lines starting with # are comments. A # inside a token, such as #submit or #0b0b0f, is not a comment.",
      "Variant theme=light,dark locale=en,bn renders four tapes. Each Goto URL gains rt.theme and rt.locale.",
      "Set Theme both is the same theme axis. Output names gain a suffix such as demo-light-en.gif.",
      "Sleep, Caption, Zoom, Highlight duration, Background, Padding, WindowFrame, and Cursor are applied in the composite. Changing them does not require a new browser recording when the capture cache is warm. Scale, Drag, and Highlight targets are part of the capture.",
      "Set Scale 2 (the default) captures at retina density; Set Scale 1 restores CSS-pixel output.",
      "A tape must contain a Goto and should stay under 120 seconds.",
      "Upload, Mock fixtures, MockHar, and a Set Font file resolve relative to the tape file and must stay inside the tape directory (symlinks included); pass allowOutsidePaths / --allow-outside-paths only for trusted local tapes. Their contents are part of the capture cache key (Font is not: it is composite-only).",
      "Audio and Compare files are confined the same way. Cards, chapters, Audio, Compare, Sound, Motion, and WindowFrame are composite/encode-only: changing them reuses the capture cache, and audio changes bust the encoded-output cache without re-compositing.",
      "Mock fixtures must not contain real tokens or secrets; rolltape never logs request headers.",
    ],
    example: EXAMPLE,
  };
}
