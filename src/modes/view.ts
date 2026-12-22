import { resolve } from "node:path";
import { env } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { renderArtifacts } from "./shared/artifacts.ts";
import type { ShapeItem } from "./shared/items.ts";
import { shapeItem } from "./shared/items.ts";
import type { Mode, ModeFiles } from "./shared/types.ts";

/** A shape placed at its horizontal offset in the view strip. */
export interface ViewItem extends ShapeItem {
  readonly x: number;
}

/** Strip layout: items side by side plus the total size. */
export interface ViewLayout {
  readonly shapes: readonly ViewItem[];
  readonly width: number;
  readonly height: number;
}

/** Place shapes side by side; `x` accumulates the widths. */
export function layoutViewStrip(shapes: readonly Shape[]): ViewLayout {
  let x = 0;
  let height = 0;
  for (const shape of shapes) {
    height = Math.max(height, shape.height);
  }
  const items = shapes.map((shape) => {
    const placed = { ...shapeItem(shape), x };
    x += shape.width;
    return placed;
  });
  return { shapes: items, width: x, height };
}

/** Render the view sprite, stylesheet and example. */
export async function renderView(
  shapes: readonly Shape[],
  files: ModeFiles,
): Promise<Readonly<Record<string, string>>> {
  const layout = layoutViewStrip(shapes);
  const svg = (
    await env.run(resolve(files.spriteTemplate), {
      ...{
        // Vento renders numeric 0 as an empty string, so stringify offsets.
        shapes: layout.shapes.map((shape) => ({
          ...shape,
          x: String(shape.x),
        })),
        width: layout.width,
        height: layout.height,
      },
      ...files.variables,
    })
  ).content;
  return renderArtifacts("view", svg, shapes, files);
}

/** Mode entry for `view`. */
export const viewMode: Mode = { name: "view", render: renderView };
