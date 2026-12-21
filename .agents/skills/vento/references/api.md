# Vento API reference

Companion reference for `SKILL.md` — the complete engine API and tag
reference, verified against the Vento 2.x source
(https://github.com/ventojs/vento). Load this file when you need exact
signatures, defaults, or edge-case behavior.

## Installation & entry points

```js
import vento from "ventojs";                                  // npm (Node/Deno/Bun)
import vento from "https://cdn.jsdelivr.net/gh/ventojs/vento@2.4.0/mod.ts"; // Deno HTTP
import vento from "https://cdn.jsdelivr.net/npm/ventojs@2.4.0/web.js";      // browser
```

The CDN examples pin 2.4.0 — use the version your project actually runs.

## Options

```js
const env = vento({
  includes: "./templates",   // string path OR a custom Loader instance
  dataVarname: "it",         // name of the data object inside templates
  autoescape: false,         // escape printed values; trusted HTML via |> safe
  autoDataVarname: true,     // bare {{ title }} resolves to it.title
  strict: false,             // true → ReferenceError on undefined variables
  maxRenderConcurrency: 10_000, // guard against infinite include/layout nesting
});
```

| Option | Default | Notes |
| --- | --- | --- |
| `includes` | current working dir | Root for bare names. Relative paths (`"./c.vto"`) resolve against the *current template's* directory. With the default FileLoader, paths starting with `/` are also resolved under `includes`, so use `includes: "/"` when rendering arbitrary absolute filesystem paths. An object value is used as a `Loader` directly. |
| `dataVarname` | `"it"` | Also the parameter name of compiled functions. |
| `autoescape` | `false` | When on, every printed expression is escaped unless piped through `\|> safe`. |
| `autoDataVarname` | `true` | With `false`, only `{{ it.x }}` works and unknown identifiers throw. |
| `strict` | `false` | Intended for tests/debugging; different performance profile. |
| `maxRenderConcurrency` | `10_000` | Throws "Too many templates are running simultaneously" when exceeded (usually infinite recursion). |

## Environment methods

```ts
interface TemplateResult { content: string; [key: string]: unknown }
```

- **`env.run(file, data?)`** → loads + renders a file (cached compile).
- **`env.load(file)`** → returns a callable `Template`: `(data?) => Promise<TemplateResult>`.
  The function also exposes `.path`, `.source`, `.code` (compiled JS) and `.defaults`.
- **`env.compile(source, path?, defaults?)`** → sync compile of a string to a `Template`.
- **`env.runString(source, data?, file?)`** → render inline source; passing `file`
  caches it under that key (include resolution still follows loader/cwd rules).
- **`env.cache.clear()`** → drop compiled templates (dev reload).
- **`env.use(plugin)`** → register a plugin (see end of file).
- **`env.filters`**, **`env.tags`**, **`env.tokenPreprocessors`**, **`env.utils`** → extension points.

Exported variables become properties of the result:
```js
const r = await env.run("page.vto"); // r.content, plus any {{ export x }} as r.x
```

Error display: `printError(error)` / `printError(error, "colors")` from
`ventojs/core/errors.js`.

## Loaders

```ts
interface Loader {
  load(file: string): Promise<{ source: string } | PrecompiledTemplate>;
  resolve(from: string, file: string): string;
}
```

Built-ins (`ventojs/loaders/*.js`):
- **FileLoader** (default for string `includes`) — Node-like runtimes.
- **MemoryLoader**(`{ "/path.vto": "source" }`) — testing, in-memory.
- **UrlLoader**(rootURL) — browser via `fetch`.
- **FileSystemLoader**(directoryHandle) — browser File System API.
- **ModuleLoader**(rootURL, extension = ".js") — loads **precompiled templates**
  from ES modules whose default export is `(env) => Template`.

Resolution rules (FileLoader): `"./x.vto"` joins against the including file's
directory; other paths (including `/abs/...`) are joined under `includes`. This
means rendering an arbitrary absolute template path with the default FileLoader
requires `includes: "/"` (or a custom loader). For normal app templates, set
`includes` to the templates directory and call `env.run("page.vto", data)`.

## Complete tag reference

### Printing / expressions

Everything between `{{ … }}` is JavaScript. `await` is allowed anywhere.

```vto
{{ user.name }}
{{ (a + b).toUpperCase() }}
{{ await getUser(34) }}
```

Unknown tags are treated as expressions and printed (`?? ""`).

### if / else / else if

```vto
{{ if cond }}A{{ else if other }}B{{ else }}C{{ /if }}
```

### for

```vto
{{ for item of collection }}…{{ /for }}
{{ for key, value of objectOrArray }}…{{ /for }}   {{# two vars = entries/index first #}}
{{ for await item of asyncIterable }}…{{ /for }}
{{ break }} / {{ continue }}
```

- Two-variable form yields `[key, value]` for objects and `[index, item]` for arrays.
- Destructuring: `{{ for [a, b] of pairs }}`, `{{ for { id } of rows }}`.
- Type casting before iterating: integers → `1..n`; strings → chars;
  `null`/`undefined` → empty array; plain objects → values (or entries);
  functions → called first, their return value iterated.
- Pipes run before iteration: `{{ for n of list |> filter(n => n % 2) }}`.

### set

```vto
{{ set name = value |> pipe }}
{{ set { id, name: username } = row }}        {{# destructuring OK #}}
{{ set [one, two, ...rest] = arr }}
{{ set name }}captured block{{ /set }}
{{ set name |> pipe }}captured block{{ /set }}
```

No default values in destructuring patterns. Variables created by `set` are
global (visible inside includes) and reassignable.

### include

```vto
{{ include "card.vto" }}                 {{# from includes root #}}
{{ include "./partials/card.vto" }}      {{# relative to current file #}}
{{ include `${name}.vto` }}              {{# dynamic #}}
{{ include "./card.vto" { title, size } }}   {{# extra data object #}}
{{ include "./card.vto" cardData }}          {{# direct variable (2.3+) #}}
{{ include "./md.vto" |> md }}               {{# pipe output #}}
```

Included templates inherit all parent data; extra data overrides per-subtree.
There is **no `with` keyword**.

### layout / slot / default

```vto
{{ layout "./base.vto" { title: "Home" } }}
  body content                       → base's {{ content }}
  {{ slot head }}…{{ /slot }}        → base's {{ head }}
{{ /layout }}                         {{# optional — auto-closed at EOF #}}
```

Same-name slots concatenate; unslotted content goes to `content`; a
`{{ slot content }}` captures/pipes that main content; pipes apply per-slot
(`{{ slot header |> trim }}`). Extra data after the filename merges over
inherited data.

> `{{ default var = fallback }}` / block form assigns only for
> `undefined`/`null`.

### function

```vto
{{ function hello(name = "world") }}Hello, {{ name }}!{{ /function }}
{{ async function load(id) }}{{ await fetchUser(id) }}{{ /function }}
```

Functions close over the whole template scope (not just arguments).

### export / import

```vto
{{ export version = "2.0" }}              {{# inline; also usable locally #}}
{{ export blurb }}text captured{{ /export }}
{{ export function card(item) }}…{{ /export }}   {{# NOTE: closes with /export #}}
{{ export { a, b as c } }}                {{# re-export existing vars #}}

{{ import { card } from "./cards.vto" }}
{{ import { card as renderCard } from "./cards.vto" }}
{{ import cards from "./cards.vto" }}     {{# namespace → cards.card(...) #}}
```

Plain (non-exported) `function`s are not importable; importing a missing name
is silently `undefined`. Namespace-importing a file without exports gives its
render result object, not an exports bag.

### echo

```vto
{{ echo }}literal {{ notEvaluated }} text{{ /echo }}
{{ echo |> md }}markdown block{{ /echo }}
{{ echo "inline text" }}                  == printing the literal
```

### Raw JavaScript & comments & trimming

```vto
{{> const total = items.length }}         {{# statement, no output #}}
{{# comment #}}   {{#- with trims -#}}
{{- expr -}}      {{# `-` trims adjacent whitespace #}}
```

## Pipes & filters

Resolution order for each `x \|> name(args)` step:

1. **Filter** registered in `env.filters` (wins over globals),
2. **Global function** (`JSON.stringify`, `fetch`, …),
3. **Prototype method** of the value (`toUpperCase`, `join`, …).

Modifiers: `await` (`\|> await fetch`), negation (`\|> !empty`, 2.4+),
arguments in parens. Built-in filters:

| Filter | Behavior |
| --- | --- |
| `escape` | HTML-entity encode. Auto-applied when `autoescape: true`. |
| `unescape` | Reverse of escape. |
| `safe` | Marks value trusted (no-op transform; suppresses autoescape). |
| `empty` | True for `undefined`/`null`, JS-falsy values, whitespace-only strings, `[]`, `{}` (objects since 2.4). Use `\|> !empty` to negate. |

Custom filters get context via `this` and may be async (auto-awaited):

```js
env.filters.shout = function (text) { return String(text).toUpperCase() + "!"; };
// usage: {{ name |> shout }}
// inside a filter: this.data → template data, this.env → Environment
env.filters.fetchJson = async (url) => await (await fetch(url)).json();
```

## Reserved words & internals

Do not use as bare variable names: JS reserved words plus `async`, `of`,
`undefined`, `let`, `yield`, and all `globalThis` property names (`name`,
`location`, `top`, `self`, … — note `name` is explicitly whitelisted because
templates use it heavily). Internal variables are prefixed `__`
(`__env`, `__exports`, `__pos`, `__template`, `__tmpN`, `__slots`).

## Plugin authoring

```ts
type Tag = (env, token: [type, code, position], output: string, tokens: Token[]) => string | undefined;
type TokenPreprocessor = (env, tokens: Token[], path?: string) => Token[] | void;
```

- A tag returns compiled JS or `undefined` to let the next handler try.
- Consume child tokens up to a closer with
  `env.compileTokens(tokens, outputVar?, closeTag?, closeTagOptional?)`
  (throws `Missing closing tag` unless optional).
- Apply trailing pipes with `env.compileFilters(tokens, expression, autoescape?)`.
- Register: `env.use((env) => { env.tags.push(myTag); })` — see
  `ventojs/plugins/mod.js` for the full built-in set (if, for, js, include,
  set, default, layout, function, import, export, echo, escape, unescape,
  trim, empty). `autoTrim()` is opt-in whitespace cleanup.
