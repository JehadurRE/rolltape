# Changelog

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
