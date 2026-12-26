# Changelog

## Unreleased

### Fixed

- Captions, window titles, and key badges in Bangla (and other non-Latin scripts) rendered as tofu boxes. The compositor drew text with a single Latin font family and the rasterizer never fell back. It now uses a fallback stack — primary face, bundled Noto Sans Bengali (Regular + SemiBold, OFL, shipped in `dist/fonts`), then per-script system families (Noto, Kohinoor Bangla, Nirmala UI, PingFang, …) — so mixed Bangla/English captions shape correctly even on machines and CI runners with no Bengali system font.

## 0.3.0

### Added

- `Set Scale 1|2|3` capture density, default `2` (retina). The browser records at that `deviceScaleFactor` and the compositor draws chrome, cursor, and captions at the same density, so MP4/WebM/WebP/PNG outputs are `Scale` times the CSS size. GIFs still cap at 1200px wide and shrink fps, then width, to fit `MaxGifSize`. Set `Scale 1` for the previous CSS-pixel output size.
- `Highlight <target> [duration]` (default `1.6s`): the cursor glides to the target, the page dims around it, and a glowing outline holds for the duration. Applied in the composite; changing the duration reuses the capture cache.
- `Drag <from> <to> [duration]` (default `900ms`): a real pointer press, move, and release between two targets, for sliders, sortable lists, and other pointer-based drags. Both targets should share a viewport.
- `rolltape demo.tape --watch` re-renders whenever the tape changes and serves the latest outputs at `http://127.0.0.1:4317/` (`--watch-port` to change, `0` for a free port). A broken edit reports the error and keeps watching.
- GitHub Action `commit: true` opt-in: on a push to `main`, `release`, or `release/*`, changed renders are copied onto their declared `Output` paths and committed with `contents: write`. It never force-pushes, and pull request runs never copy or commit. `commit-message` defaults to `chore: update rolltape renders [skip ci]`.

### Changed

- Default output dimensions doubled with the new `Scale 2` default. Tapes that need the old size should add `Set Scale 1`. No existing directive changed meaning.

## 0.2.1

- The README is now rendered with rolltape itself: hero GIF, before/after frames, the light/dark × English/Bangla variant gallery, and a pull request comment preview, all from the tapes in `examples/`. This release exists so the npm page picks up the new visuals. No CLI behaviour changes.

## 0.2.0

### Added

- GitHub Action `uses: JehadurRE/rolltape@v0`. It renders `.tape` files, uploads the `rolltape` artifact plus `rolltape-manifest.json`, and posts one pull request comment (`<!-- rolltape-pr-comment -->`) that later runs edit in place. PNG baselines use pixelmatch; GIF and video baselines compare by hash. The default change threshold is `0.001`.
- `rolltape mcp`, a stdio MCP server (`@rolltape/mcp`) with `rolltape_check`, `rolltape_init`, `rolltape_render`, and `rolltape_list_directives`.
- Agent skill at `skills/rolltape/SKILL.md` for Cursor, Claude Code, and Codex. It tells the agent to list directives, init a tape, check it, then render.
- Variant matrix example at `examples/variants/launch.tape`. One tape renders light/dark × English/Bangla (`launch-light-en.gif`, `launch-dark-bn.gif`, and the other two cells). The sample page reads `rt.theme` and `rt.locale`.

### Fixed

- Standalone `npx rolltape`. The published CLI bundles the `@rolltape/*` workspace packages and keeps `playwright`, `@napi-rs/canvas`, and `ffmpeg-static` external. The entry check follows the `npx` symlink with `realpathSync`. `prepack` copies the root README and LICENSE next to the CLI.

## 0.1.0

- Initial release of the `.tape` DSL, deterministic Playwright recorder, compositor, and encoder.
