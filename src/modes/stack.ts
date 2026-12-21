import { resolve } from "node:path";
import { env } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { renderArtifacts } from "./shared/artifacts.ts";
import type { ShapeItem } from "./shared/items.ts";
import { shapeItem } from "./shared/items.ts";
import type { Mode, ModeFiles } from "./shared/types.ts";

/** One stacked shape, with the shared layout template fields. */
export type StackItem = ShapeItem;

export interface StackLayout {
  readonly shapes: readonly StackItem[];
  readonly width: number;
  readonly height: number;
}

export function layoutStack(shapes: readonly Shape[]): StackLayout {
  let width = 0;
  let height = 0;
  const items = shapes.map((shape) => {
    width = Math.max(width, shape.width);
    height = Math.max(height, shape.height);
    return shapeItem(shape);
  });
  return { shapes: items, width, height };
}

export async function renderStack(
  shapes: readonly Shape[],
  files: ModeFiles,
): Promise<Readonly<Record<string, string>>> {
  const svg = (
    await env.run(resolve(files.spriteTemplate), {
      ...layoutStack(shapes),
      ...files.variables,
    })
  ).content;
  return renderArtifacts("stack", svg, shapes, files);
}

export const stackMode: Mode = { name: "stack", render: renderStack };
