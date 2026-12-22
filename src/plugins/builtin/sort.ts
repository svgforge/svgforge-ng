import { compareCodeUnits } from "../../internal/compare.ts";
import { definePlugin } from "../types.ts";

/**
 * Sorts shapes by id (code-unit order) before optimization and rendering,
 * so the sprite contents do not depend on file-system enumeration order.
 */
export const sortPlugin = definePlugin({
  name: "sort",
  hooks: {
    "shape:loaded": (state) => ({
      ...state,
      shapes: [...state.shapes].sort((a, b) => compareCodeUnits(a.id, b.id)),
    }),
  },
});
