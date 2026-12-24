# Security

SVG files are active content, not plain images: they can embed JavaScript,
event handlers and whole HTML pages. Cloudflare's research
[SVGs: the hacker's canvas](https://www.cloudflare.com/cloudforce-one/research/svgs-the-hackers-canvas/)
documents phishing campaigns built on exactly this. **Review SVGs from the
internet before building them into a sprite.** svgforge-ng is a sprite builder,
not a sanitizer.

## What the default SVGO pass removes

The built-in SVGO config includes `removeScripts` (since 0.9.5):

- `<script>` elements (SVG and HTML namespaces)
- event-handler attributes (`onclick`, `onload`, …)

It does not remove everything dangerous: `<foreignObject>` (embedded HTML),
external references and CSS survive. A custom `plugins` list replaces the
default wholesale — include `removeScripts` again to keep the protection.
`"svgo": false` / `--no-svgo` skips optimization and with it this pass.

## How sprites are consumed matters

- `<img src="sprite.svg#id">`, CSS `background`/`mask`: the browser treats the
  SVG as an image — scripts do not execute.
- Inline `<svg><use href="…"></svg>`: the sprite becomes part of the page DOM —
  active content in it can execute.

## Dependency advisories

CVE-2026-145164 and CVE-2026-145165 are denial-of-service issues in `domutils`
(memory and CPU exhaustion), reached through svgo's `css-select` chain. No code
execution.

svgo still depends on the affected ranges (`css-select` ^6, `css-what` ^7);
the upstream bump is pending
([svgo#2349](https://github.com/svg/svgo/issues/2349)). This repo pins the
fixed versions via pnpm overrides, but overrides do not propagate to
consumers — your installer resolves svgo's ranges in your own tree. To clear
the advisories in your project, add the same overrides:

npm (root `package.json`):

```json
{ "overrides": { "css-select": "^7.0.0", "css-what": "^8.1.0" } }
```

pnpm (`pnpm-workspace.yaml`):

```yaml
overrides:
  css-select: ^7.0.0
  css-what: ^8.1.0
```

yarn (root `package.json`):

```json
{ "resolutions": { "css-select": "^7.0.0", "css-what": "^8.1.0" } }
```

Remove them once svgo ships the bump. For a build-time CLI working on your own
icon assets the risk is low — the worst case is a stalled or crashed build, not
a compromised machine. It is still one more reason to review untrusted SVGs:
crafted files can exhaust parser and optimizer resources even without scripts.
