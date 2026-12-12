# AGENTS.md — svgforge-ng

## What this is

`@svgforge/svgforge-ng` — clean-architecture SVG sprite builder (library + CLI).
ESM, Node >= 22, TypeScript (erasable syntax, `.ts` imports in source).

## Commands

```sh
pnpm build        # tsc -b → dist/ (publish artifact)
pnpm typecheck    # tsconfig.test.json, no emit
pnpm lint         # biome check .
pnpm fix          # biome check --write .
pnpm test         # build + node --test "test/**/*.test.ts" (includes dist integration)
pnpm test:src     # node --test without build; dist-dependent tests skip
pnpm test:coverage # src coverage via node --experimental-test-coverage
pnpm schema       # build + emit schema/svgforge-config.schema.json
pnpm install-dev  # build + link the CLI globally as svgforge-ng for local testing
```

Run CLI from source: `node --experimental-strip-types src/cli.ts --help`.

## Project facts

- Source: `src/`, tests: `test/` (node:test, no Jest). Tests import `src/*.ts`; only
  `exports.test.ts`, `cli/cli.test.ts`, `cli/options.test.ts` depend on `dist/`.
- Publish artifact is `dist/` (`tsc -b`, `rewriteRelativeImportExtensions` emits `.js`).
- Templates in `templates/` are Vento (`.vto`, autoescape on): `example.vto` (page), `example/` (layout/partials/css/js),
  `figures/<mode>.vto`, `sprites/<mode>.vto`, `example/stylesheet.css.vto`. Lint with
  `node ~/.config/opencode/skills/vento/scripts/check-templates.js templates/`.
- CLI flags live in `src/cli/flags.ts` (single source for parse/help/config mapping).
  Inputs are .svg files, directories, or globs (`fs.promises.glob`, `./` anchor kept);
  per-mode details are config-file only.
- `mode` maps each mode to `{ sprite?, example? }`; one sprite per mode, the
  stylesheet name derives from the sprite (`icons.svg` → `icons.css`).
- SVGO worker: `src/optimize/pool.ts` (mechanics) + `parallel.ts` (stream/policy).
  `SVGFORGE_SVGO_WORKERS=0` disables workers.
- SVGO config discovery: `src/optimize/svgo-config.ts`; `run()` loads
  `svgo.config.{js,mjs,cjs}` from cwd upward, `svgoOptions` overrides it.
- Only English in code, comments, docs, CLI strings, or commit messages.

## Guardrails

- Breaking changes (removing/renaming public API, CLI flags, config keys, output
  behavior) must be discussed with and approved by the user BEFORE implementing.
- Do not commit/push or delete user files without explicit request.
- Keep dist as the publish artifact; do not point package exports at src.
- When changing templates, regenerate goldens:
  `node --experimental-strip-types --input-type=module -e "<run fixtures into test/modes/golden>"`.
