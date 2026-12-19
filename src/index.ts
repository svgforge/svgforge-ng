/**
 * svgforge public API — the everyday surface for building sprites.
 *
 * - `run()` builds sprites from a validated config, with optional plugins.
 * - `defineConfig()` / `resolveConfig()` validate and complete configs.
 * - `definePlugin()` creates plugins; `Plugin`/`Hook`/`PipelineState` are
 *   the types that describe them.
 * - `shapeId()` derives shape ids.
 *
 * Everything beyond this (custom pipelines, template plumbing, SVGO pool
 * control, CLI reporting) lives in the `advanced` entry point.
 */
export { loadConfigFile } from "./config/loader.ts";
export type {
  ModeConfig,
  ModeMap,
  ModeName,
  ResolvedMode,
  SvgforgeConfig,
  TemplatesConfig,
} from "./config/schema.ts";
export {
  configJsonSchema,
  DEFAULT_MODES,
  defineConfig,
  resolveConfig,
  resolveModes,
} from "./config/schema.ts";
export type { RunOverrides, RunResult } from "./pipeline/run.ts";
export { FaultyFilesError, run } from "./pipeline/run.ts";
export type {
  Hook,
  HookFn,
  HookStates,
  PipelineState,
  Plugin,
  SourceState,
} from "./plugins/types.ts";
export { definePlugin, PluginError } from "./plugins/types.ts";
export type { SourceInput } from "./shapes/load.ts";
export type {
  IdGenerator,
  Shape,
  ShapeFault,
  ShapeIdConfig,
} from "./shapes/shape.ts";
export {
  DEFAULT_SHAPE_ID,
  ensureTitle,
  ShapeError,
  shapeId,
} from "./shapes/shape.ts";
export { Spriter } from "./spriter.ts";
