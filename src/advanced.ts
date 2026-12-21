/**
 * svgforge advanced API — building blocks for custom pipelines, tooling and
 * CLIs built on top of `run()`.
 *
 * Import from `@svgforge/svgforge-ng/advanced`. Anything not re-exported here
 * is either in the main entry point or private (`internal/` is never part of
 * the public surface).
 */
export type { ProgressBar } from "./cli/progress.ts";
export { createProgressBar } from "./cli/progress.ts";
export type { SummaryMode, SummaryStats } from "./cli/report.ts";
export { formatSummary, printSummary } from "./cli/report.ts";
export { getMode } from "./modes/index.ts";
export type { Mode, ModeFiles } from "./modes/shared/types.ts";
export type {
  OptimizeStreamHooks,
  OptimizeStreamItem,
  ParallelOptimizeResult,
} from "./optimize/parallel.ts";
export {
  optimizeShapesParallel,
  optimizeShapesStream,
  PARALLEL_MIN_BYTES,
  shouldParallelize,
} from "./optimize/parallel.ts";
export {
  isSerializable,
  prewarmPool,
  resolveWorkerCount,
  terminatePool,
} from "./optimize/pool.ts";
export { optimizeShapes } from "./optimize/svgo.ts";
export { resolveSvgoOptions } from "./optimize/svgo-config.ts";
export { runHook } from "./plugins/runner.ts";
export type { HtmlFiles } from "./render/vento.ts";
export { env, renderHtmlExample } from "./render/vento.ts";
export { namespaceShapeIds } from "./shapes/namespace.ts";
export { shapeToSvg } from "./shapes/shape.ts";
