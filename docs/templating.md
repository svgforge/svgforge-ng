# Templating

Every output byte comes from a [Vento](https://vento.js.org) template,
a Twig-like template engine you may know from PHP or Python projects.
The package ships defaults in `templates/`; override only the files you need, per
mode.

## Which template renders what

| Config key   | Default                      | Rendered                         | Receives    |
| ------------ | ---------------------------- | -------------------------------- | ----------- |
| `sprite`     | `sprites/<mode>.vto`         | once per mode                    | sprite data |
| `stylesheet` | `example/stylesheet.css.vto` | once per mode                    | dims data   |
| `example`    | `example.vto`                | once per mode                    | page data   |
| `figure`     | `figures/<mode>.vto`         | once per shape, from the example | shape data  |

`templates` is a config object of four per-mode maps:

```json
"templates": {
  "example": { "symbol": "./theme/parts/overview.vto" },
  "figure": { "symbol": "./theme/parts/icon-card.vto" }
}
```

- Unset keys and unset modes fall back to the shipped files.
- Overrides apply to the named mode only (`symbol` here); `defs`, `stack`,
  and `view` keep their defaults.
- Per-mode templates live in the config file.

## Paths and includes

| Path form                     | Resolves against                      |
| ----------------------------- | ------------------------------------- |
| `./theme/parts/overview.vto`  | working directory (like config paths) |
| `./partial.vto` in a template | the including template's directory    |
| `partial.vto` in a template   | working directory                     |
| `/abs/path.vto`               | as-is                                 |

The pipeline passes `figure` to the example shell as an absolute path.

## Vento

- Vento uses `{{ … }}` for tags, expressions, and comments (`{{# … #}}`). If
  you come from Twig/Jinja: `{% … %}` is not Vento syntax.
- Autoescape is on. Use `|> safe` for markup you built yourself:
  `{{ shape.innerSvg |> safe }}`.
- Attribute values are escaped by Vento: `attrs` is a `[name, value]` array,
  render it with
  `{{ for [name, value] of s.attrs }} {{ name }}="{{ value }}"{{ /for }}`.
- Layouts, slots, includes, imports, and pipes work as documented by Vento.

## Data

### Sprite

| Key               | Value                                                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `shapes`          | `{ id, viewBox, attrs, width, height, inner, x? }[]` (`attrs` is `[name, value][]`; `inner` is raw SVG; `x` is a view-strip offset string) |
| `width`, `height` | sprite dimensions (stack/view)                                                                                                             |

### Stylesheet

| Key      | Value                                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `shapes` | `{ id, width, height, cssId, pseudoClass }[]` — `cssId` is the base id, `pseudoClass` is `:state` or empty |

### Example page

| Key          | Value                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------- |
| `title`      | `"<mode> sprite preview"`                                                                |
| `shapes`     | `{ id, viewBox, width, height, innerSvg, cssId, pseudoClass }[]` (`innerSvg` is raw SVG) |
| `mode`       | mode name                                                                                |
| `spriteFile` | sprite URL relative to the HTML file                                                     |
| `cssFile`    | stylesheet URL relative to the HTML file                                                 |
| `figure`     | absolute path of the figure template (include it)                                        |
| `date`       | build date (`toUTCString`)                                                               |
| `variables`  | every config `variables` key, merged into the data                                       |

### Figure

| Key          | Value                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------- |
| `shape`      | one shape object (`id`, `viewBox`, `width`, `height`, `innerSvg`, `cssId`, `pseudoClass`) |
| `spriteFile` | sprite URL relative to the HTML file                                                      |
| `mode`       | mode name                                                                                 |
| `cssFile`    | stylesheet URL relative to the HTML file                                                  |

## Example: branded icon overview

A WordPress theme wants its own header and icon cards, but no custom sprite
markup. Override only `example` and `figure` for `symbol`:

```json
{
  "dest": "dist/icons",
  "templates": {
    "example": { "symbol": "./theme/parts/overview.vto" },
    "figure": { "symbol": "./theme/parts/icon-card.vto" }
  },
  "variables": { "brand": "ACME", "home": "https://example.com" },
  "mode": { "symbol": { "sprite": "icons.svg", "example": "icons.html" } }
}
```

```vto
{{# theme/parts/overview.vto #}}
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>{{ brand }} icons</title>
    {{ if cssFile }}<link rel="stylesheet" href="{{ cssFile }}">{{ /if }}
  </head>
  <body>
    <header><a href="{{ home }}">{{ brand }}</a> — icon overview</header>
    <ul class="icon-grid">
      {{ for shape of shapes }}
        {{ include figure { ...shape, shape, spriteFile, mode, cssFile } }}
      {{ /for }}
    </ul>
  </body>
</html>
```

```vto
{{# theme/parts/icon-card.vto #}}
<li class="icon-card" data-icon="{{ shape.id }}">
  <svg width="{{ shape.width }}" height="{{ shape.height }}" aria-hidden="true">
    <use href="{{ spriteFile }}#{{ shape.id }}"></use>
  </svg>
  <span>{{ shape.id }}</span>
</li>
```

```sh
npx svgforge-ng --config theme/icons.json --variables theme/vars.json assets/icons
```

`variables` can also live in the config; `--variables` merges a JSON file.
The default `sprite` and `stylesheet` templates stay in use, so the branded
page and the dims CSS still match.

## Shipped files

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

Copy the tree only when you want to edit several files or use its partials as
a starting point:

```sh
cp -r node_modules/@svgforge/svgforge-ng/templates ./templates
```

## Artifacts

`mode.<mode>.sprite` names the sprite; the stylesheet is `<sprite>.css` and
the example `<sprite>.html`. `example: false` skips the example page.
