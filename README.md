# svgforge-ng

[![npm version][npm-image]][npm-url] [![release][release-image]][release-url] [![Build Status][ci-image]][ci-url] [![Coverage Status][coveralls-image]][coveralls-url] [![npm downloads][npm-downloads]][npm-url] [![Socket][socket-image]][socket-url] [![Ask DeepWiki][deepwiki-image]][deepwiki-url] [![license][license-image]][license-url]

Clean-architecture rewrite of [`svg-sprite`](https://github.com/svg-sprite/svg-sprite/) / [`@svgforge/svgforge`](https://github.com/svgforge/svgforge): a low-level Node.js library **and** CLI that takes a bunch of SVG files, optimizes them with SVGO, and assembles sprite sheets (defs, symbol, stack, view) with matching stylesheets and HTML preview files.

![svgforge-ng CLI building 213 Tango icons: progress bar and summary report](docs/screen1.png)

## Features

- 🧩 **Four sprite modes, one build** — `symbol`, `defs`, `stack`, `view`; each with a dimensions stylesheet and an HTML preview page
- ⚡ **Worker-pool SVGO** — CPU- and RAM-aware parallelism: 213 Tango icons in ~2.8 s vs 6.1 s for upstream `svg-sprite` ([numbers](docs/performance.md))
- 📦 **Library and CLI** — promise-based `run()` and incremental `Spriter`, ESM, Node ≥ 22, no config file required; advanced building blocks under `@svgforge/svgforge-ng/advanced`
- ✅ **Typed config with zod** — strict schema validation, JSONC with comments, and editor autocomplete via the shipped JSON schema (`$schema`)
- 🔌 **Plugin hooks** — `source:loaded`, `shape:loaded`, `shape:optimized`, `sprite:rendered`; built-ins `aria`, `manifest`, `sort`, `title`, opt-in `contain`, `resvg`, `types` ([tutorial](docs/plugins.md))
- 🎨 **Overridable Vento templates** in [`templates/`](templates/) — Twig-like syntax, layouts and partials, autoescaping on
- 🛡️ **Faulty files named, not swallowed** — aggregated errors, `--log-file` report, `--continue-on-error` builds from the valid rest
- ♿ **Accessible by default** — ARIA containers and automatic titles; fragment-based icons play well with WCAG
- 🧾 **Build extras** — `manifest.json` per sprite, `icons.d.ts` id union via the `types` plugin
- 📊 **CLI comfort** — live progress bar, summary report, `--json` for scripts
- 🧪 **Covered** — unit, golden-sprite and CLI e2e tests; CI on Node 22 / 24 / 26

Hey there! This is an attempt to recreate `svg-sprite` / `svgforge` functionality with modern TypeScript and a promise-based API without the inherited callbacks.
Most of the JSON config options are the same. I tried to make the migration
as smooth as possible. Anyway, I removed the outdated features. In the end it still does the same: it builds your icon set into a single SVG file.
You can easily use them across any website.
Did I use AI? Yes! But I did it in smaller steps with careful code reviews. I spent about 3–4 days with lots of manual changes and corrections.
The models I used: Muse Spark, DeepSeek, Qwen 4 Max. Muse Spark was by far the worst (I had to recreate most of it) and Qwen4 was the best.
My goal was code that humans like to work with and understand. The result is good, but my conclusion is still: Don't trust AI 100% in 2026, actually they still learn a lot from me. 😀

The original `svg-sprite` and `svgforge` were very fault-tolerant. For example, if any of width, height, or viewBox is missing, there was a fallback to `@resvg/resvg-js`.
Errors were swallowed silently. I believe this is not ideal behavior: it made the code more complex and the results more unpredictable.
It's much better to notify the user about issues and fix the SVG source files yourself, or use a tool that does just one thing: fix SVGs 🤓
I may build a CLI tool that does exactly that. Open an issue if you really need that old behavior.

## SVG Icon stack

By 2026/2027, [every browser will support SVG fragments perfectly](https://caniuse.com/svg-fragment) — including external references!
This is definitely the best solution for your custom brand site: replace one file
and every icon updates, while the browser cache does the rest. Forget the pain of icon fonts!
You can use colors, custom CSS properties, and override them with CSS.
You will better pass WCAG guidelines. I really recommend taking a look at what `svgforge-ng` can do.

There is also a [blog with tutorials and related projects](https://svgforge.github.io/).

Status: pre-1.0 (`0.9.x`). The library API is new (intentionally not 100% compatible with `svg-sprite`/`svgforge`); the CLI is config-file-driven (see [Differences](#differences)).

## Install

```sh
# Install global, remove -g if you like to add in only in your project
npm install -g @svgforge/svgforge-ng

# If you use the resvg plugin (width / height calculation)
npm install -g @resvg/resvg-js
```

## CLI usage

```sh
# Build all four modes from a directory
svgforge-ng fixtures/icons --dest out --mode defs --mode stack --mode symbol --mode view

# Glob input with the ./ directory marker, JSON config
svgforge-ng --dest=out 'assets/./**/*.svg'
svgforge-ng -C tango.json 'src/tango/./**/*.svg'

# Keep going around faulty files, collect them in a log
svgforge-ng --dest=out 'assets/./**/*.svg' --continue-on-error --log-file out/faulty.log
```

The `./` directory marker sets the base directory for shape id traversal: `src/tango/actions/new.svg` becomes the shape `actions--new` (configurable via `shape.id`, see `docs/api.md`).

Build first when running from a checkout (`pnpm build`), then `node dist/cli.js …`. See `svgforge-ng --help` for all flags.

You can explore the API with [DeepWiki](https://deepwiki.com/svgforge/svgforge-ng), which can also help you create a configuration file or short script for building the icons.

## Library usage

```js
import { defineConfig, run } from "@svgforge/svgforge-ng";

const result = await run(
  defineConfig({
    inputDir: "fixtures/icons",
    dest: "dist",
    mode: {
      symbol: { sprite: "sprite.svg", example: "icons.html" },
      stack: {},
    },
  }),
);

console.log(result.files); // written files
console.log(result.warnings); // non-fatal notes from the run
```

Small inline plugin — drop duplicate shapes (same viewBox and markup):

```js
import { definePlugin, run } from "@svgforge/svgforge-ng";

/**
 * Keep the first shape per viewBox + markup pair, dropping exact duplicates.
 */
const dedupe = definePlugin({
  name: "dedupe",
  hooks: {
    "shape:loaded": (state) => {
      const seen = new Set();
      return {
        ...state,
        shapes: state.shapes.filter((shape) => {
          const key = `${shape.viewBox}:${shape.innerSvg}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
      };
    },
  },
});

await run({ inputDir: "icons", dest: "out", mode: { symbol: {} } }, [dedupe]);
```

See [`docs/api.md`](docs/api.md) for the full reference (`run`, plugins, modes, templates, SVGO configuration); a plugin tutorial and runnable examples are listed under [Docs](#docs).

## Docs

- [`docs/api.md`](docs/api.md) — full reference: `run`, `Spriter`, plugins, modes, templates, SVGO configuration.
- [`docs/modes.md`](docs/modes.md) — `symbol`, `defs`, `stack`, `view`: markup, consumption (`<img>`, CSS background, mask, `<use>`), pros and cons.
- [`docs/plugins.md`](docs/plugins.md) — plugin tutorial with recipes.
- [`docs/templating.md`](docs/templating.md) — which template renders what, partial overrides, path resolution, data tables, and a branded example.
- [`docs/svgo.md`](docs/svgo.md) — config discovery, precedence, and SVGO plugin recipes.
- [`docs/security.md`](docs/security.md) — untrusted SVGs, script stripping, consumption modes, dependency advisories.
- [`docs/differences-svg-sprite.md`](docs/differences-svg-sprite.md) — what changed vs `svg-sprite`/`svgforge`, with migration notes.
- [`docs/performance.md`](docs/performance.md) — worker pool, throughput and memory numbers.
- [`docs/examples/`](docs/examples/) — runnable plugin examples.
- [`templates/`](templates/) — Vento templates and how to override them.

## Differences

The CLI takes `--dest`, `--config` (JSON/JSONC), glob inputs with the `./` directory marker (sets the base for shape names), a summary report with progress bar, and `--mode`/`-m <name>` (repeatable) to build those modes with default file names. Per-mode templates and output names live in the config file. `svgforge-ng --help` lists every flag.

The library API is `run()` for one-shot builds and `Spriter` for the incremental `add()` workflow.

See [`docs/differences-svg-sprite.md`](docs/differences-svg-sprite.md) for the full comparison with `svg-sprite`/`svgforge`.

## Development

Source is TypeScript with erasable syntax and `.ts` imports; Node can run it directly (no transpile step needed for dev).

```sh
pnpm install   # deps
pnpm build     # tsc -b → dist/ (publish artifact)
pnpm typecheck # tests + examples typecheck
pnpm lint      # biome check .
pnpm test      # build + node --test (unit, golden files, CLI e2e)
pnpm test:src  # node --test against src, no build (dist integration tests skip)
```

Install the built CLI globally as `svgforge-ng` for local testing (links to this
checkout, so `pnpm build` updates it without reinstalling):

```sh
pnpm install-dev
```

Run the CLI from source during development:

```sh
node --experimental-strip-types src/cli.ts --help
```

## License

MIT

[npm-url]: https://www.npmjs.com/package/@svgforge/svgforge-ng
[npm-image]: https://img.shields.io/npm/v/@svgforge/svgforge-ng?logo=npm&logoColor=fff
[npm-downloads]: https://img.shields.io/npm/dm/@svgforge/svgforge-ng
[release-url]: https://github.com/svgforge/svgforge-ng/releases
[release-image]: https://img.shields.io/github/v/release/svgforge/svgforge-ng?label=release&logo=github
[deepwiki-url]: https://deepwiki.com/svgforge/svgforge-ng
[deepwiki-image]: https://deepwiki.com/badge.svg
[license-url]: https://github.com/svgforge/svgforge-ng/blob/main/LICENSE
[license-image]: https://img.shields.io/npm/l/@svgforge/svgforge-ng
[ci-url]: https://github.com/svgforge/svgforge-ng/actions/workflows/ci.yml?query=branch%3Amain
[ci-image]: https://img.shields.io/github/actions/workflow/status/svgforge/svgforge-ng/ci.yml?branch=main&label=CI&logo=github
[coveralls-url]: https://coveralls.io/github/svgforge/svgforge-ng?branch=main
[coveralls-image]: https://img.shields.io/coveralls/github/svgforge/svgforge-ng/main?logo=coveralls
[socket-url]: https://socket.dev/npm/package/@svgforge/svgforge-ng
[socket-image]: https://badge.socket.dev/npm/package/@svgforge/svgforge-ng
