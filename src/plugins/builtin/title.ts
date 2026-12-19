import { ensureTitle } from "../../shapes/shape.ts";
import { definePlugin } from "../types.ts";

/**
 * Prepends `<title>` with the shape id when the shape has none, so icons have
 * an accessible name. Replaces the former `shape.accessibility.autoTitle`
 * setting; disable with `plugins: { title: false }`.
 */
export const titlePlugin = definePlugin({
  name: "title",
  hooks: {
    "shape:loaded": (state) => ({
      ...state,
      shapes: state.shapes.map(ensureTitle),
    }),
  },
});
