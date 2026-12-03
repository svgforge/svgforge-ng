import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SvgforgeConfig } from "../config/schema.ts";
import { resolveConfig, resolveModes } from "../config/schema.ts";
import { writeArtifacts } from "../internal/write.ts";
import { getMode } from "../modes/registry.ts";
import {
  optimizeShapesStream,
  shouldParallelize,
} from "../optimize/parallel.ts";
import {
  isSerializable,
  prewarmPool,
  resolveWorkerCount,
} from "../optimize/pool.ts";
import { resolveSvgoOptions } from "../optimize/svgo-config.ts";
import { runHook } from "../plugins/runner.ts";
import type { PipelineState, Plugin } from "../plugins/types.ts";
import type { ShapeEntry } from "../shapes/load.ts";
import {
  loadShapes,
  loadShapesFromEntries,
  loadShapesFromFiles,
} from "../shapes/load.ts";
import type { Shape } from "../shapes/shape.ts";
import { DEFAULT_SHAPE_ID, ensureTitle } from "../shapes/shape.ts";

export interface RunResult {
  readonly config: SvgforgeConfig;
  readonly files: readonly string[];
  readonly warnings: readonly string[];
  readonly processed: number;
  readonly excluded: number;
  readonly workers: number;
}

export interface RunOverrides {
  readonly files?: readonly string[];
  readonly entries?: readonly ShapeEntry[];
  /** In-memory SVG contents by entry file, skipping disk reads. */
  readonly contents?: Readonly<Record<string, string>>;
  readonly onProgress?: (done: number, total: number) => void;
}

function asVariables(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function run(
  input: unknown,
  plugins: readonly Plugin[] = [],
  overrides: RunOverrides = {},
): Promise<RunResult> {
  const config = resolveConfig(input);
  const svgoOptions = config.svgo
    ? await resolveSvgoOptions(config.svgoOptions)
    : undefined;
  const outRoot = resolve(config.dest);
  const exclude = outRoot === resolve(".") ? [] : [outRoot];
  const idConfig = {
    separator: config.shape?.id?.separator ?? DEFAULT_SHAPE_ID.separator,
    generator: config.shape?.id?.generator ?? DEFAULT_SHAPE_ID.generator,
    whitespace: config.shape?.id?.whitespace ?? DEFAULT_SHAPE_ID.whitespace,
  };
  // Warm up SVGO workers while shapes load from disk; their startup
  // (thread spawn plus SVGO import) would otherwise serialize in front
  // of optimization. Skipped when SVGO is off.
  const poolSize = resolveWorkerCount();
  if (config.svgo && poolSize > 0 && isSerializable(svgoOptions)) {
    prewarmPool(poolSize);
  }
  const read =
    overrides.contents === undefined
      ? (file: string) => readFile(file, "utf8")
      : (file: string) =>
          overrides.contents?.[file] !== undefined
            ? Promise.resolve(overrides.contents[file] as string)
            : readFile(file, "utf8");
  const loadedShapes = overrides.entries
    ? await loadShapesFromEntries(overrides.entries, idConfig, exclude, read)
    : overrides.files
      ? await loadShapesFromFiles(overrides.files, idConfig, exclude)
      : await loadShapes(config.inputDir ?? ".", idConfig, exclude);
  const titled =
    config.shape?.accessibility?.autoTitle === false
      ? loadedShapes.shapes
      : loadedShapes.shapes.map(ensureTitle);
  const initial: PipelineState = {
    shapes: titled,
    artifacts: {},
  };
  const loaded = await runHook(plugins, "shape:loaded", initial);
  overrides.onProgress?.(0, loaded.shapes.length);
  // Shapes stream through optimize + namespace with bounded in-flight
  // tasks; a failing shape does not abort its siblings. Failures are
  // collected and thrown as one aggregated error at the end — fail-fast
  // outcome, complete diagnostics, no partial sprite.
  const useWorkers =
    poolSize > 0 &&
    (config.svgo || config.namespaceIds) &&
    shouldParallelize(loaded.shapes, svgoOptions);
  const ordered: Shape[] = new Array<Shape>(loaded.shapes.length);
  const failures: { file: string; reason: string }[] = [];
  for await (const item of optimizeShapesStream(loaded.shapes, svgoOptions, {
    poolSize,
    svgo: config.svgo,
    namespace: config.namespaceIds,
    ...(overrides.onProgress ? { onProgress: overrides.onProgress } : {}),
  })) {
    const shape = loaded.shapes[item.index];
    const file =
      loadedShapes.filesById.get(shape?.id ?? "") ??
      shape?.id ??
      `shape ${item.index}`;
    if (item.error !== undefined) {
      failures.push({ file, reason: item.error.message });
      continue;
    }
    if (item.shape === undefined) {
      failures.push({ file, reason: "empty result" });
      continue;
    }
    ordered[item.index] = item.shape;
  }
  if (failures.length > 0) {
    throw new Error(
      `Cannot optimize ${failures.length} shape(s):\n${failures
        .map((failure) => `- "${failure.file}" (${failure.reason})`)
        .join("\n")}`,
    );
  }
  const preparedShapes = ordered;
  overrides.onProgress?.(loaded.shapes.length, loaded.shapes.length);
  const optimizedState = await runHook(plugins, "shape:optimized", {
    shapes: preparedShapes,
    artifacts: loaded.artifacts,
  });
  const artifacts: Record<string, string> = {};
  const variables = asVariables(config.variables);
  const tmpl = (name: string) =>
    fileURLToPath(new URL(`../../templates/${name}`, import.meta.url));
  for (const output of resolveModes(config)) {
    const { mode } = output;
    const t = config.templates;
    Object.assign(
      artifacts,
      await getMode(mode).render(optimizedState.shapes, {
        spriteFile: output.sprite,
        spriteTemplate: t?.sprite?.[mode] ?? tmpl(`sprites/${mode}.vto`),
        stylesheetTemplate:
          t?.stylesheet?.[mode] ?? tmpl("example/stylesheet.css.vto"),
        shell: t?.example?.[mode] ?? tmpl("example.vto"),
        figure: resolve(t?.figure?.[mode] ?? tmpl(`figures/${mode}.vto`)),
        cssFile: output.stylesheet,
        exampleFile: output.example,
        variables,
      }),
    );
  }
  const rendered = await runHook(plugins, "sprite:rendered", {
    shapes: optimizedState.shapes,
    artifacts,
  });
  const files = config.dryRun
    ? Object.keys(rendered.artifacts).map((name) => join(config.dest, name))
    : await writeArtifacts(config.dest, rendered.artifacts);
  return {
    config,
    files,
    warnings: [],
    processed: loadedShapes.shapes.length,
    excluded: loadedShapes.excluded,
    workers: useWorkers ? Math.min(poolSize, loaded.shapes.length) : 1,
  };
}
