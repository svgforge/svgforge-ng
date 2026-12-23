import type { Shape } from "../../shapes/shape.ts";
import { pluginSettings } from "../settings.ts";
import { definePlugin } from "../types.ts";

const DEFAULT_FILE = "icons.d.ts";

/** TS union of the shape ids (`never` for an empty set). */
function idDeclaration(shapes: readonly Shape[]): string {
  if (shapes.length === 0) {
    return "export type IconId = never;\n";
  }
  const members = shapes.map((shape) => `  | "${shape.id}"`).join("\n");
  return `export type IconId =\n${members};\n`;
}

/**
 * Writes a TypeScript declaration with the union of shape ids, so consumers
 * get autocomplete for icon names without parsing the sprite. File name via
 * `plugins.types.file`.
 */
export const typesPlugin = definePlugin({
  name: "types",
  hooks: {
    "sprite:rendered": (state, context) => {
      const settings = pluginSettings(context.config, "types");
      const file =
        typeof settings.file === "string" && settings.file.length > 0
          ? settings.file
          : DEFAULT_FILE;
      return {
        ...state,
        artifacts: {
          ...state.artifacts,
          [file]: idDeclaration(state.shapes),
        },
      };
    },
  },
});
