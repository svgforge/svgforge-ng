import { resolve } from "node:path";
import { env, renderHtmlExample } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { serializeAttrs } from "../shapes/shape.ts";
import { dims } from "./dims.ts";
import type { Mode, ModeFiles } from "./types.ts";

export interface ViewItem {
  readonly id: string;
  readonly viewBox: string;
  readonly attrs: string;
  readonly width: number;
  readonly height: number;
  readonly inner: string;
  readonly x: number;
}

export interface ViewLayout {
  readonly shapes: readonly ViewItem[];
  readonly width: number;
  readonly height: number;
}

export function layoutViewStrip(shapes: readonly Shape[]): ViewLayout {
  let x = 0;
  let height = 0;
  for (const shape of shapes) {
    height = Math.max(height, shape.height);
  }
  const items = shapes.map((shape) => {
    const placed = {
      id: shape.id,
      viewBox: shape.viewBox,
      attrs: serializeAttrs(shape.rootAttrs),
      width: shape.width,
      height: shape.height,
      inner: shape.innerSvg,
      x,
    };
    x += shape.width;
    return placed;
  });
  return { shapes: items, width: x, height };
}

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
  const artifacts: Record<string, string> = { [files.spriteFile]: svg };
  if (files.cssFile !== false) {
    artifacts[files.cssFile] = (
      await env.run(resolve(files.stylesheetTemplate), {
        ...{ shapes: dims(shapes) },
        ...files.variables,
      })
    ).content;
  }
  if (files.exampleFile !== false) {
    artifacts[files.exampleFile] = await renderHtmlExample("view", shapes, {
      spriteFile: files.spriteFile,
      cssFile: files.cssFile,
      exampleFile: files.exampleFile,
      shell: files.shell,
      figure: files.figure,
      variables: files.variables,
    });
  }
  return artifacts;
}

export const viewMode: Mode = { name: "view", render: renderView };
