import { isPositive } from "../../internal/guards.ts";
import { readViewBox } from "../../internal/svg-values.ts";
import type { Shape } from "../../shapes/shape.ts";
import { pluginSettings } from "../settings.ts";
import type { Plugin } from "../types.ts";
import { definePlugin } from "../types.ts";

interface Size {
  readonly width: number;
  readonly height: number;
}

/** `size` setting: a square number or `{ width, height }`. */
function parseSize(size: unknown): Size | undefined {
  if (isPositive(size)) {
    return { width: size, height: size };
  }
  if (typeof size !== "object" || size === null) {
    return undefined;
  }
  if (
    "width" in size &&
    "height" in size &&
    isPositive(size.width) &&
    isPositive(size.height)
  ) {
    return { width: size.width, height: size.height };
  }
  return undefined;
}

/** Configured canvas, else the bounding size of all shapes together. */
function canvasFor(shapes: readonly Shape[], size: unknown): Size {
  return (
    parseSize(size) ?? {
      width: Math.max(...shapes.map((shape) => shape.width)),
      height: Math.max(...shapes.map((shape) => shape.height)),
    }
  );
}

/**
 * Fit one shape into the canvas with one uniform scale, centered: aspect
 * ratio kept, leftover space split evenly. The shape's viewBox becomes the
 * canvas and the content is wrapped in one transform group; display size
 * follows the canvas.
 */
function contain(shape: Shape, canvas: Size): Shape {
  const box = readViewBox(shape.viewBox);
  if (box === undefined) {
    throw new Error(`invalid shape viewBox "${shape.viewBox}"`);
  }
  const scale = Math.min(canvas.width / box.width, canvas.height / box.height);
  const x = (canvas.width - box.width * scale) / 2 - box.minX * scale;
  const y = (canvas.height - box.height * scale) / 2 - box.minY * scale;
  const fits =
    box.minX === 0 &&
    box.minY === 0 &&
    box.width === canvas.width &&
    box.height === canvas.height;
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
 * Normalizes every shape onto one canvas (uniform scale, centered) so icons
 * with different aspect ratios or non-zero viewBox origins share the same
 * coordinate space and display size. Runs before `title`, which then puts the
 * generated `<title>` outside the transform group.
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
