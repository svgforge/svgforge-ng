import { resolve } from "node:path";
import { env } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { renderArtifacts } from "./shared/artifacts.ts";
import type { AttrEntry } from "./shared/items.ts";
import type { Mode, ModeFiles } from "./shared/types.ts";

/** Template data for one `<symbol>` / `<g>` entry. */
export interface SymbolItem {
  readonly id: string;
  readonly viewBox: string;
  readonly attrs: readonly AttrEntry[];
  readonly inner: string;
}

export function symbolItems(shapes: readonly Shape[]): SymbolItem[] {
  return shapes.map((shape) => ({
    id: shape.id,
    viewBox: shape.viewBox,
    attrs: Object.entries(shape.rootAttrs ?? {}),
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
      shapes: items,
      ...files.variables,
    })
  ).content;
  return renderArtifacts("symbol", svg, shapes, files);
}

export const symbolMode: Mode = { name: "symbol", render: renderSymbol };
