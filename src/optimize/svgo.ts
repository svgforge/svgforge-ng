import type { Config as SvgoConfig } from "svgo";
import { optimize } from "svgo";
import { parseOptimizedShape } from "../shapes/parse.ts";
import type { Shape } from "../shapes/shape.ts";
import { shapeToSvg } from "../shapes/shape.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Default SVGO configuration: preset-default (keeping `role` attributes for
 * accessible output) plus explicit `removeTitle`, so auto-generated titles
 * are stripped again unless a custom config drops the plugin.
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
  ],
};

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
