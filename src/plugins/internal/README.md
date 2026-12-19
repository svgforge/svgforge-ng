# Internal plugins

Plugins that ship with svgforge and run before user plugins. Toggle by name
via the `plugins` config key (`false` disables, an object is that plugin's
settings namespace). Full reference: [docs/plugins.md](../../../docs/plugins.md).

| Name       | Default | Does                                                                                                                                                                              |
| ---------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aria`     | on      | container ARIA defaults: `aria-hidden="true" focusable="false"` on every sprite root, `aria-hidden="true"` on example figures; tags with their own `role`/`aria-*` stay untouched |
| `manifest` | on      | writes `manifest.json` (id, viewBox, size per shape), file name via `plugins.manifest.file`                                                                                       |
| `sort`     | on      | sorts shapes by id for deterministic output                                                                                                                                       |
| `title`    | on      | prepends `<title>` with the shape id when missing                                                                                                                                 |
| `resvg`    | off     | fills missing dimensions by rendering with `@resvg/resvg-js` (install it, then `plugins: { resvg: true }`)                                                                        |
