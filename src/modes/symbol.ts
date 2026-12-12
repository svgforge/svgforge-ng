import { resolve } from "node:path";
import { env, renderHtmlExample } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { serializeAttrs } from "../shapes/shape.ts";
import { dims } from "./dims.ts";
import type { Mode, ModeFiles } from "./types.ts";

export interface SymbolItem {
  readonly id: string;
  readonly viewBox: string;
  readonly attrs: string;
  readonly inner: string;
}

export function symbolItems(shapes: readonly Shape[]): SymbolItem[] {
  return shapes.map((shape) => ({
    id: shape.id,
    viewBox: shape.viewBox,
    attrs: serializeAttrs(shape.rootAttrs),
    inner: shape.innerSvg,
  }));
}

export async function renderSymbol(
  shapes: readonly Shape[],
  files: ModeFiles,
): Promise<Readonly<Record<string, string>>> {
  const items = symbolItems(shapes);
  const svg = (
    await env.run(resolve(files.spriteTemplate), {
      ...{ shapes: items },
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
    artifacts[files.exampleFile] = await renderHtmlExample("symbol", shapes, {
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

export const symbolMode: Mode = { name: "symbol", render: renderSymbol };
