---
name: vento
description: Use when writing, editing, or reviewing VentoJS templates (.vto files), or integrating/configuring the Vento engine in JS/TS/Node/Deno code. Covers syntax, template data flow, env.run/includes, and common integration anti-patterns. Vento looks like Twig/Jinja/Nunjucks but differs critically — only {{ }} delimiters exist ({% %} does NOT work), no macro tag (use function/import/export), no `with` on include/layout, pipes use |>, and autoescaping is OFF by default.
metadata:
  version: "0.8.0"
  tested_ventojs: "2.4.0-2.4.2"
---

# Vento (.vto templates)

VentoJS (https://vento.js.org) is an async-friendly JavaScript template engine.
Everything inside tags is **real JavaScript**, evaluated at runtime.

> Full engine API (options, loaders, filters, plugin hooks, edge cases):
> load `references/api.md` when you need exact signatures beyond this file.

## The #1 rule: there are NO `{% %}` tags

Vento uses `{{ ... }}` for **everything** — logic AND output. There is no
distinction between tags and printing.

```vto
{{ if user }}          ← NOT {% if %}
  <h1>{{ user.name }}</h1>
{{ /if }}              ← NOT {% endif %}
```

`{% if %}`, `{% for %}`, `{% endif %}` … are **not recognized**: they are output
literally as text. Never emit `{% %}` or `%}` in .vto files. Closing tags are
always slash form inside `{{ }}`: `{{ /if }}`, `{{ /for }}`, `{{ /set }}`.

## Quick Twig/Nunjucks → Vento translation

| You might write (Twig)   | Vento requires                          |
| ------------------------ | --------------------------------------- |
| `{% if x %}…{% endif %}` | `{{ if x }}…{{ /if }}`                  |
| `{% for v in list %}`    | `{{ for v of list }}…{{ /for }}`        |
| `{% else %}`             | `{{ else }}`; elif = `{{ else if x }}`  |
| `{% set x = v %}`        | `{{ set x = v }}`                       |
| `{% macro m(a) %}`       | `{{ function m(a) }}` (no `macro` tag)  |
| `{% include 'x' with {a} %}` | `{{ include "x.vto" { a } }}` (NO `with`) |
| `{% import 'x' as m %}`  | `{{ import { fn } from "./x.vto" }}`    |
| `{% block %}`            | slots via `{{ layout }}` + `{{ slot }}` |
| `{% raw %}`              | `{{ echo }}…{{ /echo }}`                |
| `{# comment #}`          | `{{# comment #}}`                       |
| `\| filter`              | `\|>` pipe operator                     |
| `loop.index`             | `{{ for i, v of list }}` (i = index)    |

## Tags

### Output & expressions

```vto
{{ name }}
{{ (name + " " + surname).toUpperCase() }}
{{ name || "Unknown" }}
{{ await getUser(34) }}          ← await works everywhere
```

### if / else / else if

```vto
{{ if !user }}
  No user found!
{{ else if !user.name }}
  User has no name
{{ else }}
  Hello, {{ user.name }}
{{ /if }}
```

### for

Value-first single var, or index/key first when using two vars:

```vto
{{ for item of items }}…{{ /for }}

{{ for key, value of { a: 1 } }}   ← objects yield [key, value]
  {{ key }}={{ value }}
{{ /for }}
{{ for i, item of ["a", "b"] }}    ← arrays yield [index, item]
  {{ i }}: {{ item }}
{{ /for }}
```

- Any JS expression is allowed as collection: `{{ for odd of [1,2,3].filter(n => n % 2) }}`
- Async iteration: `{{ for await item of getStream() }}`
- Type casting: numbers iterate `1..n`, strings per-character, `null`/`undefined` iterate as empty array (no error)
- Pipes on the collection: `{{ for n of [1,2,3] |> filter(n => n % 2 === 0) }}`
- Loop control: `{{ break }}` and `{{ continue }}`

### set

```vto
{{ set message = "Hello!" |> toUpperCase }}
{{ set { id, name: username } = { id: 23, name: "Laura" } }}  ← destructuring OK
{{ set [one, two, ...other] = [1, 2, 3] }}
```

Block mode captures content into the variable:

```vto
{{ set message |> toUpperCase }}
  Hello, world!
{{ /set }}
```

Note: default values in destructuring (`{ name = "x" } = {}`) are NOT supported.
Prefer `set` over `{{> const x = … }}`: it's global (visible in includes),
supports pipes, and allows reassignment.

### include

```vto
{{ include "header.vto" }}                 ← resolved from `includes` dir
{{ include "./partials/card.vto" }}        ← relative to current template
{{ include `${name}.vto` }}                ← dynamic filename
{{ include "./card.vto" { title } }}       ← extra data (object literal)
{{ include "./card.vto" cardData }}        ← extra data (variable) — no `with`!
{{ include "./x.vto" |> md }}              ← pipe the rendered output
```

The included template inherits all parent data; extra data overrides it.
There is **no `with` keyword** — `{{ include "./x.vto" with { a: 1 } }}` throws
`missing ) after argument list`.

### layout (template inheritance) + slot

```vto
{{ layout "./base.vto" { title: "Home" } }}
  <h1>Hello</h1>
  {{ slot head }}<script src="app.js"></script>{{ /slot }}
{{ /layout }}
```

In `base.vto`, unslotted content arrives as `{{ content }}`, slots as their
name (`{{ head }}`). Same-name slots concatenate; a `{{ slot content }}` in the
caller captures the otherwise-unslotted body (useful for piping just that
part). The closing `{{ /layout }}` is optional (auto-closed at EOF).
Pipes apply to slotted/unslotted content: `{{ slot header |> toUpperCase }}`.

### default

Assigns a value only if the variable is `undefined`/`null` (typically used in
the layout target file for optional slots):

```vto
{{ default header = "<h1>Fallback</h1>" }}     ← inline
{{ default header }}                            ← block
<h1>No header defined</h1>
{{ /default }}
{{ header }}                                    ← default only assigns
```

`default` only assigns the variable — without printing it, the slot and the
fallback never reach the page.

### function (replaces macros)

Functions close over template scope and can be async:

```vto
{{ function hello(name = "world") }}
  Hello, {{ name }}!
{{ /function }}

{{ hello() }}
{{ async function fetchUser(id) }}…{{ await … }}{{ /function }}
```

### import / export (ESM-style module system)

Export variables, blocks, or functions from a template:

```vto
{{ export message = "Hello!" }}                ← also usable locally
{{ export message }}Block{{ /export }}
{{ export function renderCard(card) }}…{{ /export }}
```

Import them elsewhere:

```vto
{{ import { renderCard } from "./cards.vto" }}  ← named imports
{{ import cards from "./cards.vto" }}           ← whole namespace
{{ cards.renderCard(item) }}
```

A plain `function` in the source file is NOT exported — you must write
`export function`. This is the idiomatic replacement for macros/includes-with-params:
build small component files and `import` them.

### echo (raw passthrough)

Disables tag processing inside, or applies pipes to a literal block:

```vto
{{ echo }}Use {{ name }} literally{{ /echo }}
{{ echo |> md }}## Title{{ /echo }}
{{ echo "Hi" }}                                ← inline == plain printing
```

### Raw JS

```vto
{{> console.log("debug:", it) }}               ← statement, prints nothing
```

### Comments & whitespace control

```vto
{{# ignored #}}
{{- "no space before" -}}                      ← `-` trims adjacent whitespace
```

## Pipes (`|>`), NOT Twig filters

Pipe target resolution order: registered **filter** → **global function** →
**prototype method** of the value.

```vto
{{ title |> toUpperCase }}                     ← String.prototype method
{{ obj |> JSON.stringify(null, 2) }}           ← global function w/ args
{{ html |> escape }}                           ← filter
{{ url |> await fetch |> await json }}         ← async chaining
{{ tags |> !empty }}                           ← negated filter (v2.4+)
```

Built-in filters: `escape`, `unescape`, `empty` (falsy / whitespace-only /
empty array / empty object → true), `safe`. Register custom ones in JS:
`env.filters.shout = (s) => s.toUpperCase()`.

## Autoescaping is OFF by default

`{{ html }}` outputs raw HTML. Escape explicitly with `|> escape`, or enable
globally with `{ autoescape: true }` and mark trusted HTML with `|> safe`.

## Engine configuration (JS side)

```js
import vento from "ventojs";                    // npm i ventojs (or Deno HTTP import)

const env = vento({
  dataVarname: "it",        // name of the data object in templates
  autoDataVarname: true,    // true: {{ title }} resolves to it.title automatically
  includes: "./templates",  // dir for bare-path includes/layout/import resolution
  autoescape: false,
  strict: false,            // true: ReferenceError on undefined vars (debugging)
});

const result = await env.run("page.vto", { title: "Hi" });  // result.content
await env.runString("{{ x }}", { x: 1 });                   // inline source only
env.cache.clear();                                          // dev reload
```

## App integration pattern (Node/TS)

Keep Vento usage minimal. The template engine already does rendering; TS/JS should
only create the environment, load data, and call `env.run`.

```js
import { resolve } from "node:path";
import vento from "ventojs";

const env = vento({ includes: "/", autoescape: true });

export async function renderPage(file, data) {
  const { content } = await env.run(resolve(file), data);
  return content;
}
```

Rules:
- **TS/JS owns data and entry point.** `.vto` owns markup, loops, conditions,
  includes/layouts, slots, and small presentation shaping.
- **Use `env.run(file, data)` for file templates.** Do not `readFile` +
  `runString` for normal filesystem templates.
- **No custom loader for normal filesystem rendering.** Vento's file loader
  resolves relative includes/layouts/imports from the current template. With the
  default FileLoader, non-relative paths are resolved under `includes`; set
  `includes` to your templates root for bare names, or `includes: "/"` when
  rendering arbitrary absolute template paths. Prefer relative paths inside
  templates (`./partial.vto`) so they stay portable.
- **Do not precompute template-display fields in TS** when the template can do
  it. Pass domain data and shape it in `.vto` with `{{ for }}`, `{{ set }}`,
  expressions, destructuring, and normal JS methods.
- **No wrapper layers** like `renderVentoFile`, `loadTemplates`,
  `resolveTemplate`, virtual template registries, or giant data-mapping helpers
  unless they solve a real cross-cutting concern. If a wrapper exists, keep it
  thin (env + `env.run`).
- **Do not register helper names that conflict with Vento built-ins.** `escape`
  is a built-in filter; with `autoescape: true` use `|> safe` for trusted HTML.
- **Consult Vento docs before inventing integration code.** If a solution needs a
  loader patch, path hack, or TS-side template compiler, re-check the Vento API
  first.

## Data model

- Data lives under `it` (`{{ it.title }}`); with `autoDataVarname: true` (default)
  bare names resolve too: `{{ title }}`.
- Includes/layouts inherit parent data (parent → child, never child → parent).
- Extra include/layout data merges over parent data for that subtree only.
- Avoid variables starting with `__` (reserved internals: `__env`, `__exports`, …).

## Integration anti-patterns

These are common mistakes when integrating Vento into JS/TS apps:

| Anti-pattern | Do instead |
| --- | --- |
| `readFile` + `env.runString(src, data, path)` for normal templates | `env.run(path, data)` |
| Custom `FileLoader` subclass to "fix" absolute path resolution | `vento({ includes: "/" })` or a proper templates root; let Vento resolve |
| Pre-mapping domain objects in TS into template-only display fields (derived ids, flags, formatted labels, first/last markers) | Pass domain data; compute display fields in `.vto` with `{{ set }}`, `{{ for }}`, and JS expressions |
| Building TS wrapper APIs: `renderVentoFile`, `loadTemplates`, `resolveTemplate`, virtual template registries | Keep integration to env creation + `env.run`; add wrappers only for real cross-cutting concerns |
| Registering `escape`/other built-in filter names as custom helpers/data values | Use Vento built-ins: `|> escape`, `|> safe`, `autoescape` |
| Putting loops/conditionals in TS that produce HTML/template data structures | Use Vento `{{ for }}`, `{{ if }}`, `{{ layout }}`, `{{ include }}` |

Example — do presentation shaping in the template, not TS:

```vto
{{ for item of items }}
  {{ set [name, variant] = item.id.split(":") }}
  <li class="{{ name }}{{ if variant }} is-{{ variant }}{{ /if }}">
    {{ item.label }}
  </li>
{{ /for }}
```

## Lint templates with check-templates.js

Run the bundled linter after creating or editing `.vto` files
(`scripts/check-templates.js` lives in this skill's directory):

```bash
node <skill-dir>/scripts/check-templates.js [files-or-dirs…]   # no args = scan cwd recursively
```

It statically detects: `{% %}` delimiters (E001), `with {…}` on include/layout
(E002), `macro` tags (E003), `endif`/`elif` closers (E004), `for … in` (E005),
unbalanced blocks (E006), slots outside layouts (E008), unterminated/stray
delimiters (E009/E010), Twig filters like `| upper` (W102) and `loop.index`
(W103). If the `ventojs` package is
resolvable from the scanned project, every file is additionally compiled by
the real engine (C001). Exit code 1 when errors were found; use `--no-smoke`
to skip the compile pass.
