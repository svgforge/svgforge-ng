# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 0.9.5

- Default SVGO pass now includes `removeScripts`: `<script>` elements and event-handler attributes no longer reach the sprite.
- Override svgo's transitive `css-select`/`css-what` chain with patched versions in this repo; consumer installs need their own overrides until svgo bumps upstream (see `docs/security.md`).
- The flagged DoS advisories are not a security issue for svgforge-ng: it runs at build time on your own icon files, never on untrusted input.

## 0.9.4

- Breaking: template data `attrs` is now `[name, value]` pairs; custom templates must loop over them instead of `|> safe`.
- `types` built-in plugin (off by default): writes `icons.d.ts` with the union of shape ids.
- Plugin context gets an optional `log` callback; its lines are printed by the CLI and returned in `RunResult.warnings`.
- `svgoOptions` must be an object; other values are rejected by config validation.
- Clear errors when `inputDir` or `dest` is not a directory.
- Glob `./` marker keeps its base with a leading `./` anchor; `../` without a marker strips nothing.
- JSONC configs accept trailing commas followed by comments.

## 0.9.3

- `--log-file` / `logFile`: log faulty inputs (`"file"; reason`) to a file; written even on failure, never on `--dry-run`.
- `--continue-on-error` / `continueOnError`: build from valid files instead of failing; faulty ones reported as warnings and in the summary.
- Faulty load errors now name every faulty file (aggregated `FaultyFilesError`); `run()` exposes `result.faulty`.
- `--shape-id-sanitize` / `shape.id.sanitize`: fold file names to plain `[a-z0-9-]` ids so special-char names build valid ids.
- Shape ids accept Unicode letters/digits (NFC-normalized); leading-digit ids (XML NCName) are now faulty.
- `view`/`stack` keep the original `viewBox` (fixes clipping when display size ≠ viewBox or origin ≠ 0).
- Source-root attributes (`fill`, `stroke`, `role`, `aria-*`, …) preserved via `Shape.rootAttrs`; root-painted icons no longer invisible/black.
- Built-in plugins are toggled by name via the `plugins` config; your own plugins are always added on top. `aria`, `manifest`, `sort` and `title` run by default, `contain` and `resvg` are opt-in.
- `aria` built-in plugin: container ARIA on all sprite roots and example figures (all four modes) instead of hardcoded template attributes.
- `manifest` built-in plugin: writes `manifest.json` (id, viewBox, size per shape); file via `plugins.manifest.file`.
- `sort` built-in plugin: sorts shapes by id for deterministic sprite output.
- Breaking: `shape.accessibility.autoTitle` removed; disable title injection with `plugins: { title: false }`.
- `source:loaded` hook: plugins can rewrite raw SVG sources per input file before parsing.
- `resvg` built-in plugin (off by default): measures missing or unparseable dimensions with `@resvg/resvg-js`; install it and enable with `plugins: { resvg: true }`.
- `contain` built-in plugin (off by default): fits all shapes onto one canvas (uniform scale, centered); size via `plugins.contain.size`.
- Plugin hooks receive a `HookContext` with the resolved config as second argument; `runHook()` takes it as fourth parameter.
- Root-attribute parsing matches exact names (`stroke-width` no longer read as `width`) and tolerates `>` inside values.
- `defs`: example previews use the shape viewBox (no clipping), and `preserveAspectRatio` is no longer emitted on the `<g>`.
- `ModeFiles.cssFile` is a `string`; the dims stylesheet is always written.
- The CLI summary lists the active plugins; `run()` exposes them as `result.plugins`.
- Example previews keep oversized icons inside the icon box and scale small ones up to `--icon-preview-size` (default 48px).

Thanks to @KodYazicam for the first contribution (root-attribute parsing, [#13](https://github.com/svgforge/svgforge-ng/pull/13)).

## 0.9.2

- CLI short flags: `-m` for `--mode`, `-n` for `--dry-run`. The help output lists
  long and short forms side by side with explicit value notation (`--mode=VALUE, -m VALUE`).
- First release published from CI via OIDC trusted publishing: the npmjs package carries
  provenance attestations, and the mirror on GitHub Packages is published with the short-lived
  runner token (no stored npm token).

## 0.9.1

- Figure templates render only the `<figure>`; the example page wraps each one
  in `<li>`. Custom `templates.figure` overrides must move their list item out
  of the partial.
- SVGO workers receive only execArgv flags that worker threads accept. Parent-only
  flags no longer break worker startup.

## 0.9.0

- Initial release: `run()`/`Spriter` library with plugin hooks, and a config-file
  driven CLI (`svgforge-ng`) for the `defs`, `symbol`, `stack` and `view` modes.
- `mode` maps each sprite mode to its output files; one run can build several
  modes at once. The stylesheet name derives from the sprite name.
- Vento templates (autoescape) for sprites, stylesheets and example pages.
- SVGO optimization with an optional worker pool.
- `view` sprites hide non-target shapes with `:target`, so `<img>` fragments
  paint one icon instead of the whole sheet (213-tile preview: ~3 s → ~0.35 s).
- SVGO config files (`svgo.config.js`, `.mjs`, `.cjs`) are discovered from the
  working directory upward; `svgoOptions` overrides them.
- Custom `templates.figure` paths resolve relative to the working directory,
  like the other template paths.
- Template includes resolve absolute paths as-is, `./` paths relative to the
  including template, and bare paths against the working directory.
