import { definePlugin } from "../types.ts";

/**
 * Sorts shapes by id (code-point order) before optimization and rendering,
 * so the sprite contents do not depend on file-system enumeration order.
 */
export const sortPlugin = definePlugin({
  name: "sort",
  hooks: {
    "shape:loaded": (state) => ({
      ...state,
      shapes: [...state.shapes].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      ),
    }),
  },
});
