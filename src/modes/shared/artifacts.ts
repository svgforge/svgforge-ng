import { resolve } from "node:path";
import type { ModeName } from "../../config/schema.ts";
import { env, renderHtmlExample } from "../../render/vento.ts";
import type { Shape } from "../../shapes/shape.ts";
import { dims } from "./items.ts";
import type { ModeFiles } from "./types.ts";

/**
 * The artifacts every mode shares: the sprite, its dims stylesheet and the
 * optional example page.
 */
export async function renderArtifacts(
  mode: ModeName,
  sprite: string,
  shapes: readonly Shape[],
  files: ModeFiles,
): Promise<Record<string, string>> {
  const artifacts: Record<string, string> = { [files.spriteFile]: sprite };
  artifacts[files.cssFile] = (
    await env.run(resolve(files.stylesheetTemplate), {
      shapes: dims(shapes),
      ...files.variables,
    })
  ).content;
  if (files.exampleFile !== false) {
    artifacts[files.exampleFile] = await renderHtmlExample(mode, shapes, {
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
