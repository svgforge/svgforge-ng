# SVGO

SVGO runs on every shape by default. Configure it once in the project — no
build-script changes needed.

## Config file discovery

Put `svgo.config.js`, `svgo.config.mjs`, or `svgo.config.cjs` in the project
root. The file is discovered from the working directory upward (the same
lookup the SVGO CLI uses), so it also applies when the CLI runs from a
subdirectory.

```js
// svgo.config.mjs
export default {
  multipass: true,
  plugins: [
    {
      name: "preset-default",
      params: { overrides: { cleanupIds: false } },
    },
  ],
};
```

Auto-discovery happens in `run()`/`Spriter` (they share the pipeline);
low-level `optimizeShapes()` takes options directly.

## Precedence

`built-in default` ← `svgo.config.*` ← `svgoOptions`

- Each level is shallow-merged.
- A `plugins` array replaces the previous one wholesale; keep
  `preset-default` in your list.
- `svgoOptions` lives in the svgforge-ng config (JSON/JSONC) or the `run()` call.

Built-in default:

```js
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

`removeTitle` strips the auto-generated accessible `<title>`; omit it to keep
titles. `removeScripts` drops `<script>` elements and event-handler attributes
([security](security.md)). `"svgo": false` / `--no-svgo` skips optimization
entirely.

## Tuning plugins

SVGO has many plugins; most fixes are a plugin plus params. Prefer preset
overrides for plugins already in `preset-default`, and add standalone plugins
for the rest:

```js
export default {
  plugins: [
    {
      name: "preset-default",
      params: {
        overrides: {
          // keep ids that your own CSS or scripts reference
          cleanupIds: false,
          // keep <style> blocks instead of inlining them
          inlineStyles: false,
        },
      },
    },
    // add a root fill so `currentColor` flows through
    {
      name: "addAttributesToSVGElement",
      params: { attributes: [{ fill: "currentColor" }] },
    },
  ],
};
```

Useful plugins:

| Plugin                      | Use                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------ |
| `addAttributesToSVGElement` | add `fill`, `stroke`, `class`, … to the root                                                           |
| `removeAttrs`               | strip editor-specific attributes (`data-name`, `xml:space`, …)                                         |
| `removeDimensions`          | drop `width`/`height` and keep `viewBox`                                                               |
| `removeViewBox`             | standalone plugin; removes the viewBox — do not add it for sprites                                     |
| `prefixIds`                 | extra id prefix; svgforge-ng already namespaces ids per shape (`namespaceIds`), so normally not needed |
| `convertColors`             | normalize colors (`currentColor`, hex → short)                                                         |
| `removeElementsByAttr`      | drop elements by attribute value                                                                       |
| `sortAttrs`                 | deterministic attribute order                                                                          |

See the [SVGO plugin list](https://svgo.dev/docs/plugins/) for params and the
full set.

## Worker pool

SVGO options that contain functions (custom plugin `fn`, param callbacks)
cannot cross the worker boundary; the pipeline falls back to in-process
optimization automatically. Plain JSON options keep the worker pool.
