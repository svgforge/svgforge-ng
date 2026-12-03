import { resolve } from "node:path";
import { env, renderHtmlExample } from "../render/vento.ts";
import type { Shape } from "../shapes/shape.ts";
import { dims } from "./dims.ts";
import { symbolItems } from "./symbol.ts";
import type { Mode, ModeFiles } from "./types.ts";

export async function renderDefs(
  shapes: readonly Shape[],
  files: ModeFiles,
): Promise<Readonly<Record<string, string>>> {
  const svg = (
    await env.run(resolve(files.spriteTemplate), {
      ...{ shapes: symbolItems(shapes) },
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
    artifacts[files.exampleFile] = await renderHtmlExample("defs", shapes, {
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

export const defsMode: Mode = { name: "defs", render: renderDefs };
