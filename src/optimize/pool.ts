import { availableParallelism } from "node:os";
import process from "node:process";
import { Worker } from "node:worker_threads";
import { asError } from "../internal/errors.ts";
import type { Shape } from "../shapes/shape.ts";
import { availableMemoryBytes, defaultWorkerCount } from "./parallelism.ts";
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
export function isSerializable(value: unknown, seen: Set<object> = new Set()): boolean {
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

/** One queued or in-flight task with its promise callbacks. */
interface PoolTask {
  readonly id: number;
  readonly task: Omit<SvgoTask, "id">;
  resolve: (result: { index: number; shape: Shape }) => void;
  reject: (error: Error) => void;
  /** Worker running it, set on dispatch. */
  worker?: Worker;
}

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

/** Parent flags a worker may receive; empty means "no flags". */
function workerExecArgv(): string[] {
  return process.execArgv.filter(
    (arg) => WORKER_FLAGS.has(arg) || WORKER_VALUE_FLAGS.some((prefix) => arg.startsWith(prefix)),
  );
}

/** Rebuild an `Error` (keeping the worker stack) from a worker result. */
function toError(result: NonNullable<SvgoResult["error"]>): Error {
  const error = new Error(result.message);
  Object.defineProperty(error, "stack", {
    value: result.stack,
    configurable: true,
    writable: true,
  });
  return error;
}

/**
 * Worker-thread pool for SVGO jobs: owns the workers, the idle list, the
 * queue and the in-flight tasks. One shared instance backs the module-level
 * API; tests may create their own.
 */
export class SvgoPool {
  #workers: Worker[] = [];
  #idle: Worker[] = [];
  #queue: PoolTask[] = [];
  #tasks = new Map<number, PoolTask>();
  #nextTaskId = 0;

  /** Queue one SVGO task and resolve its shape. */
  optimize(task: Omit<SvgoTask, "id">, poolSize: number): Promise<{ index: number; shape: Shape }> {
    return new Promise<{ index: number; shape: Shape }>((resolve, reject) => {
      this.#queue.push({ id: this.#nextTaskId++, task, resolve, reject });
      this.#dispatch(poolSize);
    });
  }

  /**
   * Start idle workers ahead of time so their startup (thread spawn plus
   * SVGO import) overlaps with shape loading instead of serializing in
   * front of optimization. Harmless when optimization never runs: idle
   * workers are unreferenced and never keep the process alive.
   */
  prewarm(poolSize: number): void {
    const target = Math.max(0, Math.floor(poolSize));
    if (target < 1) {
      return;
    }
    while (this.#workers.length < target) {
      this.#spawnWorker(target);
    }
    this.#updateWorkerRefState();
  }

  /**
   * Shut down all workers and reject pending tasks. Mainly useful for tests;
   * idle workers are unreferenced and never keep the process alive on their own.
   */
  async terminate(): Promise<void> {
    for (const task of this.#queue) {
      task.reject(new Error("SVGO worker pool terminated"));
    }
    this.#queue.length = 0;
    for (const [, task] of this.#tasks) {
      task.reject(new Error("SVGO worker pool terminated"));
    }
    this.#tasks.clear();
    await Promise.allSettled(this.#workers.map((worker) => worker.terminate()));
    this.#workers.length = 0;
    this.#idle.length = 0;
  }

  /** Hand queued tasks to idle workers, spawning up to `poolSize`. */
  #dispatch(poolSize: number): void {
    while (this.#queue.length > 0) {
      if (this.#idle.length === 0) {
        if (this.#workers.length < poolSize) {
          this.#spawnWorker(poolSize);
          continue;
        }
        break;
      }
      const task = this.#queue.shift() as PoolTask;
      const worker = this.#idle.shift() as Worker;
      task.worker = worker;
      this.#tasks.set(task.id, task);
      try {
        const payload: SvgoTask = { ...task.task, id: task.id };
        worker.postMessage(payload);
      } catch (error) {
        this.#idle.push(worker);
        this.#tasks.delete(task.id);
        task.reject(asError(error));
      }
    }
    this.#updateWorkerRefState();
  }

  /** Settle a task from its worker reply and return the worker to the pool. */
  #onMessage(worker: Worker, poolSize: number): (result: SvgoResult) => void {
    return (result) => {
      const task = this.#tasks.get(result.id);
      if (!task) {
        return;
      }
      this.#tasks.delete(result.id);
      this.#idle.push(worker);
      if (result.error) {
        task.reject(toError(result.error));
      } else {
        task.resolve({
          index: result.index,
          shape: result.shape as Shape,
        });
      }
      this.#dispatch(poolSize);
    };
  }

  /** Reject the task running on a failed worker. */
  #rejectWorkerTask(worker: Worker, error: Error): void {
    for (const [id, task] of this.#tasks) {
      if (task.worker === worker) {
        this.#tasks.delete(id);
        task.reject(error);
        return;
      }
    }
  }

  /** Start one worker and wire its events into the pool. */
  #spawnWorker(poolSize: number): void {
    const worker = new Worker(WORKER_PATH, { execArgv: workerExecArgv() });
    worker.unref();
    worker.on("message", this.#onMessage(worker, poolSize));
    worker.on("error", (error: Error) => {
      this.#rejectWorkerTask(worker, error);
    });
    worker.on("exit", () => {
      this.#rejectWorkerTask(worker, new Error("SVGO worker exited unexpectedly"));
      const workerIndex = this.#workers.indexOf(worker);
      if (workerIndex !== -1) {
        this.#workers.splice(workerIndex, 1);
      }
      const idleIndex = this.#idle.indexOf(worker);
      if (idleIndex !== -1) {
        this.#idle.splice(idleIndex, 1);
      }
      this.#dispatch(poolSize);
    });
    this.#workers.push(worker);
    this.#idle.push(worker);
  }

  /** Keep the process alive only while tasks are pending. */
  #updateWorkerRefState(): void {
    const active = this.#tasks.size > 0;
    for (const worker of this.#workers) {
      if (active) {
        worker.ref();
      } else {
        worker.unref();
      }
    }
  }
}

const pool = new SvgoPool();

/** Queue one SVGO task on the worker pool and resolve its shape. */
export function optimizeInWorker(
  task: Omit<SvgoTask, "id">,
  poolSize: number,
): Promise<{ index: number; shape: Shape }> {
  return pool.optimize(task, poolSize);
}

/** Start idle workers ahead of time (see {@link SvgoPool.prewarm}). */
export function prewarmPool(poolSize: number = resolveWorkerCount()): void {
  pool.prewarm(poolSize);
}

/** Shut down all workers and reject pending tasks. */
export function terminatePool(): Promise<void> {
  return pool.terminate();
}

/**
 * Number of SVGO workers for this run.
 *
 * Explicit `SVGFORGE_SVGO_WORKERS`: `0` disables workers entirely, a
 * positive integer is used as-is. Otherwise the default applies: cores
 * minus one, capped by available memory (`defaultWorkerCount`) so small
 * containers degrade to fewer (or zero) workers instead of OOMing.
 */
export function resolveWorkerCount(environment: NodeJS.ProcessEnv = process.env): number {
  const defaultCount = (): number =>
    defaultWorkerCount({
      cores: availableParallelism(),
      memBytes: availableMemoryBytes(),
    });
  const raw = environment.SVGFORGE_SVGO_WORKERS ?? "";
  if (raw.trim() === "") {
    return defaultCount();
  }
  const configured = Number(raw);
  if (configured === 0) {
    return 0;
  }
  if (Number.isSafeInteger(configured) && configured > 0) {
    return configured;
  }
  return defaultCount();
}
