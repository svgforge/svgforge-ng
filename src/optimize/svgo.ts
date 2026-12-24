import type { Config as SvgoConfig } from "svgo";
import { optimize } from "svgo";
import { isRecord } from "../internal/guards.ts";
import { parseOptimizedShape } from "../shapes/parse.ts";
import type { Shape } from "../shapes/shape.ts";
import { shapeToSvg } from "../shapes/shape.ts";

/**
 * Default SVGO configuration: preset-default (keeping `role` attributes for
 * accessible output), explicit `removeTitle` so auto-generated titles are
 * stripped again, and `removeScripts` so `<script>` elements and event-handler
 * attributes never reach the sprite. A custom `plugins` list replaces this
 * wholesale — see docs/security.md.
 */
export const DEFAULT_SVGO_CONFIG: SvgoConfig = {
  plugins: [
    {
      name: "preset-default",
      params: {
        overrides: { removeUnknownsAndDefaults: { keepRoleAttr: true } },
      },
    },
    { name: "removeTitle" },
    { name: "removeScripts" },
  ],
};

/** Optimize shapes serially (in-process) and parse the result back. */
export function optimizeShapes(
  shapes: readonly Shape[],
  options?: unknown,
  onProgress?: (done: number, total: number) => void,
): Shape[] {
  if (options !== undefined && !isRecord(options)) {
    throw new Error("SVGO options must be an object");
  }
  return shapes.map((shape, index) => {
    const { data } = optimize(shapeToSvg(shape), {
      ...DEFAULT_SVGO_CONFIG,
      ...options,
    });
    onProgress?.(index + 1, shapes.length);
    return { ...parseOptimizedShape(shape, data), id: shape.id };
  });
}
