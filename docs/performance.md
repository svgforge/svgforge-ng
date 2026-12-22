# Performance

Tango set (213 icons, 6.6 MB SVG) on Linux, 4 cores. Indicative, not a
benchmark — rerun with the script below on your own box.

| Tool                                     | Wall  | Peak RSS (process tree) | Retained (GC) |
| ---------------------------------------- | ----- | ----------------------- | ------------- |
| `svg-sprite` upstream 2.0.4 (`--symbol`) | 6.1 s | 296 MB                  | —             |
| `svgforge-cli` fork 3.2.0 (`--symbol`)   | 3.8 s | 545 MB                  | —             |
| `svgforge-ng` (`symbol`, 3 workers)      | 2.8 s | ~500 MB                 | 36 MB         |

ng breakdown: load 0.5 s, SVGO pool dominates, render/write the rest.
The optimize path is a bounded async stream (`optimizeShapesStream`,
in-flight ≤ `poolSize × 2`) with SVGO + parse + namespacing fused per
worker task — no per-stage arrays, no main-thread DOM after loading, and
per-shape errors collected and reported together at the end. All three
are batch pipelines (full shape set in memory for layout); the peak is
transient garbage spread over 4 V8 isolates in one process — GC pacing,
not retained state. 50 MB inputs extrapolate to multi-GB peaks.

## Low-memory CI

Same tango set, same box (4 cores, 14 GB — default: 3 workers):

| Setting                                                     | Wall  | Peak RSS |
| ----------------------------------------------------------- | ----- | -------- |
| default (3 workers)                                         | 2.8 s | ~500 MB  |
| `SVGFORGE_SVGO_WORKERS=2`                                   | 3.3 s | ~420 MB  |
| `SVGFORGE_SVGO_WORKERS=1`                                   | 4.6 s | ~310 MB  |
| `SVGFORGE_SVGO_WORKERS=1` + `node --max-old-space-size=512` | 4.9 s | ~280 MB  |
| `SVGFORGE_SVGO_WORKERS=0` (no workers, fully in-process)    | 5.0 s | ~210 MB  |

The default is CPU- _and_ RAM-aware: cores minus one, capped by
available memory (`process.constrainedMemory()`, cgroup-aware) at
~128 MB per worker with a 256 MB main-thread reserve — tiny
containers degrade to fewer (or zero) workers instead of OOMing.
Explicit `SVGFORGE_SVGO_WORKERS` always wins over the default.

Upstream `svg-sprite` (serial, no pool) sits at 6.1 s / 296 MB on the
same set — the pool trades roughly 95 MB peak per worker for speed,
in both directions. Rule of thumb for small containers: one worker plus a heap cap. After
`pnpm build`, run with your own input set (the tango icons used for the
measurements above are not in this repo; see
[Tango Icon Library](http://tango.freedesktop.org/Tango_Icon_Library)):

```sh
SVGFORGE_SVGO_WORKERS=1 node --max-old-space-size=512 dist/cli.js \
  -C <config.json> '<icons>/./**/*.svg'
```

## Browser preview

Example pages (`sprite.<mode>.html`) with 213 tango icons (2.7 MB sprite),
headless Chromium, viewport 1280×720, all tiles eager:

| Mode                                   | Page load |
| -------------------------------------- | --------- |
| `symbol` / `defs` (213 inline `<use>`) | ~0.35 s   |
| `stack` (213 `<img>`)                  | ~0.22 s   |
| `view` (213 `<img>`)                   | ~0.35 s   |

`view` carries the same `:target` rule as `stack`:

```xml
<style>:root>svg{display:none}:root>view:target+svg{display:block}</style>
```

Each icon's `<view>` sits directly before its shape, so only the fragment's
shape is painted. Without that rule, Chromium re-renders the whole sheet for
every `<img>` — ~3 s for the page above. Cost still grows with sprite size and
tile count; keep very large sets out of one `view` sprite if a page shows
hundreds of fragments.

## Reproduce

The numbers above were measured with a local 213-icon Tango set (not in
git). Download the icons from the
[Tango Icon Library](http://tango.freedesktop.org/Tango_Icon_Library) and
point `TANGO` at your local copy.

```sh
REPO=/path/to/svgforge-ng          # this checkout
TANGO=/path/to/tango               # local dataset, not in git
UPSTREAM=/tmp/upstream             # scratch dir for the upstream install
mkdir -p "$UPSTREAM" && cd "$UPSTREAM" \
  && npm init -y && npm i svg-sprite
```

```sh
# ng
$REPO/scripts/measure.sh ng node "$REPO/dist/cli.js" \
  -C "$TANGO/tango.json" "$TANGO/./**/*.svg"

# fork (sibling checkout of svgforge/svgforge-cli)
$REPO/scripts/measure.sh fork node "$REPO/../svgforge-cli/bin/svgforge.js" \
  --symbol --dest /tmp/oldout "$TANGO/./**/*.svg"

# upstream
$REPO/scripts/measure.sh up node "$UPSTREAM/node_modules/.bin/svg-sprite" \
  --symbol --dest="$UPSTREAM/out" "$TANGO/./**/*.svg"
```

`scripts/measure.sh` (in this repo) samples the PID tree RSS every
0.2 s until exit and prints peak + wall time. Requires `ps`, `pgrep`
and `bc` (standard Linux tooling).
