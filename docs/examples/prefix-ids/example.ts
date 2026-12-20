import type { Plugin } from "@svgforge/svgforge-ng";
import { definePlugin, run } from "@svgforge/svgforge-ng";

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

const result = await run(
  {
    inputDir: "../../../fixtures/icons",
    dest: "./out",
    mode: { symbol: {} },
  },
  [prefixIds("icon-")],
);
for (const file of result.files) {
  console.log(`wrote ${file}`);
}
