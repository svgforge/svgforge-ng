import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import createVento from "ventojs";
import { FileLoader } from "ventojs/loaders/file.js";
import type { ModeName } from "../config/schema.ts";
import type { Shape } from "../shapes/shape.ts";
import { splitShapeId } from "../shapes/shape.ts";

/**
 * Template files are addressed by absolute path: shipped templates live next
 * to the package, user templates anywhere in the project. A single include
 * root cannot cover both, so resolve absolute paths as-is and bare includes
 * against the working directory (like config paths); `./` stays relative to
 * the including template, as in Vento.
 */
class TemplateLoader extends FileLoader {
  override resolve(from: string, file: string): string {
    if (isAbsolute(file)) return file;
    if (file.startsWith(".")) return join(dirname(from), file);
    return resolve(file);
  }
}

/** Shared Vento environment: autoescape on, project-aware loader. */
export const env = createVento({
  includes: new TemplateLoader(),
  autoescape: true,
});

/** Inputs for the example page template. */
export interface HtmlFiles {
  readonly spriteFile: string;
  readonly cssFile: string;
  /** Where the example is written; sprite and CSS URLs are relative to it. */
  readonly exampleFile: string;
  readonly shell: string;
  readonly figure: string;
  readonly variables: Record<string, unknown>;
}

/** URL of `target` as seen from the directory of the HTML file `from`. */
function relativeUrl(from: string, target: string): string {
  return relative(dirname(from), target).split(sep).join("/");
}

/** Render the example page for a mode. */
export async function renderHtmlExample(
  mode: ModeName,
  shapes: readonly Shape[],
  files: HtmlFiles,
): Promise<string> {
  const { content } = await env.run(resolve(files.shell), {
    mode,
    title: `${mode} sprite preview`,
    shapes: shapes.map((shape) => ({ ...shape, ...splitShapeId(shape.id) })),
    spriteFile: relativeUrl(files.exampleFile, files.spriteFile),
    cssFile: relativeUrl(files.exampleFile, files.cssFile),
    figure: files.figure,
    date: new Date().toUTCString(),
    ...files.variables,
  });
  return content;
}
