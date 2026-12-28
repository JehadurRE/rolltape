---
name: rolltape
description: Render polished web-app demo GIFs and videos from a .tape script. Use when the user wants a product demo, a README GIF, a pull-request before/after, or light/dark and localized variants of a web UI. Prefer the rolltape MCP tools when they are available.
---

# rolltape

rolltape turns a short `.tape` file into a demo GIF, MP4, WebM (VP9/AV1), WebP, APNG, PNG, and SRT/VTT caption sidecars. The cursor, zoom, and window chrome are drawn after capture, so re-renders stay stable.

## Tools

When the `rolltape` MCP server is connected (`rolltape mcp`), use the tools in this order:

1. `rolltape_list_directives` before writing a script. Commands and `Set` keys are case-sensitive (`Click`, `Set Theme`).
2. `rolltape_init` with the page URL and a one-sentence goal. Quote labels: `click "New project" and type "Acme" into "#name"`. For light/dark and locales, pass `matrix: "theme=light,dark locale=en,bn"`.
3. `rolltape_check` on the tape. If `ok` is false, fix every diagnostic (`line`, `column`, `formatted`) and check again.
4. `rolltape_render` once the tape is valid. Report the returned paths, byte sizes, frame counts, and duration.

An invalid tape is a normal `rolltape_check` result, not a failed tool call. Read `diagnostics`.

Without MCP, run the same steps from the shell: `rolltape check demo.tape`, then `rolltape demo.tape --serve "npm run dev"`.

## Writing a tape

```tape
Output demo.gif demo.mp4 demo.png

Set Viewport 1280x800
Set Fps 12
Set Theme dark
Set WindowFrame macos
Set Cursor smooth
Set Scale 2

Goto http://localhost:3000
Wait "Welcome"
Click "Get started"
Type "#email" "ada@example.com" 40ms
Caption "From a 10-line tape to a polished demo" 2s
Sleep 800ms
```

- A tape needs one `Goto` with an `http`, `https`, or `file` URL.
- Quote text that contains spaces. `#id`, `.class`, and `[attr]` selectors are CSS. `role=button[name="Save"]` and `testid=submit` also work.
- `Variant theme=light,dark locale=en,bn` renders every combination. Each `Goto` receives `rt.theme` and `rt.locale`, and output names gain a suffix such as `demo-dark-bn.gif`.
- `Mask "[data-private]"` redacts extra elements. Passwords, emails, and common API-key shapes are already masked.
- Keep the tape under two minutes. Do not invent commands. If a line is rejected, the message names the legal value.
- `Set Scale 1|2|3` is capture density (default `2`, retina). `Highlight "#chart" 1.6s` spotlights a target. `Drag "#card" "#done" 900ms` presses, moves, and releases between two targets in the same viewport.
- Formats: one `Output` line can name `.gif .mp4 .webm .webp .png .apng .srt .vtt`. `Set Quality draft|standard|high`, `Set WebmCodec vp9|av1`, `Set WebpQuality 0-100`, `Set MaxSize 3MB` (GIF budget, alias of `MaxGifSize`). `Set Fps` goes to 60; GIFs cap at 15.
- Canvases: `Set Aspect native|16:9|1:1|9:16|4:3` for the primary size, `Set Aspects 16:9,1:1,9:16` for extra suffixed copies. `Set Social true` still adds the 720×1280 MP4.
- `Upload "#file-input" demo/sample.docx` sets a file on a hidden file input. Paths are relative to the tape, must exist, and must stay inside the tape directory (`Upload`/`Mock`/`MockHar`/`Set Font` alike); `--allow-outside-paths` is the trusted-local opt-out.
- `Mock POST "**/api/convert/**" 200 fixtures/convert.json` stubs an API deterministically (inline JSON and `delay=250ms` also work; `MockHar fixtures/session.har` replays a HAR). Declare mocks before `Goto` to stub from navigation. Fixtures must never contain real tokens.
- `Set Font fonts/Display.ttf` (or an installed family) styles captions, title, key badges, and watermark, with script fallbacks kept. Changing it does not re-record.
- While iterating, `rolltape demo.tape --watch` re-renders on every tape edit and previews the latest output locally.
- Devices: `Set Device iphone-15|pixel-8|ipad` presets viewport, device frame, and mobile UA/touch; or `Set WindowFrame iphone|android|tablet` for the frame alone (`Set StatusBar false` hides the status bar).
- Cards/chapters: `TitleCard "Hi" "Sub" 2s`, `OutroCard "Bye"`, `Chapter "Intro"` (MP4 metadata + VTT chapter cues).
- Audio: `Set Sound on` for click/keystroke SFX; `Audio music.mp3 volume=0.3 fade=1s` and `Audio voice.wav kind=voice` for music/voiceover (MP4 AAC, WebM Opus; GIF/WebP/APNG ignore it). Paths stay inside the tape directory.
- Camera/compare: `Set Motion spring` (critically damped; `smooth` is the default), `Set FollowCursor true`, `Set Camera fit` (fixed viewport, no auto zoom/pan; `zoom` is the default), and `Compare before.png` with `Set Compare split|slider` for before/after.
- Narrated tours: `Set Capture continuous` keeps real pacing and samples loading/scrolling/navigation; `Cue "ready"` + `Audio voice.wav kind=voice at=ready` / `Caption "…" at=ready` align narration and captions, and `--cues cues.json` exports cue/chapter/action plus pointer-down/selector-ready/navigation-ready timestamps. `Set Theme` never sets the page scheme (neutral unless `Set ColorScheme dark`); the CLI logs the effective scheme.
- Precise clicks: `Click "Submit" wait-url="**/done" wait="#result"` awaits the destination; `exact=true` / `role=button[name="Save" exact]` and `nth=1` disambiguate repeated controls (multiple visible matches without `nth=` are an error, not a silent click).
- `Set Attribution "Built with Acme"` (off by default) adds a footer safe area below the viewport on native/16:9/9:16 exports.

## Variants

Pages should branch on the query string rolltape appends:

- `rt.theme` is `light` or `dark`
- `rt.locale` is the BCP 47 tag, such as `en` or `bn`

Use stable selectors (`#save`, `testid=submit`) when the visible label changes with the locale. `examples/variants/launch.tape` is the light/dark × English/Bangla sample.

## After a render

Tell the user the output paths and sizes from `rolltape_render`. Do not claim a file exists unless the tool returned it. For a pull request, the GitHub Action posts one comment marked `<!-- rolltape-pr-comment -->` and replaces that comment on the next run.
