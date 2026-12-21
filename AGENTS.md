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
- Built-in plugins live in `src/plugins/` next to the plugin framework
  (`registry.ts` + one file per plugin); `aria`, `manifest`, `sort` and `title`
  are on by default, `resvg` is off.
- SVGO worker: `src/optimize/pool.ts` (mechanics) + `parallel.ts` (stream/policy).
  `SVGFORGE_SVGO_WORKERS=0` disables workers.
- SVGO config discovery: `src/optimize/svgo-config.ts`; `run()` loads
  `svgo.config.{js,mjs,cjs}` from cwd upward, `svgoOptions` overrides it.
- Only English in code, comments, docs, CLI strings, or commit messages.

## Code style

- Before writing new code, search for an existing helper or duplicate
  (`grep src/`); after finishing, re-check for duplicates. The same logic in
  two places belongs in one shared utility, not a copy.
- Clean and self-explanatory: clear names and small functions; comments stay
  for the non-obvious *why* and the API contract (JSDoc), never a restatement
  of the code.
- Keep it compact everywhere: code, commit messages (subject line only),
  CHANGELOG (one line per change) and docs.

## Guardrails

- Breaking changes (removing/renaming public API, CLI flags, config keys, output
  behavior) must be discussed with and approved by the user BEFORE implementing.
- Do not commit/push or delete user files without explicit request.
- Keep dist as the publish artifact; do not point package exports at src.
- When changing templates, regenerate goldens:
  `node --experimental-strip-types --input-type=module -e "<run fixtures into test/modes/golden>"`.

## Commits

- Staging first: stage the exact files/hunks, show `git diff --cached --stat` and
  the staged content, and get explicit approval of that scope BEFORE `git commit`.
  Never add files to a commit on your own judgment (e.g. plan/backlog docs).
- Anti-prose gate — run before every commit: commit messages are the subject
  line only (no body paragraph) and CHANGELOG entries stay short and compact
  (one line preferred, wrapping allowed); docs stay compact too.
  Check staged CHANGELOG additions for continuation lines:
  `git diff --cached -- CHANGELOG.md | grep -E '^\+  +\S'` must be empty.
