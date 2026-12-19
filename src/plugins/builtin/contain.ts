import type { Shape } from "../../shapes/shape.ts";
import { pluginSettings } from "../settings.ts";
import type { Plugin } from "../types.ts";
import { definePlugin } from "../types.ts";

interface Canvas {
  readonly width: number;
  readonly height: number;
}

function positive(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/** `size` setting: a square number, `{ width, height }`, or the set's maximum. */
function canvasFor(shapes: readonly Shape[], size: unknown): Canvas {
  const square = positive(size);
  if (square !== undefined) {
    return { width: square, height: square };
  }
  if (typeof size === "object" && size !== null) {
    const { width, height } = size as Record<string, unknown>;
    const w = positive(width);
    const h = positive(height);
    if (w !== undefined && h !== undefined) {
      return { width: w, height: h };
    }
  }
  return {
    width: Math.max(...shapes.map((shape) => shape.width)),
    height: Math.max(...shapes.map((shape) => shape.height)),
  };
}

function parseViewBox(viewBox: string): [number, number, number, number] {
  const parts = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return [
    parts[0] as number,
    parts[1] as number,
    parts[2] as number,
    parts[3] as number,
  ];
}

/**
 * Fit one shape into the canvas like CSS `object-fit: contain`, centered:
 * uniform scale, aspect ratio kept, leftover space split evenly. The shape's
 * viewBox becomes the canvas and the content is wrapped in one transform
 * group; display size follows the canvas.
 */
function contain(shape: Shape, canvas: Canvas): Shape {
  const [minX, minY, boxWidth, boxHeight] = parseViewBox(shape.viewBox);
  const scale = Math.min(canvas.width / boxWidth, canvas.height / boxHeight);
  const x = (canvas.width - boxWidth * scale) / 2 - minX * scale;
  const y = (canvas.height - boxHeight * scale) / 2 - minY * scale;
  const fits =
    minX === 0 &&
    minY === 0 &&
    boxWidth === canvas.width &&
    boxHeight === canvas.height;
  if (fits) {
    return shape;
  }
  return {
    ...shape,
    viewBox: `0 0 ${canvas.width} ${canvas.height}`,
    width: canvas.width,
    height: canvas.height,
    innerSvg: `<g transform="translate(${x} ${y}) scale(${scale})">${shape.innerSvg}</g>`,
  };
}

/**
 * Normalizes every shape onto one canvas (`object-fit: contain`, centered) so
 * icons with different aspect ratios or non-zero viewBox origins share the
 * same coordinate space and display size. Runs before `title`, which then
 * puts the generated `<title>` outside the transform group.
 */
export const containPlugin: Plugin = definePlugin({
  name: "contain",
  hooks: {
    "shape:loaded": (state, context) => {
      if (state.shapes.length === 0) {
        return state;
      }
      const canvas = canvasFor(
        state.shapes,
        pluginSettings(context.config, "contain").size,
      );
      return { ...state, shapes: state.shapes.map((s) => contain(s, canvas)) };
    },
  },
});
