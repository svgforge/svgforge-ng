import { readFile } from "node:fs/promises";
import type { SvgforgeConfig } from "../../config/schema.ts";
import type { LoadedShapes, SourceTransform } from "../../shapes/load.ts";
import { loadShapes, loadShapesFromEntries, loadShapesFromFiles } from "../../shapes/load.ts";
import { resolveShapeIdConfig } from "../../shapes/shape.ts";
import type { RunOverrides } from "../run.ts";

/** Load shapes from entries, explicit files or the configured input directory. */
export async function loadStage(
  config: SvgforgeConfig,
  overrides: RunOverrides,
  exclude: readonly string[],
  transformSource: SourceTransform,
): Promise<LoadedShapes> {
  const read = (file: string): Promise<string> => {
    const cached = overrides.contents?.[file];
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }
    return readFile(file, "utf8");
  };
  const idConfig = resolveShapeIdConfig(config.shape?.id);
  if (overrides.entries) {
    return loadShapesFromEntries(overrides.entries, idConfig, exclude, read, transformSource);
  }
  if (overrides.files) {
    return loadShapesFromFiles(overrides.files, idConfig, exclude, transformSource);
  }
  return loadShapes(config.inputDir ?? ".", idConfig, exclude, transformSource);
}
