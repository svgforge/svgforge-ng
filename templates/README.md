# Templates

Every output byte comes from a [Vento](https://vento.js.org) template in this
directory. Code computes data (layout, dimensions, ids); templates render
markup.

The full guide — which template renders what, partial overrides, path
resolution, data tables, and a branded example — is in
[`docs/templating.md`](../docs/templating.md).

## Files

```text
templates/
  example.vto                  # default example page: layout + figure loop
  example/
    layout.vto                 # base HTML document (head slot + content slot)
    header.vto                 # header component (export function)
    figcaption.vto             # figcaption component (export function)
    footer.vto                 # footer component (export function)
    preview.css                # preview styles (included by layout)
    preview.js                 # preview behavior (included by layout)
    stylesheet.css.vto         # dims stylesheet (shared by all modes)
  figures/<mode>.vto           # per-shape figure partial
  sprites/<mode>.vto           # sprite SVG template
```

Override only the template files you need in your project; unset keys and modes fall back to these
files. Copy the tree only when you want to edit several files or use its
partials as a starting point:

```sh
cp -r node_modules/@svgforge/svgforge-ng/templates ./templates
```
Add anything you can imagine, e.g. color or size switches! :)
