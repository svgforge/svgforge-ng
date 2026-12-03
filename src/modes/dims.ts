import type { Shape } from "../shapes/shape.ts";

export interface DimsItem {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly cssId: string;
  readonly pseudo: string;
}

export function dims(shapes: readonly Shape[]): DimsItem[] {
  return shapes.map((shape) => {
    const [base, state] = shape.id.split("~");
    return {
      id: shape.id,
      width: shape.width,
      height: shape.height,
      cssId: base ?? shape.id,
      pseudo: state ? `:${state}` : "",
    };
  });
}
