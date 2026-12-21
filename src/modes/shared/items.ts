import type { Shape } from "../../shapes/shape.ts";
import { splitShapeId } from "../../shapes/shape.ts";

/** One root attribute as `[name, value]`; templates escape the value. */
export type AttrEntry = readonly [string, string];

/** Template data shared by the layout modes. */
export interface ShapeItem {
  readonly id: string;
  readonly viewBox: string;
  readonly attrs: readonly AttrEntry[];
  readonly width: number;
  readonly height: number;
  readonly inner: string;
}

/** Template data for one shape in the sprite modes. */
export function shapeItem(shape: Shape): ShapeItem {
  return {
    id: shape.id,
    viewBox: shape.viewBox,
    attrs: Object.entries(shape.rootAttrs ?? {}),
    width: shape.width,
    height: shape.height,
    inner: shape.innerSvg,
  };
}

/** One shape's dims entry: size plus the CSS class parts of its id. */
export interface DimsItem {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly cssId: string;
  readonly pseudoClass: string;
}

/** Dims stylesheet data for the shapes. */
export function dims(shapes: readonly Shape[]): DimsItem[] {
  return shapes.map((shape) => ({
    id: shape.id,
    width: shape.width,
    height: shape.height,
    ...splitShapeId(shape.id),
  }));
}
