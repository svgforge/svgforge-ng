import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { definePlugin, run } from "@svgforge/svgforge-ng";
import { env } from "@svgforge/svgforge-ng/advanced";

const here = dirname(fileURLToPath(import.meta.url));

const manifest = definePlugin({
  name: "custom-manifest",
  hooks: {
    "sprite:rendered": async (state) => {
      const { content } = await env.run(join(here, "manifest.vto"), {
        date: new Date().toUTCString(),
        spriteFile: "sprite.symbol.svg",
        shapes: state.shapes,
      });
      return {
        ...state,
        artifacts: { ...state.artifacts, "icons.json": content },
      };
    },
  },
});

const result = await run(
  {
    inputDir: "../../fixtures/icons",
    dest: "./out",
    mode: { symbol: {} },
  },
  [manifest],
);
for (const file of result.files) {
  console.log(`wrote ${file}`);
}
