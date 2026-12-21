---
name: vento-debugging
description: Use when a .vto template renders wrong output, throws cryptic errors ("missing ) after argument list", "Missing closing tag", "is not a function", "Invalid regular expression"), prints tags literally ({% %} or {{ }} in the page), includes fail with ENOENT, renders don't change after edits, or variables are unexpectedly empty/undefined in VentoJS. Diagnoses root causes (usually Twig syntax leaking into Vento) and shows how to debug Vento templates.
metadata:
  version: "0.8.0"
  tested_ventojs: "2.4.0-2.4.2"
---

# Debugging Vento templates

VentoJS (https://vento.js.org) compiles templates to JS functions. Most bugs are
one of: Twig/Nunjucks syntax pasted into Vento, path resolution, silent
undefined variables, or the compile cache. All error messages below are real.

## Symptom → cause

### Output contains `{% if %}` / `{% endif %}` literally

Vento has **no `{% %}` delimiters**. They pass through as plain text (the inner
`{{ }}` may still be processed). Rewrite every logic tag with `{{ }}` and slash
closings: `{{ if x }}…{{ else }}…{{ /if }}`, `{{ for x of xs }}…{{ /for }}`.

### `SyntaxError: missing ) after argument list`

You wrote `include`/`layout` with Twig's `with`:

```vto
{{ include "./card.vto" with { title } }}   ← INVALID
```

Data is appended directly — no keyword, no `=`:

```vto
{{ include "./card.vto" { title } }}
{{ include "./card.vto" cardData }}         ← bare variable also works
```

### `Missing closing tag ("/if" tag is expected)` (or `/for`, `/set`, …)

A block was opened but never closed. Note closings are `{{ /if }}` style —
`{% endif %}` doesn't count. `{{ layout }}` is the exception: its closing tag is
optional (auto-closes at end of file).

### `Invalid regular expression: missing /`

A stray closing tag without an opener compiles to a bare `/` expression, e.g.
`{{ /for }}` outside a loop (often left over after deleting a block). Remove it
or restore the opening tag.

### `__slots is not defined`

`{{ slot name }}` was used outside a `{{ layout }}` block. Slots only exist
within the body of a layout tag.

### Variable renders as nothing (no error)

Default mode auto-initializes unknown variables to `undefined` and prints the
empty string. Typical causes:
- Typo in the name, or you're inside an `include` whose extra data didn't include it
- You imported a name the source never exported — importing a missing export is
  **silent**: `{{ import { nope } from "./f.vto" }}` yields `undefined`. Check
  the source declares `{{ export function f() }}` / `{{ export x = … }}`.
- Frontmatter: core Vento does **not** parse YAML front matter — the `---`
  block is printed literally and its keys are not available as data. That's an
  SSG/loader feature (e.g. Lume); either strip frontmatter in a custom loader
  or pass the values as data.

Enable strict mode while debugging to turn these into hard errors:
`vento({ strict: true })` → `ReferenceError: title is not defined`.

### `<name> is not a function` / `Method "x" is not a function of <type> variable`

- Calling an undefined/typo'd helper, or one defined with `{% macro %}` (not a
  Vento tag — use `{{ function name() }}`).
- Filter typo in a pipe: `{{ s |> toUperCase }}` →
  `Method "toUperCase" is not a function of string variable`.
  Pipe targets resolve as: registered filter → global function → prototype
  method of the value.
- `SyntaxError: Unexpected token 'default'`: `default` (like `new`, `class`,
  …) is a reserved word — there is no Twig `\| default(v)` filter. Use the
  `{{ default x = fallback }}` tag or `{{ x || fallback }}`.

### `Error loading template: ENOENT … open 'card.vto'`

Path resolution rules:
- Bare names (`"card.vto"`) resolve against the configured `includes` directory.
- Relative paths (`"./card.vto"`) resolve against the current template's path.
- With `env.runString(...)`, there is no current template — relative imports/
  includes resolve against the process CWD. Prefer writing a temp `.vto` file
  and using `env.run(path)`, or set `includes` appropriately.

### Renders don't change after editing templates

Compiled templates are cached. During development call `env.cache.clear()`.

## Debugging techniques

Dump all data available to the template:

```vto
{{> console.log(it) }}          {{# `it` holds the data scope #}}
<pre>{{ it |> JSON.stringify(null, 2) |> escape }}</pre>
```

Print engine errors readably instead of raw stack traces:

```js
import vento from "ventojs";
import { printError } from "ventojs/core/errors.js";

try {
  await env.run("page.vto");
} catch (error) {
  await printError(error);            // or printError(error, "colors")
}
```

Minimal reproduction pattern (Deno):

```ts
import vento from "ventojs";
const env = vento();
console.log((await env.runString("{{ if x }}yes{{ /if }}", { x: true })).content);
// runString has no filesystem context: keep the test self-contained or use files
```

### ENOENT / wrong path when rendering absolute template paths

With the default FileLoader, non-relative paths are joined under `includes`.
If you call `env.run("/abs/path/page.vto", data)` but `includes` is
`"./templates"`, Vento looks for `./templates/abs/path/page.vto`. Fix by setting
`includes: "/"` for arbitrary absolute paths, or set `includes` to the templates
root and pass paths relative to it. Keep includes/imports inside templates
relative (`./partial.vto`) when possible.

## Integration anti-patterns

If template rendering code is growing complex, check for these smells before
debugging further:

- **Custom FileLoader/path patch** to make normal filesystem rendering work —
  usually `includes` is misconfigured. Use `env.run(file, data)`.
- **`readFile` + `runString`** for normal `.vto` files — loses normal file
  loading semantics; prefer `env.run`.
- **Large TS data-mapping layer** building template-only derived/display fields
  — move presentation shaping into `.vto` with `{{ set }}`, `{{ for }}`, and JS
  expressions.
- **Wrapper stack** (`renderVentoFile/loadTemplates/resolveTemplate/...`) —
  collapse to env creation + `env.run` unless there is a real cross-cutting need.
- **Helper named `escape` passed as data** — conflicts with Vento's built-in
  `escape` filter / autoescaping. Use `|> escape` / `|> safe`.

Checklist when migrating a template from Twig/Jinja/Nunjucks:
1. No `{%` / `%}` anywhere; closings are `{{ /tag }}`.
2. `for` uses `of` and is value-first; two vars = index/key first.
3. Pipes use `|>` and JS method names (`toUpperCase`, not `upper`).
4. No `macro`/`block`/`filter`/`extends` tags — use `function` + `import`/`export`
   and `layout` + `slot`.
5. Autoescape is OFF by default — add `|> escape` where HTML could be injected.
