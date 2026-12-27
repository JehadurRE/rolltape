export type TemplateName = "basic" | "upload" | "mock" | "mobile" | "social";

export const TEMPLATE_NAMES: readonly TemplateName[] = ["basic", "upload", "mock", "mobile", "social"];

export function isTemplateName(value: string): value is TemplateName {
  return (TEMPLATE_NAMES as readonly string[]).includes(value);
}

/**
 * Starter tapes for `rolltape init --template <name>`. Every template
 * passes `rolltape check` as written (the upload template's fixture is
 * written beside the tape by init). Point Goto at your dev server, then
 * `rolltape demo.tape --serve "npm run dev"`.
 */
export const TEMPLATES: Record<TemplateName, string> = {
  basic: `Output demo.gif demo.mp4 demo.png

Set Width 1280
Set Height 800
Set Fps 24
Set Theme dark
Set Padding 72
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom true
Set ZoomScale 1.5
Set Scale 2
Set CaptionStyle lower-third
Set MaxGifSize 4MB

Goto http://localhost:3000
Wait "Welcome"
Click "Get started"
Type "#email" "ada@example.com" 40ms
Zoom "#dashboard" 1.4 1s
Caption "From a 10-line tape to a polished demo" 2s
Sleep 800ms
`,
  upload: `Output demo.gif demo.mp4 demo.png

Set Width 1280
Set Height 800
Set Fps 24
Set Theme dark
Set Padding 72
Set WindowFrame macos
Set Cursor smooth
Set Scale 2
Set CaptionStyle lower-third

Goto http://localhost:3000
Wait "Upload"
Caption "Pick a document" 1s
# sample.txt sits beside this tape (rolltape init wrote it).
# Paths are relative to the tape; hidden file inputs work too.
Upload "#file-input" sample.txt
Wait "Ready"
Caption "The hidden input has the file" 1.6s
Click "Convert"
Wait "Done"
Caption "Converted, end to end" 1.6s
`,
  mock: `Output demo.gif demo.mp4 demo.png

Set Width 1280
Set Height 800
Set Fps 24
Set Theme dark
Set Padding 72
Set WindowFrame macos
Set Cursor smooth
Set Scale 2
Set CaptionStyle lower-third

# Mock stubs the API before navigation: the same demo records
# offline and in CI. Fixtures must never contain real tokens.
Mock POST "**/api/convert/**" 200 '{"ok":true,"result":"converted by the fixture"}' delay=250ms
Mock * "**/analytics/**" 204

Goto http://localhost:3000
Wait "Convert"
Caption "The API is stubbed by the tape" 1.2s
Click "#convert"
Wait "converted by the fixture"
Caption "Deterministic, offline, in CI" 1.6s
`,
  mobile: `Output demo.mp4 demo.html demo.png

Set Device iphone-15
Set Fps 24
Set Theme dark
Set Motion spring
Set FollowCursor true
Set Sound on
Set AutoZoom true
Set CaptionStyle lower-third

TitleCard "My App" "Mobile first, framed as a phone" 1.6s

Goto http://localhost:3000
Chapter "Intro"
Caption "A real mobile viewport" 1.2s
Type "#name" "Ada" 45ms
Chapter "Save"
Click "Save"
Caption "Saved" 1.2s
OutroCard "Try it today" "rolltape" 1.4s
`,
  social: `Output demo.mp4 demo.html demo.png

Set Aspect 9:16
Set Social true
Set Fps 24
Set Theme dark
Set Padding 48
Set WindowFrame macos
Set Cursor smooth
Set AutoZoom true
Set Scale 2
Set CaptionStyle lower-third

TitleCard "My App" "Built for the feed" 1.4s

Goto http://localhost:3000
Chapter "Hook"
Caption "Watch this" 1.2s
Click "Get started"
Caption "One tape, every feed" 1.6s
OutroCard "Link in bio" "rolltape" 1.2s
`,
};

/** Fixture written beside the tape for templates that reference one. */
export const TEMPLATE_FIXTURES: Partial<Record<TemplateName, { file: string; content: string }>> = {
  upload: {
    file: "sample.txt",
    content: "Hello from rolltape.\nThis fixture is uploaded by the demo tape.\n",
  },
};

export const STARTER_TAPE = TEMPLATES.basic;
