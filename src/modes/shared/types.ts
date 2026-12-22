import type { ModeName } from "../../config/schema.ts";
import type { Shape } from "../../shapes/shape.ts";

/** Resolved template paths and output names for one mode. */
export interface ModeFiles {
  readonly spriteFile: string;
  readonly spriteTemplate: string;
  readonly stylesheetTemplate: string;
  readonly shell: string;
  readonly figure: string;
  readonly cssFile: string;
  readonly exampleFile: string | false;
  readonly variables: Record<string, unknown>;
}

/** One sprite mode: renders all artifacts for a shape list. */
export interface Mode {
  readonly name: ModeName;
  render(
    shapes: readonly Shape[],
    files: ModeFiles,
  ):
    | Readonly<Record<string, string>>
    | Promise<Readonly<Record<string, string>>>;
}
