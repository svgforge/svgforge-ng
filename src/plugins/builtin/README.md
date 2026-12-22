# Built-in plugins

Plugins that ship with svgforge and run before user plugins. Toggle by name
via the `plugins` config key (`false` disables, an object is that plugin's
settings namespace). Full reference: [docs/plugins.md](../../docs/plugins.md).

| Name       | Default | Does                                                                                                                                                                              |
| ---------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aria`     | on      | container ARIA defaults: `aria-hidden="true" focusable="false"` on every sprite root, `aria-hidden="true"` on example figures; tags with their own `role`/`aria-*` stay untouched |
| `manifest` | on      | writes `manifest.json` (id, viewBox, size per shape), file name via `plugins.manifest.file`                                                                                       |
| `sort`     | on      | sorts shapes by id for deterministic output                                                                                                                                       |
| `title`    | on      | prepends `<title>` with the shape id when missing                                                                                                                                 |
| `contain`  | off     | fits every shape onto one canvas with one uniform scale, centered; canvas via `plugins.contain.size` (number or `{ width, height }`), default the bounding size of all shapes     |
| `resvg`    | off     | measures missing/unparseable dimensions with `@resvg/resvg-js` (install it, then `plugins: { resvg: true }`)                                                                      |
| `types`    | off     | writes `icons.d.ts` with the union of shape ids (`IconId`), file name via `plugins.types.file`                                                                                    |
