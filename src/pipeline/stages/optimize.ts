import type { SvgforgeConfig } from "../../config/schema.ts";
import { optimizeShapesStream, shouldParallelize } from "../../optimize/parallel.ts";
import { runHook } from "../../plugins/runner.ts";
import type { HookContext, PipelineState, Plugin } from "../../plugins/types.ts";
import type { LoadedShapes } from "../../shapes/load.ts";
import type { Shape, ShapeFault } from "../../shapes/shape.ts";
import { failRun, faultLines } from "../faults.ts";

/** Result of the optimize stage. */
export interface OptimizeStageResult {
  /** Pipeline state after the `shape:optimized` hook. */
  readonly optimizedState: PipelineState;
  /** Optimize failures (appended to the run's fault list). */
  readonly failures: ShapeFault[];
  /** Number of shapes processed in parallel. */
  readonly workers: number;
}

/**
 * Optimize shapes via the bounded stream (SVGO + parse + namespacing fused
 * per worker task). A failing shape does not abort its siblings; failures
 * are collected and reported together — fail-fast outcome, complete
 * diagnostics, no partial sprite.
 */
export async function optimizeStage(params: {
  readonly loaded: PipelineState;
  readonly loadedShapes: LoadedShapes;
  readonly faulty: ShapeFault[];
  readonly config: SvgforgeConfig;
  readonly svgoOptions: unknown;
  readonly poolSize: number;
  readonly activePlugins: readonly Plugin[];
  readonly context: HookContext;
  readonly onProgress?: (done: number, total: number) => void;
  readonly writeFaultLog: () => Promise<string | undefined>;
}): Promise<OptimizeStageResult> {
  const {
    loaded,
    loadedShapes,
    faulty,
    config,
    svgoOptions,
    poolSize,
    activePlugins,
    context,
    onProgress,
    writeFaultLog,
  } = params;
  const useWorkers =
    poolSize > 0 &&
    (config.svgo || config.namespaceIds) &&
    shouldParallelize(loaded.shapes, svgoOptions);
  const ordered: Shape[] = new Array<Shape>(loaded.shapes.length);
  const failures: ShapeFault[] = [];
  for await (const item of optimizeShapesStream(loaded.shapes, svgoOptions, {
    poolSize,
    svgo: config.svgo,
    namespace: config.namespaceIds,
    ...(onProgress ? { onProgress } : {}),
  })) {
    const shape = loaded.shapes[item.index];
    const file = loadedShapes.filesById.get(shape?.id ?? "") ?? shape?.id ?? `shape ${item.index}`;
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
    faulty.push(...failures);
    if (!config.continueOnError) {
      await failRun(
        `Cannot optimize ${failures.length} shape(s):\n${faultLines(failures).join("\n")}`,
        failures,
        writeFaultLog,
      );
    }
  }
  const preparedShapes = config.continueOnError
    ? ordered.filter((shape): shape is Shape => shape !== undefined)
    : ordered;
  if (preparedShapes.length === 0) {
    await failRun(`no valid shapes left (${faulty.length} faulty)`, faulty, writeFaultLog);
  }
  onProgress?.(loaded.shapes.length, loaded.shapes.length);
  const optimizedState = await runHook(
    activePlugins,
    "shape:optimized",
    {
      shapes: preparedShapes,
      artifacts: loaded.artifacts,
    },
    context,
  );
  return {
    optimizedState,
    failures,
    workers: useWorkers ? Math.min(poolSize, loaded.shapes.length) : 1,
  };
}
