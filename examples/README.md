# Examples

Each folder is a runnable plugin example using only the public API, imported
by package name (`@svgforge/svgforge-ng`, `@svgforge/svgforge-ng/advanced`) —
exactly the imports a consumer would write. Node resolves them through the
package's own `exports` field (self-reference), so no `node_modules` entry is
needed.

Build first (`pnpm build` in the repo root), then run `node example.ts`
inside the folder (Node >= 22 strips types, no compile step needed).

- `prefix-ids`: prefixes every shape id via the `shape:loaded` hook.
- `custom-manifest`: renders a custom Vento template (`manifest.vto`) into a
  brand-new `icons.json` artifact via the `sprite:rendered` hook — the pattern
  for output formats the pipeline itself doesn't know (custom JSON, icon maps,
  TypeScript declarations, …). Edit the template, re-run, done.
- `spriter`: the incremental workflow — `new Spriter(config)`, one `add()`
  per glob match, inspect with `shapes()`, then `compile()`.
