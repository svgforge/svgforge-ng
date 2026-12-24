# API reference

Programmatic API of `@svgforge/svgforge-ng`. ESM only, fully typed
(`dist/index.d.ts` and `dist/advanced.d.ts` ship with the package).

The surface has two layers — pick one per use case:

- **Facade** (`@svgforge/svgforge-ng`): build sprites, configure, extend.
  This is the whole API most consumers ever need.
- **Advanced** (`@svgforge/svgforge-ng/advanced`): building blocks for
  custom pipelines, tooling and CLIs on top of `run()`.
  Everything else (notably `internal/`) is private.

## Facade

```js
import { defineConfig, run } from "@svgforge/svgforge-ng";
```

### `run(input, plugins?, overrides?)`

Runs the full pipeline — load, optimize, namespace, render, write — and
resolves with the result. One-shot entry point; for incremental workflows
see `Spriter` below.

```js
const result = await run(
  defineConfig({
    inputDir: "fixtures/icons",
    dest: "dist",
    mode: {
      symbol: { sprite: "sprite.svg", example: "icons.html" },
      stack: {},
    },
  }),
  [prefixIds("icon-")],
);
// result.files      — written file paths (in write order)
// result.warnings   — non-fatal notes from the pipeline
// result.processed  — shapes rendered into the sprite (loaded, minus shapes that failed optimization)
// result.excluded   — input files skipped because they live under dest
// result.faulty     — input files dropped ({ file, reason }), e.g. invalid XML
// result.logFile    — faulty-file log written this run (when `logFile` is set)
// result.plugins    — names of the plugins that ran, in run order
// result.workers    — SVGO worker count used (1 = in-process)
```

| Argument    | Type           | Description                                    |
| ----------- | -------------- | ---------------------------------------------- |
| `input`     | `unknown`      | validated with `resolveConfig` (zod on misuse) |
| `plugins`   | `Plugin[]`     | optional, see [Plugins](#plugins)              |
| `overrides` | `RunOverrides` | optional inputs and progress callback          |

`RunOverrides` carries `files` (explicit paths, basenames become ids),
`entries` (`{ file, name }` pairs where `name` is the id source, supports
nested ids like `actions/icon.svg`), `contents` (in-memory SVG text by entry
`file`, skipping disk reads) and `onProgress(done, total)`.

`config.dryRun` resolves the file list without writing anything (this includes
the faulty-file log).

By default a faulty input (invalid XML, missing dimensions, duplicate or
invalid shape id) aborts the run with a `FaultyFilesError` naming every
faulty file. `continueOnError: true` instead builds the sprite from the
valid files and reports the dropped ones in `result.faulty`. With
`logFile` set, every faulty entry is additionally written to that file —
one `"<file>"; reason` line per entry, sorted by path — before the run
throws or succeeds. The file is only written when entries exist.

### `Spriter`

Stateful builder over the same pipeline. Collects shapes and plugins
incrementally, then compiles once. Holds no processing state; `compile()`
delegates to `run()`.

```js
import { globSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Spriter } from "@svgforge/svgforge-ng";

const spriter = new Spriter({ dest: "dist" }, [prefixIds("icon-")]);
for (const file of globSync("assets/*.svg")) {
  spriter.add(file, file, await readFile(file));
}
spriter.use(extraPlugin);
console.log((await spriter.shapes()).map((shape) => shape.id));
const result = await spriter.compile();
```

| Method                         | Description                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `new Spriter(input, plugins?)` | validated config + optional plugins                                                                                                         |
| `.add(file, name, svg)`        | add one shape (`svg` as string or Buffer); chainable                                                                                        |
| `.use(plugin)`                 | add a plugin for the next `compile()`; chainable                                                                                            |
| `.shapes()`                    | inspect the loaded shapes (ids, dimensions) before compiling; `source:loaded` plugins already apply, the pipeline hooks run at compile time |
| `.compile({ onProgress? }?)`   | run the pipeline for all added shapes (output naming via the `mode` config)                                                                 |

Plugins are code; pass them to the constructor or `use()`. The JSON config
carries data only; `defineConfig` accepts functions for programmatic use.

`add()` validates its arguments eagerly; shape content is parsed at
`compile()` (or `shapes()`) time and fails there with a `FaultyFilesError`
naming every faulty file — same fail-fast contract as `run()`.

### Config

`defineConfig` validates and completes a config object (typed input, so
editors autocomplete it, including function values like a custom
`shape.id.generator`). `resolveConfig` does the same for unknown input
(e.g. parsed JSON) and throws on misuse.

Mode markup and how each sprite is consumed (`<img>`, CSS background, mask,
`<use>`): [`modes.md`](modes.md).

| Key                   | Default             | Description                                                                                                                                                                           |
| --------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inputDir`            | `"."`               | directory scanned recursively for `.svg` files (ignored when `overrides` are passed)                                                                                                  |
| `dest`                | `"."`               | output directory (created incl. subdirectories); input files below it are excluded from the scan                                                                                      |
| `mode`                | one `symbol` sprite | per-mode output settings, see below                                                                                                                                                   |
| `svgo`                | `true`              | run SVGO optimization (`false` skips it)                                                                                                                                              |
| `svgoOptions`         | preset-default      | merged over a discovered `svgo.config.*`; non-serializable values force in-process optimization                                                                                       |
| `namespaceIds`        | `true`              | prefix inner `id`s per shape (`<shapeId>--<id>`) and rewrite `url(#…)`/`href="#…"` references                                                                                         |
| `plugins`             | plugin defaults     | toggle plugins by name: `false` disables, `{ enabled: false }` too; built-in plugins run first, your own are always added. See [plugins.md](plugins.md#built-in-plugins) for the list |
| `shape.id.separator`  | `"--"`              | join nested directories, e.g. `actions/new.svg` → `actions--new` (empty string disables)                                                                                              |
| `shape.id.generator`  | `"%s"`              | template string (`%s` = id, appended if missing) or a function `(name) => id`                                                                                                         |
| `shape.id.whitespace` | `"_"`               | replacement for whitespace in file names                                                                                                                                              |
| `shape.id.sanitize`   | `false`             | reduce each path segment to plain `[a-z0-9-]` (lowercase, folded accents, other chars → `-`); CLI `--shape-id-sanitize`                                                               |
| `variables`           | —                   | extra data merged into every Vento template render                                                                                                                                    |
| `templates`           | shipped defaults    | per-mode template overrides, see below                                                                                                                                                |
| `dryRun`              | `false`             | resolve without writing                                                                                                                                                               |
| `logFile`             | —                   | write faulty inputs to this path, one `"file"; reason` line each (only when there are any)                                                                                            |
| `continueOnError`     | `false`             | build from the valid files instead of failing; faulty inputs go to `result.faulty` and the `logFile`                                                                                  |

`templates: { sprite?, stylesheet?, example?, figure? }` — each a
`{ [mode]: path }` map. Unset keys fall back to the shipped templates, so
you can override just the example page or figure. All templates are Vento
`.vto` files (autoescape on; use `|> safe` for pre-validated markup). Paths
resolve relative to the working directory. Missing template files fail the
build naming the path. Inside templates, `./` includes resolve relative to
the including file and bare includes against the working directory, so a
copied `templates/` tree works unchanged. See
[`docs/templating.md`](templating.md).

Config files are JSON or JSONC (comments and trailing commas are fine).
For editor autocomplete (e.g. VS Code), point the file at the shipped
schema: `"$schema": "./schema/svgforge-config.schema.json"` (relative to the
package root, or via the published file). The `$schema` key is ignored at
load time. Regenerate the schema with `pnpm schema`; `configJsonSchema()`
exposes the same schema programmatically.

`mode` maps each sprite mode to its output settings: `sprite` (file name)
and `example` (file name, `true` for the default, `false` to skip). Names
are relative to `dest`; subdirectories are allowed. The stylesheet is always
written as `<sprite>.css`; its content comes from the `stylesheet` template.
An omitted sprite name defaults to `sprite.<mode>.svg`, and the example
defaults to `<sprite>.html`.

`DEFAULT_MODES` (the built-in `{ symbol: {} }`) and `resolveModes(config)`
(config `mode` or the default, as a `ModeName → settings` map) are exported
for tools that need the same resolution `run()` uses.

```jsonc
// svgforge-ng.config.jsonc
{
  "$schema": "./schema/svgforge-config.schema.json",
  "inputDir": "assets/icons",
  "dest": "dist/icons",
  "mode": {
    // Output names per mode; the stylesheet is always <sprite>.css
    "defs": { "sprite": "defs/sprite.svg", "example": "defs/icons.html" },
    "symbol": { "sprite": "symbol/sprite.svg" },
    "view": { "sprite": "view/sprite.svg", "example": false }
  },
  "templates": {
    // Override single templates, e.g. only the figure for symbol
    "figure": { "symbol": "./theme/icon-card.vto" }
  },
  "plugins": {
    // Toggle by name; object entries configure the plugin
    "manifest": { "file": "meta/icons.json" },
    // Enables the opt-in types plugin (writes icons.d.ts)
    "types": { "file": "icons.d.ts" }
  },
  "svgoOptions": { "multipass": true },
  "variables": { "brand": "ACME" },
  "logFile": "icons.log",
  "continueOnError": false
}
```

Everything a CLI flag can set also works here, but `templates`, per-mode
output names and plugin settings exist only in the config file.

### SVGO configuration

A `svgo.config.js`, `svgo.config.mjs`, or `svgo.config.cjs` file is discovered
from the working directory upward — the same lookup the SVGO CLI uses. It is
shallow-merged over the built-in default; `svgoOptions` is then shallow-merged
over that, so explicit keys win and a `plugins` array on either level replaces
the other wholesale:

```js
// precedence: built-in default ← svgo.config.* ← svgoOptions
{
  plugins: [
    {
      name: "preset-default",
      params: {
        overrides: { removeUnknownsAndDefaults: { keepRoleAttr: true } },
      },
    },
    { name: "removeTitle" },
    { name: "removeScripts" },
  ],
}
```

Keep `preset-default` in your own list unless you really want no preset
optimizations. The default `removeTitle` strips the auto-generated `<title>`
(accessibility); omit it to keep titles in the sprite. The default
`removeScripts` strips `<script>` elements and event handlers
([security](security.md)); a custom `plugins` list replaces the default
wholesale, so include it again to keep that protection.

Config file (JSON/JSONC) — serializable values only:

```json
{
  "svgoOptions": {
    "multipass": true,
    "plugins": [
      {
        "name": "preset-default",
        "params": {
          "overrides": { "removeUnknownsAndDefaults": { "keepRoleAttr": true } }
        }
      }
    ]
  }
}
```

This keeps `preset-default` plus `role` attributes and drops `removeTitle` and
`removeScripts`: every shape keeps its `<title>`, and scripts are no longer
stripped.

|                                                  | config file / CLI | library (`run`, `Spriter`)                                         |
| ------------------------------------------------ | ----------------- | ------------------------------------------------------------------ |
| Plugin lists, preset overrides, `multipass` etc. | yes               | yes                                                                |
| Functions (custom plugins, param callbacks)      | no — JSON only    | yes                                                                |
| Worker pool                                      | used              | skipped when the options contain functions (falls back in-process) |

Set `"svgo": false` (CLI: `--no-svgo`) to skip optimization entirely;
`svgoOptions` lives in the config file.

Full guide — discovery, precedence, and plugin recipes:
[`docs/svgo.md`](svgo.md).

### Plugins

Plugins are plain objects with a `name` and one handler per hook. Each hook
receives an immutable state and returns the next one: `source:loaded` gets
`{ input }` (one file's raw SVG text before parsing), every other hook a
`PipelineState` (`{ shapes, artifacts }`).
Step-by-step tutorial with recipes: [`docs/plugins.md`](plugins.md).

```js
import { definePlugin } from "@svgforge/svgforge-ng";

const banner = definePlugin({
  name: "banner",
  hooks: {
    "sprite:rendered": (state) => ({
      ...state,
      artifacts: { ...state.artifacts, "README.txt": "built\n" },
    }),
  },
});
```

| Hook              | Runs                                               |
| ----------------- | -------------------------------------------------- |
| `source:loaded`   | per input file, before parsing (raw SVG text)      |
| `shape:loaded`    | after loading (ids assigned, titles added)         |
| `shape:optimized` | after SVGO (or directly after load if disabled)    |
| `sprite:rendered` | after all modes rendered, before files are written |

A throwing hook aborts the build with a `PluginError` naming the plugin and
the hook (the original error is kept as `cause`). `definePlugin` requires a
non-empty `name`.

### Shapes

| Export                   | Description                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shapeId(name, config?)` | derive a shape id from a relative path (`actions/x.svg` → `actions--x` by default). Honors `separator` / `generator` (string template or function) / `whitespace` / `sanitize`. |
| `ensureTitle(shape)`     | prepend `<title id>` unless the shape already has one.                                                                                                                          |
| `DEFAULT_SHAPE_ID`       | the default id config.                                                                                                                                                          |
| `ShapeError`             | load/parse failures, carrying `file` and reason.                                                                                                                                |
| `FaultyFilesError`       | aggregated faulty-input failure thrown by `run()`; carries `faults` and the `logFile` path (when one was written).                                                              |

### Config files

`loadConfigFile(path)` loads JSON with comments (JSONC: `//` and `/* */`
comments plus trailing commas are stripped, error positions kept) — `.jsonc`
works too. The `$schema` key is tolerated and stripped; every other unknown
key fails the strict schema with a clear error. For functions, use
`defineConfig` in code.

## Advanced

```js
import { getMode, optimizeShapesParallel } from "@svgforge/svgforge-ng/advanced";
```

Building blocks for custom pipelines. Each module owns one job; combine
freely, but prefer `run()` unless you really need the pieces.

| Export                                                                                                                                   | Job                                                                                                                                                                                                                                                      |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getMode(name)` / `Mode` / `ModeFiles`                                                                                                   | mode renderers (`defs`, `stack`, `symbol`, `view`)                                                                                                                                                                                                       |
| `namespaceShapeIds(shape)`                                                                                                               | id namespacing + reference rewriting for one shape                                                                                                                                                                                                       |
| `shapeToSvg(shape)`                                                                                                                      | rebuild a standalone `<svg>` document from a shape                                                                                                                                                                                                       |
| `optimizeShapes(shapes, options?, onProgress?)`                                                                                          | synchronous in-process SVGO run                                                                                                                                                                                                                          |
| `optimizeShapesParallel(shapes, options?, { onProgress?, poolSize? })`                                                                   | worker-thread pool (`SVGFORGE_SVGO_WORKERS` overrides the CPU- and memory-based default); falls back to in-process for single shapes or non-transferable options. Resolves `{ shapes, workers, parallel }`; a shape failure rejects with the first error |
| `optimizeShapesStream(shapes, options?, { onProgress?, poolSize?, svgo?, namespace? })`                                                  | async generator over the same pool: bounded in-flight tasks (`poolSize × 2`), SVGO + namespacing fused in workers, completion-order items `{ index, shape? , error? }`. A failing shape yields `{ index, error }` without aborting siblings              |
| `terminatePool()` / `resolveWorkerCount()` / `prewarmPool()`                                                                             | pool lifecycle and sizing (`SVGFORGE_SVGO_WORKERS=0` disables workers entirely)                                                                                                                                                                          |
| `shouldParallelize(shapes, options?)`                                                                                                    | the worker/serial decision shared by `optimizeShapesParallel` and the stream (count, size, serializability)                                                                                                                                              |
| `isSerializable(value)` / `PARALLEL_MIN_BYTES`                                                                                           | whether SVGO options can cross the worker boundary, and the byte threshold below which a run stays in-process                                                                                                                                            |
| `resolveSvgoOptions(explicit, cwd?)`                                                                                                     | promise of the effective SVGO options (`svgo.config.*` ← explicit, discovered from `cwd` upward) without running an optimization                                                                                                                         |
| `renderHtmlExample(mode, shapes, files)` / `HtmlFiles`                                                                                   | render the example HTML document from shell/figure templates and shape data                                                                                                                                                                              |
| `env`                                                                                                                                    | shared Vento environment (autoescape on; absolute paths as-is, `./` relative to the template, bare includes relative to the working directory) for rendering `.vto` templates directly: `(await env.run(resolve(file), data)).content`                   |
| `createProgressBar(isQuiet?, stream?)` / `formatSummary(stats)` / `printSummary(stats)` (+ `ProgressBar`, `SummaryStats`, `SummaryMode`) | the terminal progress bar and the end-of-run report (`shapes`, `modes`, `plugins`, `output`, `log`, `elapsed`, `version`); pass `concurrency` for the `(concurrency N)` suffix. JSON output is the plain stats object                                    |
| `runHook(plugins, hook, state, context)`                                                                                                 | drive hook lists manually (the pipeline uses this internally); `context` is the `HookContext` (`{ config, log? }`)                                                                                                                                       |

## Errors

- Validation problems throw `zod` errors (`defineConfig`/`resolveConfig`).
- Faulty inputs (unreadable files, invalid XML, missing dimensions, duplicate
  or invalid shape ids) are collected per file. By default `run()` aborts with
  a `FaultyFilesError` naming every faulty file (`faults`, plus `logFile` when
  a faulty-file log was written); `continueOnError` builds from the valid
  files instead. The parse helpers themselves still throw `ShapeError`
  (`file` + reason).
- Missing template files fail the build with a Vento/render error naming the template path.
- A throwing plugin aborts the build with a `PluginError`.

## Migrating from `SVGSpriter`

`Spriter` keeps the shape of the old workflow: `new Spriter(config)`
\+ `add(file, name, svg)` (glob outside, per match) + `compile()`.
Use `shapes()` to inspect loaded shapes; small `shape:loaded` /
`sprite:rendered` plugins replace `transform` chains and `render.*` Vento
configs. Configs use the new schema; use `run()` for one-shot builds
instead of a `Spriter`.
