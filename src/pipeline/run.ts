import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { SvgforgeConfig } from "../config/schema.ts";
import { resolveConfig } from "../config/schema.ts";
import { isSerializable, prewarmPool, resolveWorkerCount } from "../optimize/pool.ts";
import { resolveSvgoOptions } from "../optimize/svgo-config.ts";
import { resolvePlugins } from "../plugins/registry.ts";
import { runHook } from "../plugins/runner.ts";
import type { HookContext, Plugin } from "../plugins/types.ts";
import type { ShapeEntry, SourceTransform } from "../shapes/load.ts";
import type { ShapeFault } from "../shapes/shape.ts";
import { createFaultLogWriter, failRun, faultLines } from "./faults.ts";
import { loadStage } from "./stages/load.ts";
import { optimizeStage } from "./stages/optimize.ts";
import { renderStage } from "./stages/render.ts";

export { FaultyFilesError, faultLines } from "./faults.ts";

/** Outcome of one build: artifacts, stats and faults. */
export interface RunResult {
  readonly config: SvgforgeConfig;
  readonly files: readonly string[];
  readonly warnings: readonly string[];
  readonly processed: number;
  readonly excluded: number;
  readonly workers: number;
  /** Names of the plugins that ran, in run order (built-in first). */
  readonly plugins: readonly string[];
  /** Input files that were dropped (never rendered into a sprite). */
  readonly faulty: readonly ShapeFault[];
  /** Path of the faulty-file log written this run, if any. */
  readonly logFile?: string;
}

/** Caller-supplied inputs and callbacks for {@link run}. */
export interface RunOverrides {
  readonly files?: readonly string[];
  readonly entries?: readonly ShapeEntry[];
  /** In-memory SVG contents by entry file, skipping disk reads. */
  readonly contents?: Readonly<Record<string, string>>;
  readonly onProgress?: (done: number, total: number) => void;
}

/**
 * Source transform for the `source:loaded` hook, shared by `run()` and
 * `Spriter.shapes()` so both apply the same plugins to raw inputs.
 */
export function sourceTransform(plugins: readonly Plugin[], context: HookContext): SourceTransform {
  return async (input) => {
    const state = await runHook(plugins, "source:loaded", { input }, context);
    return state.input.xml;
  };
}

/** Load, optimize, namespace, render and write one build. */
export async function run(
  input: unknown,
  plugins: readonly Plugin[] = [],
  overrides: RunOverrides = {},
): Promise<RunResult> {
  const config = resolveConfig(input);
  const activePlugins = resolvePlugins(config, plugins);
  const warnings: string[] = [];
  const context: HookContext = {
    config,
    log: (message: string) => warnings.push(message),
  };
  const svgoOptions = config.svgo ? await resolveSvgoOptions(config.svgoOptions) : undefined;
  const outRoot = resolve(config.dest);
  try {
    const destStats = await stat(outRoot);
    if (!destStats.isDirectory()) {
      throw new Error(`dest must be a directory: ${config.dest}`);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  const exclude = outRoot === resolve(".") ? [] : [outRoot];
  // Warm up SVGO workers while shapes load from disk; their startup
  // (thread spawn plus SVGO import) would otherwise serialize in front
  // of optimization. Skipped when SVGO is off.
  const poolSize = resolveWorkerCount();
  if (config.svgo && poolSize > 0 && isSerializable(svgoOptions)) {
    prewarmPool(poolSize);
  }
  const loadedShapes = await loadStage(
    config,
    overrides,
    exclude,
    sourceTransform(activePlugins, context),
  );
  // Faulty files from loading; optimize failures are appended later. One
  // writer closes over the list, so every abort logs the complete set.
  const faulty: ShapeFault[] = [...loadedShapes.faulty];
  const writeFaultLog = createFaultLogWriter(config, faulty);
  if (faulty.length > 0 && !config.continueOnError) {
    await failRun(
      `Cannot load ${faulty.length} file(s):\n${faultLines(faulty).join("\n")}`,
      faulty,
      writeFaultLog,
    );
  }
  const loaded = await runHook(
    activePlugins,
    "shape:loaded",
    {
      shapes: loadedShapes.shapes,
      artifacts: {},
    },
    context,
  );
  overrides.onProgress?.(0, loaded.shapes.length);
  const { optimizedState, failures, workers } = await optimizeStage({
    loaded,
    loadedShapes,
    faulty,
    config,
    svgoOptions,
    poolSize,
    activePlugins,
    context,
    ...(overrides.onProgress ? { onProgress: overrides.onProgress } : {}),
    writeFaultLog,
  });
  const { files, logFile } = await renderStage({
    optimizedState,
    config,
    context,
    activePlugins,
    writeFaultLog,
  });
  return {
    config,
    files,
    warnings,
    processed: loadedShapes.shapes.length - failures.length,
    excluded: loadedShapes.excluded,
    workers,
    plugins: activePlugins.map((plugin) => plugin.name),
    faulty,
    ...(logFile === undefined ? {} : { logFile }),
  };
}
