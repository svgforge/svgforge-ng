# Differences from `svg-sprite`/`svgforge`

Scope: `svgforge-ng` keeps the 4 sprite modes, SVGO, dims stylesheets,
example documents, IDs, and variables. The table maps old behavior to the
new schema; entries without a replacement are intentionally absent, not
pending. Removed CLI flags are rejected as unknown options, and config files
use the new schema only — unknown or outdated keys fail with a clear error
(strict schema, no silent translation).

The list looks huge, but in most cases it will work without additional changes.
You can easily create plugins and do almost anything you want.

| svg-sprite/svgforge | Old | ng | Migrate |
| --- | --- | --- | --- |
| `css` mode | background-image sprites | not supported; use `stack` instead | `stack` (only mode supporting `background:`) |
| per-mode `dest` dirs | `mode.<mode>.dest` + `svg/…` subdirs | one flat `dest`; only the file name is configurable | `mode.<mode>.sprite` |
| custom CSS selectors | `mode.<mode>.prefix` (`.svg-%s`), `dimensions` (`-dims`, `true`, `""`) | fixed `.svg-<id>-dims` (+ `:state` from `~`) | custom `stylesheet` template |
| cache busting (`bust`) | content-hash file names | never hashed | hash in your build step |
| manifests (`manifest`) | `sprite.<mode>.manifest.json` | built-in `manifest` plugin: `manifest.json` (id, viewBox, size per shape) | `plugins.manifest.file`, or disable it by name |
| inline sprites (`inline`) | extra `style="position:absolute"` sprite variant for HTML embedding | defs/symbol sprites are always inline-capable (hidden + `aria-hidden`, works embedded and via `href`) | embed `artifacts[sprite]` directly |
| `stack.rootviewbox` | optional root `viewBox` | always rendered | — |
| custom `render.*` outputs | `render.scss`, `render.<name>` + `layout`/`import` | only the dims stylesheet and the example page | `sprite:rendered` plugin |
| multi-sprite per mode | `mode: { a: { mode: "view" } }` | one sprite per mode | run again with another `dest` |
| rich example documents | file sizes, copy buttons, inline hints, per-mode layouts | single shell + figure per mode | custom `example`/`figure` templates |
| `shape.dimension.*` | `maxWidth`/`maxHeight` scaling, `precision`, `attributes` | no geometry engine; dims are read-only; missing dims via the `resvg` plugin (optional peer) | pre-scale sources; `precision` via `svgoOptions` |
| `shape.spacing.*` | `padding` + `box` (`content`/`padding`/`icon`) | none | pad sources before building |
| `shape.meta` | meta file with titles/descriptions | none (built-in `title` plugin only) | `<title>` in sources or `shape:loaded` plugin |
| `shape.sort` / `dedupe` / `dest` | custom order, dedupe, intermediate files | alphabetical order via the built-in `sort` plugin, no dedupe, no intermediates | `sort` plugin; `shape:loaded` plugin |
| custom `shape.id.pseudo` | configurable `~` separator | only `~` accepted (hardcoded `~`, dims → `:state`) | rename files to use `~` |
| class namespacing | `svg.namespaceClassnames` | classes never namespaced (only `id`/`url()`/`href`/`aria-*`) | scope classes in sources |
| `svg.namespaceIDPrefix` | extra id prefix | none | `shape.id.generator: "prefix-%s"` |
| XML header/footer | `svg.xmlDeclaration`, `svg.doctypeDeclaration` | never emitted | — |
| sprite root attrs | `svg.dimensionAttributes`, `svg.rootAttributes`, `svg.transform` | fixed roots | `sprite:rendered` plugin |
| custom non-SVGO transforms | `transform: [{ custom: fn }]` | only `svgo` (toggle + `svgoOptions`) | `shape:loaded` / `shape:optimized` plugin |
| `--shape-transform-*` files | per-transform JSON via CLI | not supported | `svgoOptions` in the config file |
| old config keys | `svg.*`, `mode.<mode>.dest`, `mode.<mode>.render`, `shape.transform`, … | hard error naming the key (strict schema; no `translateConfig`) | rewrite the config to the new schema (`schema/svgforge-config.schema.json`) |
| per-mode CLI flags | `--symbol-sprite`, `--view-example-template`, `--defs-render-css-dest`, … | removed | `templates` / `mode` in the config file |
| mode shorthand flags | `-v/-d/-s/-S`, `--symbol`, `--view`, … | removed | `--mode symbol` (repeatable) |
| positional destination | `svgforge-ng <inputDir> <outDir>` | removed (positionals are inputs only) | `--dest <dir>` |
| JS/ESM configs | `--config config.mjs` | hard error (JSON only) | values to JSON, functions via `defineConfig` |
| `--watch` | rebuild on change | not supported | watcher + `run()` |
| `--ignore` / `--filter` | glob include/exclude | not supported | filter before `run()` |
| `--log` / custom logger | `info`/`verbose`/`debug` | warnings + summary on stderr (`--quiet` silences); faulty inputs optionally in a log file | `--log-file <path>` |
| short geometry flags | `-w/-h/-p/-b/-m` | not supported | — |
| resvg dimension fallback | render without dims | faulty unless the `resvg` plugin is enabled | `pnpm add @resvg/resvg-js` + `plugins: { resvg: true }`, or add dims to sources |
| XML entities | `<!ENTITY …>` | faulty file (`FaultyFilesError`, same xmldom as old) | expand entities before building |
| unknown CLI options | yargs ignores them silently | hard error naming the option | fix the typo (deliberate: fail fast beats silent ignore) |
