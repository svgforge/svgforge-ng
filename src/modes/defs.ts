import { resolve } from "node:path";
import { env } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { renderArtifacts } from "./shared/artifacts.ts";
import type { Mode, ModeFiles } from "./shared/types.ts";
import { symbolItems } from "./symbol.ts";

/**
 * `preserveAspectRatio` only applies to viewport elements; on the defs `<g>`
 * it would be silently ignored, so it is dropped instead of emitted.
 */
function withoutPreserveAspectRatio(shape: Shape): Shape {
  if (shape.rootAttrs?.preserveAspectRatio === undefined) {
    return shape;
  }
  const rootAttrs = { ...shape.rootAttrs };
  delete rootAttrs.preserveAspectRatio;
  return { ...shape, rootAttrs };
}

/** Render the defs sprite, stylesheet and example. */
export async function renderDefs(
  shapes: readonly Shape[],
  files: ModeFiles,
): Promise<Readonly<Record<string, string>>> {
  const svg = (
    await env.run(resolve(files.spriteTemplate), {
      shapes: symbolItems(shapes.map(withoutPreserveAspectRatio)),
      ...files.variables,
    })
  ).content;
  return renderArtifacts("defs", svg, shapes, files);
}

/** Mode entry for `defs`. */
export const defsMode: Mode = { name: "defs", render: renderDefs };
