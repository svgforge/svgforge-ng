import { availableParallelism } from "node:os";
import process from "node:process";
import { Worker } from "node:worker_threads";
import {
  availableMemoryBytes,
  defaultWorkerCount,
} from "../internal/parallelism.ts";
import type { Shape } from "../shapes/shape.ts";
import type { SvgoResult, SvgoTask } from "./svgo-worker.ts";

const WORKER_PATH = new URL(
  import.meta.url.endsWith(".ts") ? "svgo-worker.ts" : "svgo-worker.js",
  import.meta.url,
);

/**
 * Test whether a value survives the structured-clone trip to a worker thread,
 * so user-supplied SVGO configurations can be handed over safely.
 * Conservative on purpose: anything exotic falls back to main-thread
 * optimization — correctness beats parallelism.
 */
export function isSerializable(
  value: unknown,
  seen: Set<object> = new Set(),
): boolean {
  if (value === null || typeof value !== "object") {
    return typeof value !== "function" && typeof value !== "symbol";
  }
  if (seen.has(value)) {
    return true;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.every((item) => isSerializable(item, seen));
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  return (
    (prototype === Object.prototype || prototype === null) &&
    Object.values(value).every((item) => isSerializable(item, seen))
  );
}

interface PoolTask {
  readonly id: number;
  readonly task: Omit<SvgoTask, "id">;
  resolve: (result: { index: number; shape: Shape }) => void;
  reject: (error: Error) => void;
  worker?: Worker;
}

const workers: Worker[] = [];
const idle: Worker[] = [];
const queue: PoolTask[] = [];
const tasks = new Map<number, PoolTask>();
let nextTaskId = 0;

/**
 * `execArgv` flags a worker may receive. Worker threads reject a whole range of
 * parent-only flags (`ERR_WORKER_INVALID_EXEC_ARGV`, e.g. the test runner's
 * internals), so the list is explicit: module-loading flags that let the worker
 * boot the same way the parent does, plus heap limits the user set on purpose.
 * Everything else stays with the parent — the worker only loads SVGO and our
 * own modules.
 */
const WORKER_FLAGS = new Set([
  "--experimental-strip-types",
  "--experimental-transform-types",
  "--enable-source-maps",
  "--no-warnings",
]);

const WORKER_VALUE_FLAGS = ["--max-old-space-size=", "--max-semi-space-size="];

function sanitizeExecArgv(): { execArgv: string[] } | undefined {
  const sanitized = process.execArgv.filter(
    (arg) =>
      WORKER_FLAGS.has(arg) ||
      WORKER_VALUE_FLAGS.some((prefix) => arg.startsWith(prefix)),
  );
  return sanitized.length > 0 ? { execArgv: sanitized } : undefined;
}

function toError(result: NonNullable<SvgoResult["error"]>): Error {
  const error = new Error(result.message);
  Object.defineProperty(error, "stack", {
    value: result.stack,
    configurable: true,
    writable: true,
  });
  return error;
}

function updateWorkerRefState(): void {
  const active = tasks.size > 0;
  for (const worker of workers) {
    if (active) {
      worker.ref();
    } else {
      worker.unref();
    }
  }
}

function dispatch(poolSize: number): void {
  while (queue.length > 0) {
    if (idle.length === 0) {
      if (workers.length < poolSize) {
        spawnWorker(poolSize);
        continue;
      }
      break;
    }
    const task = queue.shift() as PoolTask;
    const worker = idle.shift() as Worker;
    task.worker = worker;
    tasks.set(task.id, task);
    try {
      const payload: SvgoTask = { ...task.task, id: task.id };
      worker.postMessage(payload);
    } catch (error) {
      idle.push(worker);
      tasks.delete(task.id);
      task.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
  updateWorkerRefState();
}

function onWorkerMessage(worker: Worker, poolSize: number) {
  return (result: SvgoResult): void => {
    const task = tasks.get(result.id);
    if (!task) {
      return;
    }
    tasks.delete(result.id);
    idle.push(worker);
    if (result.error) {
      task.reject(toError(result.error));
    } else {
      task.resolve({
        index: result.index,
        shape: result.shape as Shape,
      });
    }
    dispatch(poolSize);
  };
}

function rejectWorkerTask(worker: Worker, error: Error): void {
  for (const [id, task] of tasks) {
    if (task.worker === worker) {
      tasks.delete(id);
      task.reject(error);
      return;
    }
  }
}

function spawnWorker(poolSize: number): void {
  const options = sanitizeExecArgv();
  const worker =
    options === undefined
      ? new Worker(WORKER_PATH)
      : new Worker(WORKER_PATH, options);
  worker.unref();
  worker.on("message", onWorkerMessage(worker, poolSize));
  worker.on("error", (error: Error) => {
    rejectWorkerTask(worker, error);
  });
  worker.on("exit", () => {
    rejectWorkerTask(worker, new Error("SVGO worker exited unexpectedly"));
    workers.splice(workers.indexOf(worker), 1);
    const idleIndex = idle.indexOf(worker);
    if (idleIndex !== -1) {
      idle.splice(idleIndex, 1);
    }
    dispatch(poolSize);
  });
  workers.push(worker);
  idle.push(worker);
}

export function optimizeInWorker(
  task: Omit<SvgoTask, "id">,
  poolSize: number,
): Promise<{ index: number; shape: Shape }> {
  return new Promise<{ index: number; shape: Shape }>((resolve, reject) => {
    queue.push({ id: nextTaskId++, task, resolve, reject });
    dispatch(poolSize);
  });
}

/**
 * Start idle workers ahead of time so their startup (thread spawn plus
 * SVGO import) overlaps with shape loading instead of serializing
 * in front of optimization. Harmless when optimization never runs:
 * idle workers are unreferenced and never keep the process alive.
 */
export function prewarmPool(poolSize: number = resolveWorkerCount()): void {
  const target = Math.max(0, Math.floor(poolSize));
  if (target < 1) {
    return;
  }
  while (workers.length < target) {
    spawnWorker(target);
  }
  updateWorkerRefState();
}

/**
 * Shut down all workers and reject pending tasks. Mainly useful for tests;
 * idle workers are unreferenced and never keep the process alive on their own.
 */
export async function terminatePool(): Promise<void> {
  for (const task of queue) {
    task.reject(new Error("SVGO worker pool terminated"));
  }
  queue.length = 0;
  for (const [, task] of tasks) {
    task.reject(new Error("SVGO worker pool terminated"));
  }
  tasks.clear();
  await Promise.allSettled(workers.map((worker) => worker.terminate()));
  workers.length = 0;
  idle.length = 0;
}

/**
 * Number of SVGO workers for this run.
 *
 * Explicit `SVGFORGE_SVGO_WORKERS`: `0` disables workers entirely, a
 * positive integer is used as-is. Otherwise the default applies: cores
 * minus one, capped by available memory (`defaultWorkerCount`) so small
 * containers degrade to fewer (or zero) workers instead of OOMing.
 */
export function resolveWorkerCount(
  environment: NodeJS.ProcessEnv = process.env,
): number {
  const raw = environment.SVGFORGE_SVGO_WORKERS ?? "";
  if (raw.trim() === "") {
    return defaultWorkerCount({
      cores: availableParallelism(),
      memBytes: availableMemoryBytes(),
    });
  }
  const configured = Number(raw);
  if (configured === 0) {
    return 0;
  }
  if (Number.isSafeInteger(configured) && configured > 0) {
    return configured;
  }
  return defaultWorkerCount({
    cores: availableParallelism(),
    memBytes: availableMemoryBytes(),
  });
}
