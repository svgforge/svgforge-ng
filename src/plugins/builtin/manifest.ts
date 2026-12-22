import type { Shape } from "../../shapes/shape.ts";
import { pluginSettings } from "../settings.ts";
import { definePlugin } from "../types.ts";

const DEFAULT_FILE = "manifest.json";

/** Geometry entry for one shape id. */
function manifestEntry(shape: Shape): Record<string, unknown> {
  return {
    viewBox: shape.viewBox,
    width: shape.width,
    height: shape.height,
  };
}

/**
 * Writes an icon manifest: one entry per shape id with its geometry, so
 * consumers (icon pickers, docs, apps) can size icons without parsing the
 * sprite. The output file is configurable as `plugins.manifest.file`.
 */
export const manifestPlugin = definePlugin({
  name: "manifest",
  hooks: {
    "sprite:rendered": (state, context) => {
      const settings = pluginSettings(context.config, "manifest");
      const file =
        typeof settings.file === "string" && settings.file.length > 0
          ? settings.file
          : DEFAULT_FILE;
      const manifest = Object.fromEntries(
        state.shapes.map((shape) => [shape.id, manifestEntry(shape)]),
      );
      return {
        ...state,
        artifacts: {
          ...state.artifacts,
          [file]: `${JSON.stringify(manifest, null, 2)}\n`,
        },
      };
    },
  },
});
