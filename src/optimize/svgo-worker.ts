import { parentPort } from "node:worker_threads";
import { optimize } from "svgo";
import { errorMessage } from "../internal/errors.ts";
import { namespaceShapeIds } from "../shapes/namespace.ts";
import { parseOptimizedShape } from "../shapes/parse.ts";
import type { Shape } from "../shapes/shape.ts";
import { shapeToSvg } from "../shapes/shape.ts";

/** One optimization task sent to a worker. */
export interface SvgoTask {
  readonly id: number;
  readonly index: number;
  readonly shape: Shape;
  /** SVGO config, or null to skip optimization (namespace-only task). */
  readonly config: unknown;
  readonly namespace: boolean;
}

/** Worker reply for one task. */
export interface SvgoResult {
  readonly id: number;
  readonly index: number;
  readonly shape?: Shape;
  readonly error?: { message: string; stack?: string | undefined };
}

const port = parentPort;
if (!port) {
  throw new Error("SVGO worker must run as a worker thread");
}

port.on("message", (task: SvgoTask) => {
  try {
    let base = task.shape;
    if (task.config !== null && task.config !== undefined) {
      const { data } = optimize(shapeToSvg(task.shape), task.config as never);
      base = { ...parseOptimizedShape(task.shape, data), id: task.shape.id };
    }
    const out = task.namespace ? namespaceShapeIds(base) : base;
    port.postMessage({
      id: task.id,
      index: task.index,
      shape: out,
    } satisfies SvgoResult);
  } catch (error) {
    port.postMessage({
      id: task.id,
      index: task.index,
      error: {
        message: errorMessage(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
    } satisfies SvgoResult);
  }
});
