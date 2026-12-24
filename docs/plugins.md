# Writing plugins

Plugins extend the build pipeline: rename or filter shapes, rewrite sprite
markup, add extra output files. They are plain objects with a `name` and one
handler per hook.

Plugins are code: pass them to `run()` or `Spriter`. For CLI builds, wrap
`run()` in a small script (see [Run it](#4-run-it)).

## How plugins work

A plugin has a `name` and handlers for one or more pipeline hooks. Each hook
receives the immutable pipeline state and returns the next state:

```
read inputs → [source:loaded]
  → parse + validate → [shape:loaded]
  → SVGO + id namespacing → [shape:optimized]
  → render all modes → [sprite:rendered]
  → write files
```

| Hook              | Runs                                                      | Typical use                                                |
| ----------------- | --------------------------------------------------------- | ---------------------------------------------------------- |
| `source:loaded`   | once per input file, before parsing                       | rewrite the raw SVG (fill in dimensions, normalize markup) |
| `shape:loaded`    | after loading (ids assigned, titles added)                | rename, filter, dedupe, reorder shapes                     |
| `shape:optimized` | after SVGO/namespacing (unchanged shapes if both are off) | adjust optimized markup, collect metadata                  |
| `sprite:rendered` | after all modes rendered, before writing                  | add/rewrite artifacts (extra files, manifests)             |

```js
// SourceState — the source:loaded hook, once per input file
{
  input: { file: string, name: string, xml: string }, // xml is the raw SVG text
}

// PipelineState — what every other hook receives and returns
{
  shapes: readonly Shape[],              // id, viewBox, width, height, innerSvg, rootAttrs, rootNamespaces
  artifacts: Readonly<Record<string, string>>, // file name → content (filled at sprite:rendered)
}

// HookContext — second argument, read-only
{
  config: SvgforgeConfig,                // defaults, config file and CLI overrides merged
  log?: (message: string) => void,       // non-fatal note → CLI output + RunResult.warnings
}
```

Reach for `context.config` when a hook needs settings instead of shapes, for
example the active modes (`context.config.mode` or `resolveModes(context.config)`).

Rules:

- State is immutable — return a new object (spread), never mutate.
- Hooks may be async (return a `Promise`).
- Plugins run in array order, one after another; each sees the previous
  plugin's result.
- A throwing hook aborts the whole build with a `PluginError` naming the
  plugin and hook (the original error is the `cause`). No partial output.

## Built-in plugins

svgforge ships plugins of its own. They use the same `Plugin` interface and
run before your plugins, so your hooks always see their result:

| Name       | Default | What it does                                                                                                                                                                                                                                                                                                                                 |
| ---------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aria`     | on      | container ARIA defaults: `aria-hidden="true" focusable="false"` on every sprite root (all four modes) and `aria-hidden="true"` on example figures. A tag with its own `role`/`aria-*` is left alone                                                                                                                                          |
| `manifest` | on      | writes `manifest.json` next to the sprite: one entry per shape id with `viewBox`, `width`, `height`. File name via `"manifest": { "file": "meta/icons.json" }`                                                                                                                                                                               |
| `sort`     | on      | sorts shapes by id before optimizing/rendering, so output does not depend on file-system order                                                                                                                                                                                                                                               |
| `title`    | on      | prepends `<title>` with the shape id when missing; replaces the removed `shape.accessibility.autoTitle`                                                                                                                                                                                                                                      |
| `contain`  | **off** | fits every shape onto one canvas with one uniform scale, centered (may scale up); canvas via `plugins.contain.size` (number or `{ width, height }`), default the bounding size of all shapes                                                                                                                                                 |
| `resvg`    | **off** | measures sources whose `width`/`height` are missing or unparseable (`em`, `%`, `pt`) with `@resvg/resvg-js`; the rendered geometry decides, so even sources without any size get dimensions. Enable with `"resvg": true` after installing it (`pnpm add @resvg/resvg-js`). Programmatic `measure(xml)` in its settings replaces the renderer |
| `types`    | **off** | writes `icons.d.ts` next to the sprite: `export type IconId = "a" \| "b"`, so TypeScript consumers get autocomplete for icon names. File name via `"types": { "file": "meta/icons.d.ts" }`                                                                                                                                                   |

Toggle them (or any plugin passed to `run()`) by name in the config file. The
name is the plugin's id and the namespace for its settings:

```jsonc
{
  "plugins": {
    "aria": false // shorthand, or: { "enabled": false }
  }
}
```

`false` disables, `true` or an object without `enabled: false` keeps it on.
Your own plugins are always added on top of the built-in ones; a config entry
only disables what you name. Unknown names and duplicate plugin names are
errors.

## Tutorial

### 1. Create the plugin

`definePlugin` validates the shape of the object (non-empty `name`) and
gives you types in TypeScript:

```js
// prefix-ids.js
import { definePlugin, resolveConfig } from "@svgforge/svgforge-ng";

export function prefixIds(prefix) {
  return definePlugin({
    name: `prefix-ids (${prefix})`,
    hooks: {
      "shape:loaded": (state) => ({
        ...state,
        shapes: state.shapes.map((shape) => ({
          ...shape,
          id: `${prefix}${shape.id}`,
        })),
      }),
    },
  });
}
```

### 2. Pick the right hook

Change **which shapes exist or what they are called** → `shape:loaded`.
Touch **optimized SVG internals** → `shape:optimized`. Change **the
generated files** → `sprite:rendered`.

Shape fields you can rewrite (all `readonly`, replace via spread):

| Field              | Type                    | Notes                                                                                                                                                                   |
| ------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | `string`                | must stay a valid fragment id: Unicode letters/digits plus `_.:~-`, no leading digit                                                                                    |
| `viewBox`          | `string`                | e.g. `"0 0 24 24"`                                                                                                                                                      |
| `width` / `height` | `number`                | used by dims stylesheets and examples                                                                                                                                   |
| `innerSvg`         | `string`                | markup inside the root `<svg>`, already validated                                                                                                                       |
| `rootAttrs`        | `Record<string,string>` | optional; non-structural source-root attributes (`fill`, `stroke`, `class`, `role`, `aria-*`, `preserveAspectRatio`, …), applied to the sprite's per-shape root element |
| `rootNamespaces`   | `Record<string,string>` | optional; `xmlns:*` declarations from the source root, kept for the SVGO editor-namespace pass                                                                          |

### 3. Return the next state

Always spread `state` and the parts you change; everything you do not
return is dropped:

```js
"shape:loaded": (state) => ({
  ...state,
  shapes: state.shapes.filter((shape) => !shape.id.startsWith("_")),
}),
```

### 4. Run it

Pass plugins to `run()` (or `new Spriter(config, plugins)` / `.use()`):

```js
// build.js
import { run } from "@svgforge/svgforge-ng";
import { prefixIds } from "./prefix-ids.js";

const result = await run({ inputDir: "assets/icons", dest: "dist", mode: { symbol: {} } }, [
  prefixIds("icon-"),
]);
console.log(result.files);
```

```sh
node build.js
```

That is the whole plugin contract. The runnable examples in
[`docs/examples/`](examples/README.md) use only the public API.

## Recipes

### Add an extra output file

Artifacts are written to `dest` after `sprite:rendered`; adding a key adds
a file (slashes nest into subdirectories):

```js
definePlugin({
  name: "banner",
  hooks: {
    "sprite:rendered": (state) => ({
      ...state,
      artifacts: {
        ...state.artifacts,
        "meta/README.txt": `built ${new Date().toISOString()}\n`,
      },
    }),
  },
});
```

### Render a custom Vento template into an artifact

The shared Vento environment (`env`) from the advanced entry renders your
own `.vto` templates with the same settings as the built-in ones
(autoescape on):

```js
import { resolve } from "node:path";
import { env } from "@svgforge/svgforge-ng/advanced";

definePlugin({
  name: "manifest",
  hooks: {
    "sprite:rendered": async (state) => {
      // resolve against cwd (or use import.meta.url for plugin-relative paths)
      const { content } = await env.run(resolve("./manifest.vto"), {
        shapes: state.shapes,
      });
      return {
        ...state,
        artifacts: { ...state.artifacts, "icons.json": content },
      };
    },
  },
});
```

### Rewrite rendered sprite markup

```js
definePlugin({
  name: "sprite-comment",
  hooks: {
    "sprite:rendered": (state) => ({
      ...state,
      artifacts: {
        ...state.artifacts,
        "sprite.symbol.svg": `<!-- generated -->\n${state.artifacts["sprite.symbol.svg"]}`,
      },
    }),
  },
});
```

Artifact keys are the configured output names (`output[].sprite`,
default `sprite.<mode>.svg`).

### Collect metadata during optimization

```js
definePlugin({
  name: "size-report",
  hooks: {
    "shape:optimized": (state) => {
      for (const shape of state.shapes) {
        console.error(`${shape.id}: ${shape.innerSvg.length} chars`);
      }
      return state; // unchanged
    },
  },
});
```

## Testing plugins

Plugins are pure functions of state — test them without a build:

```js
import assert from "node:assert/strict";
import { test } from "node:test";
import { prefixIds } from "./prefix-ids.js";

test("prefixes ids", () => {
  const plugin = prefixIds("icon-");
  const shape = { id: "circle", viewBox: "0 0 8 8", width: 8, height: 8, innerSvg: "<circle/>" };
  const next = plugin.hooks["shape:loaded"](
    { shapes: [shape], artifacts: {} },
    { config: resolveConfig({}) },
  );
  assert.equal(next.shapes[0].id, "icon-circle");
});
```

For end-to-end tests, run `run()` against a temp `dest` with
`dryRun: false` and assert on `result.files` contents.

## See also

- [API reference — Plugins](api.md#plugins) (hook table, `PluginError`)
- [`docs/examples/`](examples/README.md) — runnable `prefix-ids`, `spriter`
- [API reference — full docs](api.md)
