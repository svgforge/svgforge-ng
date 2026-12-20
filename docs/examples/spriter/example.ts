import { globSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { Plugin } from "@svgforge/svgforge-ng";
import { definePlugin, Spriter } from "@svgforge/svgforge-ng";

// Small inline plugin: prefix every shape id. Plugins are code, so they
// cannot come from a JSON config file — pass them here instead.
function prefixIds(prefix: string): Plugin {
  return definePlugin({
    name: `prefix-ids (${prefix})`,
    hooks: {
      "shape:loaded": (state) => ({
        ...state,
        shapes: state.shapes.map((shape) => ({
          ...shape,
          id: `${prefix}${shape.id}`,
        })),
      }),
    },
  });
}

// Incremental workflow on the new pipeline: collect shapes (and plugins)
// incrementally, inspect, then compile once.
const spriter = new Spriter({ dest: "./out", mode: { symbol: {} } });

for (const file of globSync("../../../fixtures/icons/*.svg").sort()) {
  const name = file.split("/").slice(-1).join();
  spriter.add(file, name, await readFile(file));
}
spriter.use(prefixIds("icon-"));

// Inspection shows the loaded shapes; plugins apply at compile time,
// so the sprite below carries `icon-`-prefixed ids.
console.log((await spriter.shapes()).map((shape) => shape.id).join(", "));

const result = await spriter.compile();
for (const file of result.files) {
  console.log(`wrote ${file}`);
}
