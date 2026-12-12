import { resolve } from "node:path";
import { env, renderHtmlExample } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { serializeAttrs } from "../shapes/shape.ts";
import { dims } from "./dims.ts";
import type { Mode, ModeFiles } from "./types.ts";

export interface StackItem {
  readonly id: string;
  readonly viewBox: string;
  readonly attrs: string;
  readonly width: number;
  readonly height: number;
  readonly inner: string;
}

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
    return {
      id: shape.id,
      viewBox: shape.viewBox,
      attrs: serializeAttrs(shape.rootAttrs),
      width: shape.width,
      height: shape.height,
      inner: shape.innerSvg,
    };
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
    artifacts[files.exampleFile] = await renderHtmlExample("stack", shapes, {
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

export const stackMode: Mode = { name: "stack", render: renderStack };
