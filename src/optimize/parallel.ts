import type { Config as SvgoConfig } from "svgo";
import { asError } from "../internal/errors.ts";
import { isRecord } from "../internal/guards.ts";
import type { Shape } from "../shapes/shape.ts";
import {
  isSerializable,
  optimizeInWorker,
  resolveWorkerCount,
} from "./pool.ts";
import { DEFAULT_SVGO_CONFIG } from "./svgo.ts";

/** Full-run result of the parallel optimizer. */
export interface ParallelOptimizeResult {
  readonly shapes: Shape[];
  readonly workers: number;
  readonly parallel: boolean;
}

/**
 * Minimum total shape markup (bytes) that justifies worker startup.
 * Below this, in-process optimization is faster than spawning workers.
 */
export const PARALLEL_MIN_BYTES = 200_000;

/**
 * Whether worker parallelization pays off for these shapes and options.
 * Single shapes, tiny inputs and non-transferable options stay in-process.
 */
export function shouldParallelize(
  shapes: readonly Shape[],
  options?: unknown,
): boolean {
  if (!isSerializable(options)) {
    return false;
  }
  if (shapes.length < 2) {
    return false;
  }
  return (
    shapes.reduce((sum, shape) => sum + shape.innerSvg.length, 0) >=
    PARALLEL_MIN_BYTES
  );
}

/** SVGO config for the worker: defaults merged with the user options. */
function buildWorkerConfig(options: unknown): SvgoConfig {
  return {
    ...DEFAULT_SVGO_CONFIG,
    ...(isRecord(options) ? options : {}),
  };
}

/** One streamed result: a shape or its error, keyed by input index. */
export interface OptimizeStreamItem {
  readonly index: number;
  readonly shape?: Shape;
  readonly error?: Error;
}

/** Progress, pool size and phase switches for the stream. */
export interface OptimizeStreamHooks {
  readonly onProgress?: (done: number, total: number) => void;
  readonly poolSize?: number;
  /** Run SVGO (default true); false means namespace-only tasks. */
  readonly svgo?: boolean;
  /** Rewrite ids/references per shape (default false). */
  readonly namespace?: boolean;
}

/**
 * Optimize (and optionally namespace) shapes, yielding one item per shape
 * in completion order. Feeds the pool incrementally with bounded in-flight
 * tasks (`poolSize * 2`) instead of queueing everything upfront, so the
 * garbage collector keeps up and the RSS peak stays flat.
 *
 * A failing shape does NOT abort its siblings: the item carries the error
 * and the stream continues. The caller decides — `run()` collects all
 * failures and throws one aggregated error at the end (fail-fast outcome,
 * complete diagnostics).
 */
export async function* optimizeShapesStream(
  shapes: readonly Shape[],
  options?: unknown,
  hooks: OptimizeStreamHooks = {},
): AsyncGenerator<OptimizeStreamItem, void, void> {
  const total = shapes.length;
  if (total === 0) {
    return;
  }
  const svgo = hooks.svgo ?? true;
  const namespace = hooks.namespace ?? false;
  const poolSize = hooks.poolSize ?? resolveWorkerCount();
  let done = 0;
  const report = (): void => {
    done += 1;
    hooks.onProgress?.(done, total);
  };

  if (poolSize < 1 || !shouldParallelize(shapes, svgo ? options : undefined)) {
    const { optimizeShapes } = await import("./svgo.ts");
    const { namespaceShapeIds } = await import("../shapes/namespace.ts");
    for (let index = 0; index < total; index++) {
      const shape = shapes[index] as Shape;
      try {
        let out = shape;
        if (svgo) {
          const [optimized] = optimizeShapes([shape], options);
          if (optimized === undefined) {
            throw new Error(`empty optimize result for shape "${shape.id}"`);
          }
          out = optimized;
        }
        if (namespace) {
          out = namespaceShapeIds(out);
        }
        report();
        yield { index, shape: out };
      } catch (error) {
        report();
        yield { index, error: asError(error) };
      }
    }
    return;
  }

  const config = buildWorkerConfig(options);
  const cap = Math.max(1, poolSize) * 2;
  let next = 0;
  type Settled =
    | { ok: true; index: number; shape: Shape }
    | { ok: false; index: number; error: Error };
  const inFlight = new Map<number, Promise<Settled>>();
  const submit = (index: number): void => {
    const shape = shapes[index] as Shape;
    const job = optimizeInWorker(
      { index, shape, config: svgo ? config : null, namespace },
      poolSize,
    ).then(
      (result) => {
        inFlight.delete(index);
        return { ok: true as const, ...result };
      },
      (error: unknown) => {
        inFlight.delete(index);
        return { ok: false as const, index, error: asError(error) };
      },
    );
    inFlight.set(index, job);
  };
  while (next < total || inFlight.size > 0) {
    while (next < total && inFlight.size < cap) {
      submit(next);
      next += 1;
    }
    if (inFlight.size === 0) {
      break;
    }
    const settled = await Promise.race(inFlight.values());
    if (!settled.ok) {
      report();
      yield { index: settled.index, error: settled.error };
    } else {
      report();
      yield { index: settled.index, shape: settled.shape };
    }
  }
}

/**
 * Optimize shapes with SVGO, using a worker-thread pool when it pays off.
 * Falls back to in-process serial optimization for small inputs, single
 * shapes, or options that cannot cross the thread boundary.
 *
 * Unlike the stream, a single shape failure rejects the whole call with
 * that first error (no partial results).
 */
export async function optimizeShapesParallel(
  shapes: readonly Shape[],
  options?: unknown,
  hooks?: {
    onProgress?: (done: number, total: number) => void;
    poolSize?: number;
  },
): Promise<ParallelOptimizeResult> {
  const poolSize = hooks?.poolSize ?? resolveWorkerCount();
  const parallel = poolSize >= 1 && shouldParallelize(shapes, options);
  if (!parallel) {
    const { optimizeShapes } = await import("./svgo.ts");
    return {
      shapes: optimizeShapes(shapes, options, hooks?.onProgress),
      workers: 1,
      parallel: false,
    };
  }
  const ordered = new Array<Shape>(shapes.length);
  for await (const item of optimizeShapesStream(shapes, options, {
    poolSize,
    ...(hooks?.onProgress ? { onProgress: hooks.onProgress } : {}),
  })) {
    if (item.error !== undefined) {
      throw item.error;
    }
    if (item.shape === undefined) {
      throw new Error(`empty optimize result for shape ${item.index}`);
    }
    ordered[item.index] = item.shape;
  }
  return {
    shapes: ordered,
    workers: Math.min(poolSize, shapes.length),
    parallel: true,
  };
}
