import { readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { SvgforgeConfig } from "../config/schema.ts";
import { resolveConfig, resolveModes } from "../config/schema.ts";
import { compareCodeUnits } from "../internal/compare.ts";
import { isRecord } from "../internal/guards.ts";
import { getMode } from "../modes/index.ts";
import { optimizeShapesStream, shouldParallelize } from "../optimize/parallel.ts";
import { isSerializable, prewarmPool, resolveWorkerCount } from "../optimize/pool.ts";
import { resolveSvgoOptions } from "../optimize/svgo-config.ts";
import { ensureDir, writeArtifacts } from "../pipeline/write.ts";
import { resolvePlugins } from "../plugins/registry.ts";
import { runHook } from "../plugins/runner.ts";
import type { HookContext, PipelineState, Plugin } from "../plugins/types.ts";
import type { LoadedShapes, ShapeEntry, SourceTransform } from "../shapes/load.ts";
import { loadShapes, loadShapesFromEntries, loadShapesFromFiles } from "../shapes/load.ts";
import type { Shape, ShapeFault } from "../shapes/shape.ts";
import { resolveShapeIdConfig } from "../shapes/shape.ts";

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
 * Aggregated input-processing failure. Thrown when faulty files abort the
 * run; carries the faulty-file log path when one was written.
 */
export class FaultyFilesError extends Error {
  readonly faults: readonly ShapeFault[];
  readonly logFile?: string;

  constructor(message: string, faults: readonly ShapeFault[], logFile?: string) {
    super(message);
    this.name = "FaultyFilesError";
    this.faults = faults;
    if (logFile !== undefined) {
      this.logFile = logFile;
    }
  }
}

/**
 * Display form for log/stderr lines: embedded double quotes would break a
 * semicolon-CSV import of unquoted reason fields, newlines would split lines.
 */
function plain(value: string): string {
  return value.replaceAll('"', "'").replaceAll(/\r?\n/g, " ");
}

/** `- "file"; reason` lines, display-sanitized (full texts, nothing shortened). */
function faultLine(fault: ShapeFault): string {
  return `"${plain(fault.file)}"; ${plain(fault.reason)}`;
}

/** Fault list as `- "file"; reason` lines. */
export function faultLines(faults: readonly ShapeFault[]): string[] {
  return faults.map((fault) => `- ${faultLine(fault)}`);
}

/** Faults sorted by file name. */
function sortByFile(faults: readonly ShapeFault[]): ShapeFault[] {
  return [...faults].sort((a, b) => compareCodeUnits(a.file, b.file));
}

/** Text log body: one `"file"; reason` line per file, sorted by file. */
function formatFaultLog(faults: readonly ShapeFault[]): string {
  return `${sortByFile(faults).map(faultLine).join("\n")}\n`;
}

/** Template variables from the config; empty for non-objects. */
function asVariables(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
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
  const context = {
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
  const idConfig = resolveShapeIdConfig(config.shape?.id);
  // Warm up SVGO workers while shapes load from disk; their startup
  // (thread spawn plus SVGO import) would otherwise serialize in front
  // of optimization. Skipped when SVGO is off.
  const poolSize = resolveWorkerCount();
  if (config.svgo && poolSize > 0 && isSerializable(svgoOptions)) {
    prewarmPool(poolSize);
  }
  const read = (file: string): Promise<string> => {
    const cached = overrides.contents?.[file];
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }
    return readFile(file, "utf8");
  };
  const transformSource = sourceTransform(activePlugins, context);
  let loadedShapes: LoadedShapes;
  if (overrides.entries) {
    loadedShapes = await loadShapesFromEntries(
      overrides.entries,
      idConfig,
      exclude,
      read,
      transformSource,
    );
  } else if (overrides.files) {
    loadedShapes = await loadShapesFromFiles(overrides.files, idConfig, exclude, transformSource);
  } else {
    loadedShapes = await loadShapes(config.inputDir ?? ".", idConfig, exclude, transformSource);
  }
  // Faulty files from loading; optimize failures are appended later. The
  // log file (when configured) is written before every abort, so failed
  // runs still leave the complete list behind.
  const faulty: ShapeFault[] = [...loadedShapes.faulty];
  async function writeFaultLog(): Promise<string | undefined> {
    if (config.logFile === undefined || faulty.length === 0 || config.dryRun) {
      return undefined;
    }
    const target = resolve(config.logFile);
    await ensureDir(dirname(target));
    await writeFile(target, formatFaultLog(faulty), "utf8");
    // Report the path as configured (relative stays relative), like `dest`.
    return config.logFile;
  }
  if (faulty.length > 0 && !config.continueOnError) {
    const written = await writeFaultLog();
    throw new FaultyFilesError(
      `Cannot load ${faulty.length} file(s):\n${faultLines(faulty).join("\n")}`,
      faulty,
      written,
    );
  }
  const initial: PipelineState = {
    shapes: loadedShapes.shapes,
    artifacts: {},
  };
  const loaded = await runHook(activePlugins, "shape:loaded", initial, context);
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
      const written = await writeFaultLog();
      throw new FaultyFilesError(
        `Cannot optimize ${failures.length} shape(s):\n${faultLines(failures).join("\n")}`,
        failures,
        written,
      );
    }
  }
  const preparedShapes = config.continueOnError
    ? ordered.filter((shape): shape is Shape => shape !== undefined)
    : ordered;
  if (preparedShapes.length === 0) {
    const written = await writeFaultLog();
    throw new FaultyFilesError(`no valid shapes left (${faulty.length} faulty)`, faulty, written);
  }
  overrides.onProgress?.(loaded.shapes.length, loaded.shapes.length);
  const optimizedState = await runHook(
    activePlugins,
    "shape:optimized",
    {
      shapes: preparedShapes,
      artifacts: loaded.artifacts,
    },
    context,
  );
  const artifacts: Record<string, string> = {};
  const variables = asVariables(config.variables);
  const tmpl = (name: string) => fileURLToPath(new URL(`../../templates/${name}`, import.meta.url));
  for (const output of resolveModes(config)) {
    const { mode } = output;
    const t = config.templates;
    Object.assign(
      artifacts,
      await getMode(mode).render(optimizedState.shapes, {
        spriteFile: output.sprite,
        spriteTemplate: t?.sprite?.[mode] ?? tmpl(`sprites/${mode}.vto`),
        stylesheetTemplate: t?.stylesheet?.[mode] ?? tmpl("example/stylesheet.css.vto"),
        shell: t?.example?.[mode] ?? tmpl("example.vto"),
        figure: resolve(t?.figure?.[mode] ?? tmpl(`figures/${mode}.vto`)),
        cssFile: output.stylesheet,
        exampleFile: output.example,
        variables,
      }),
    );
  }
  const rendered = await runHook(
    activePlugins,
    "sprite:rendered",
    {
      shapes: optimizedState.shapes,
      artifacts,
    },
    context,
  );
  const files = config.dryRun
    ? Object.keys(rendered.artifacts).map((name) => join(config.dest, name))
    : await writeArtifacts(config.dest, rendered.artifacts);
  const logFile = await writeFaultLog();
  return {
    config,
    files,
    warnings,
    processed: loadedShapes.shapes.length - failures.length,
    excluded: loadedShapes.excluded,
    workers: useWorkers ? Math.min(poolSize, loaded.shapes.length) : 1,
    plugins: activePlugins.map((plugin) => plugin.name),
    faulty,
    ...(logFile === undefined ? {} : { logFile }),
  };
}
