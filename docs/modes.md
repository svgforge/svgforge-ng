# Sprite modes

All modes hold the same shapes and the same optimized markup; they differ in
_how the sprite is addressed_. Pick by consumption, not by taste:

| Mode     | Sprite is                            | Use it with                                   | Recolor with             | Best for                              |
| -------- | ------------------------------------ | --------------------------------------------- | ------------------------ | ------------------------------------- |
| `symbol` | `<symbol id>` list in a 0×0 root     | inline `<svg><use href="sprite.svg#id">`      | `currentColor`, CSS vars | inline SVG, hover/theme colors        |
| `defs`   | `<defs><g id>` list in a 0×0 root    | inline `<svg><use href="sprite.svg#id">`      | `currentColor`, CSS vars | same as `symbol`, older markup        |
| `stack`  | nested `<svg id>` + `:target` CSS    | `<img>`, CSS `background-image`, `mask-image` | `mask-image`             | one sprite for many `<img>`/CSS icons |
| `view`   | laid-out sheet + `<view id>` regions | `<img>`, CSS `background-image`, `mask-image` | `mask-image`             | fragment URLs, CSS-background icons   |

## Consumption matrix

Checked in Chromium against generated sprites (`currentColor` icon):

|          | `<img src="…svg#id">` | `background-image` | `mask-image` | inline `<use>` | `currentColor`   | custom properties |
| -------- | --------------------- | ------------------ | ------------ | -------------- | ---------------- | ----------------- |
| `symbol` | no (blank)            | no (blank)         | no (blank)   | yes            | yes              | yes               |
| `defs`   | no (blank)            | no (blank)         | no (blank)   | yes            | yes              | yes               |
| `stack`  | yes                   | yes                | yes          | yes (see note) | only via `<use>` | only via `<use>`  |
| `view`   | yes                   | yes                | yes          | no (blank)     | no               | no                |

"no (blank)" means the browser loads the file but paints nothing: `symbol` and
`defs` sprites are definition containers, not pictures.

## symbol

```html
<svg width="24" height="24" aria-hidden="true">
  <use href="sprite.symbol.svg#weather-clear"></use>
</svg>
```

- `<symbol viewBox>` lets the outer `<svg>` size the icon freely.
- `currentColor` and CSS custom properties flow into the referenced markup, so
  one sprite serves light/dark themes.
- Page CSS cannot reach individual nodes inside the `<use>` shadow tree; style
  through inherited properties (`color`, `fill`, variables) instead.
- External `<use>` requires same-origin (CORS headers when the sprite is on a
  CDN); it does not work in `<img>` or as a CSS background.
- Cheapest at scale: one fetch, one shadow clone per instance, no repeated
  document parsing.

## defs

Same usage and properties as `symbol`. The sprite is `<defs><g id="…">` inside
a 0×0 root, without per-shape viewBox — the older svg-sprite format. Keep it
for compatibility with tooling that expects `<g id>`; `symbol` is the better
default for new work.

Because a `<g>` has no viewport, consumers must supply the viewBox themselves
(the example page does):

```html
<svg viewBox="0 0 24 24" width="24" height="24"><use href="sprite.defs.svg#icon"/></svg>
```

## Custom properties

`symbol` and `defs` are the only modes that expose custom properties: the
properties inherit through the `<use>` shadow tree into the referenced shapes.
Author the icon with a fallback, then theme it from the page:

```xml
<!-- weather-clear.svg -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <circle cx="24" cy="24" r="20" fill="var(--icon-fill, currentColor)"/>
  <rect x="30" y="30" width="12" height="12" style="fill: var(--icon-accent, #888)"/>
</svg>
```

```css
.icon {
  width: 24px;
  height: 24px;
}
.theme-dark {
  --icon-fill: #eee;
  --icon-accent: #4af;
}
.icon:hover {
  --icon-fill: #f60;
}
```

```html
<svg class="icon theme-dark" aria-hidden="true">
  <use href="sprite.symbol.svg#weather-clear"></use>
</svg>
```

- The variables may be set on the outer `<svg>`, on any ancestor, or directly
  on the `<use>`; inheritance is what carries them into the shadow tree.
- Fallbacks are not optional in practice: the same icon may also be used in a
  `stack`/`view` sprite, opened standalone, or rendered without the class.
  `var(--icon-fill, currentColor)` keeps working there.
- `currentColor` is enough for single-color icons. Use custom properties for
  multi-color icons (accent, highlight, background) and for named themes.
- Page selectors cannot style nodes inside the shadow tree (`.icon circle`
  does nothing); only inherited properties — `color`, `fill`, `stroke`,
  `stroke-width`, custom properties — cross the boundary.
- `stack` and `view` images have their own document and cascade: no custom
  properties, no `currentColor`. Recolor them with `mask-image`.

## stack

```html
<img src="sprite.stack.svg#weather-clear" width="24" height="24" alt="">
```

```css
.icon {
  width: 24px;
  height: 24px;
  background: url("sprite.stack.svg#weather-clear") no-repeat center / contain;
}
```

- The sprite carries `<style>:root>svg{display:none}:root>svg:target{display:block}</style>`
  and one nested `<svg id>` per icon; the URL fragment selects one shape, so
  each `<img>`/background paints a single icon.
- Works as `<img>`, CSS background and `mask-image`, including fragments in CSS
  URLs.
- No `currentColor` through `<img>`/background (external document, own
  cascade). Recolor with `mask-image` (see below) or ship colored variants.
- Inline `<use href="sprite.stack.svg#id">` also paints in Chromium because the
  nested `<svg id>` is referencable, but the sprite is designed for external
  use; do not build on it.
- Each icon image is cheap: the `:target` rule hides the other shapes.

## view

```html
<img src="sprite.view.svg#weather-clear" width="24" height="24" alt="">
```

```css
.icon {
  background: url("sprite.view.svg#weather-clear") no-repeat;
  background-size: 24px 24px;
}
```

- The sprite is one laid-out sheet (all icons in a row) plus `<view id>`
  regions; a fragment selects a region, the file stays a single picture.
- Works as `<img>`, CSS background and `mask-image`; closest replacement for
  classic `background-position` sprite sheets without the position math.
- The sprite hides non-target shapes with `:target` (same rule as `stack`), so
  each `<img>` paints one icon instead of the whole sheet. A fragment-less
  `<img src="sprite.view.svg">` is therefore blank.
- Cannot be referenced with `<use>`: the fragment points at a `<view>`, which
  is not a renderable node.
- No `currentColor`/CSS variables inside the image; recolor with `mask-image`.
- Cost grows with sprite size and tile count (see
  [performance](performance.md)).

## Recoloring images

`<img>`, `background-image` and `stack`/`view` sprites cannot inherit
`currentColor`. Use the fragment as a mask and paint with CSS instead:

```css
.icon {
  width: 24px;
  height: 24px;
  background-color: currentColor;
  -webkit-mask-image: url("sprite.stack.svg#weather-clear");
  mask-image: url("sprite.stack.svg#weather-clear");
  mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
}
```

Masks use the icon's alpha, so gradients and anti-aliasing survive; colors are
lost — exactly what you want for single-color icons. `filter` is the other
option when a mask is not enough.

## Sizing

Sprites are scalable; every mode works with the generated dims stylesheet
(`sprite.<mode>.css`):

```html
<img class="svg-weather-clear-dims" src="sprite.stack.svg#weather-clear" alt="">
```

The class only sets `width`/`height` to the icon's own size — no
`background-position`, no layout magic. Without it, set the size yourself:
`<img>` width/height attributes, `background-size` for CSS backgrounds.
