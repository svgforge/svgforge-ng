---
name: vento-migrations
description: Use when upgrading VentoJS (the .vto template engine) between versions — especially v1.x → v2.x (async-only API, src→core rename, plugin signature change, runStringSync/useWith removal), or when adopting newer 2.x features (strict mode, default tag, slots, empty filter, destructuring set). Also use when custom plugins/tags break after an upgrade.
metadata:
  version: "0.8.0"
  tested_ventojs: "2.4.0-2.4.2"
---

# Migrating VentoJS

Vento changelog: https://github.com/ventojs/vento/blob/main/CHANGELOG.md
Docs: https://vento.js.org · npm package: `ventojs`

## Step 0: Identify the current version

```sh
npm ls ventojs                 # Node
```
or check the pinned URL for Deno installs
(`https://cdn.jsdelivr.net/gh/ventojs/vento@X.Y.Z/mod.ts`) and the import map /
`deno.json`. The changelog lists the current 2.x release.

## v1.x → v2.0 breaking changes

Vento 2.0 is dependency-free (no meriyah/estree) and runs in browsers without a
build step.

### Module layout moved

| v1                          | v2                        |
| --------------------------- | ------------------------- |
| `ventojs/src/…`             | `ventojs/core/…`          |
| loaders inside `src/`       | top-level `loaders/`      |
| `bare.ts`                   | removed                   |
| error formatting ad hoc     | `core/errors.js` (`printError`) |

Grep imports for `/src/` and rewrite to `/core/`; move loader imports to
`/loaders/`.

### Sync APIs removed

- `runStringSync()` was removed — everything returns promises now.
  ```diff
  - const out = env.runStringSync(tpl, data);
  + const { content } = await env.runString(tpl, data);
  ```
- If you relied on sync rendering, restructure call sites as async (works in
  Express/Hono handlers, SSG build steps, etc.).

### Options removed

- `useWith` was removed. Data is exposed via the data object (`it`) plus
  `autoDataVarname` (default `true`, so bare `{{ title }}` still resolves).
  Explicit prefixing: `{{ it.title }}`.

### Custom plugin/tag authors

Tag function signature changed:

```diff
- function myTag(env, code, output, tokens) { … }
+ function myTag(env, token, output, tokens) {
+   const [, code, position] = token;
+ }
```

`compileTokens` now takes the closing tag as its third argument and **throws**
when missing:

```diff
- env.compileTokens(tokens, tmpOutput, ["/mytag"]);
- if (tokens.length && (tokens[0][0] !== "tag" || tokens[0][1] !== "/mytag")) {
-   throw new Error("missing closing tag");
- }
+ env.compileTokens(tokens, tmpOutput, "/mytag");
```

Register all built-in tags with one call instead of listing them:

```js
import mod from "ventojs/plugins/mod.js"; // Deno: "vento/plugins/mod.ts"
env.use(mod());
```

### Syntax highlighting adapters

Prism / Highlight.js language name renamed `vento` → `vto`. Update fenced code
blocks and highlight registration.

### Not actually version-related (check before "migrating")

`{% %}` delimiters were **never supported**, in any version — templates using
them always printed them literally. Rewrite as `{{ if }}…{{ /if }}` style.

## New features by version (adopt after upgrading)

### 2.1+
- `strict: true` option — throws on undefined variables (debugging aid).

### 2.2+
- Destructuring in `set`: `{{ set { id, name: user } = row }}`,
  `{{ set [a, b, ...rest] = list }}` (no default values though).
- `$` allowed in variable names.

### 2.3+
- `default` tag for fallbacks/slots: `{{ default header = "<h1>Hi</h1>" }}`,
  block form too.
- Direct-data includes/layouts: `{{ include "card.vto" cardData }}` and
  `{{ include "card.vto" { title } }}` (still no `with` keyword!).
- Built-in `empty` filter (falsy / whitespace-only string / empty array).

### 2.4+
- Negated filters: `{{ if tags |> !empty }}`.
- `empty` also matches empty plain objects (`{} |> empty` → true).

## Migration checklist

1. Bump dependency, then grep code for removed APIs: `runStringSync`, `useWith`,
   `/src/`, `bare.ts`.
2. Grep templates for `{%` — none are valid; convert to `{{ }}` logic tags.
3. Re-run custom plugins against the new tag/compileTokens signatures.
4. Render every template once in CI (compile errors surface only on render);
   format failures with `printError(error)` from `core/errors.js`.
5. Clear caches after deploys during rollout: `env.cache.clear()`.
