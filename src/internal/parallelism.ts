import { availableParallelism, totalmem } from "node:os";
import { isPositive } from "./guards.ts";

/**
 * Number of CPU cores available to the process.
 *
 * Unlike `os.cpus().length`, `availableParallelism()` respects cgroup limits
 * and CPU affinity, so containers report the cores they actually get.
 */
export function coreCount(cores: number = availableParallelism()): number {
  return Math.max(1, Math.floor(cores));
}

/** cgroup memory limit when the process is constrained, else `undefined`. */
function readConstrainedMemory(): number | undefined {
  try {
    const value = process.constrainedMemory?.();
    return isPositive(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Usable memory in bytes: the cgroup limit when containerized, otherwise
 * total system memory. Unconstrained (astronomic) readings fall back to
 * `totalmem()`.
 */
export function availableMemoryBytes(
  constrained: number | undefined = readConstrainedMemory(),
  total: number = totalmem(),
): number {
  if (constrained !== undefined && constrained < total) {
    return Math.floor(constrained);
  }
  return total;
}

/**
 * Main-thread memory reserve. Measured on the tango set (213 icons,
 * 6.6 MB): ~210 MB peak running fully serially; the budget carries headroom.
 */
export const MAIN_RESERVE_BYTES = 256 * 1024 * 1024;

/** Memory budget per additional SVGO worker (~95 MB measured). */
export const PER_WORKER_BYTES = 128 * 1024 * 1024;

/** CPU and memory available for sizing the worker pool. */
export interface WorkerSizing {
  readonly cores: number;
  readonly memBytes: number;
}

/**
 * Default worker count from CPU *and* RAM: one core stays with the main
 * thread, and each worker needs its budget. Near-zero memory degrades to
 * 0 (fully serial, the leanest mode) instead of risking OOM.
 */
export function defaultWorkerCount({ cores, memBytes }: WorkerSizing): number {
  const byCpu = Math.max(1, coreCount(cores) - 1);
  const byMem = Math.floor((memBytes - MAIN_RESERVE_BYTES) / PER_WORKER_BYTES);
  return Math.max(0, Math.min(byCpu, byMem));
}

/**
 * Number of worker threads for the SVGO pool.
 *
 * One core is deliberately left to the main thread, which keeps parsing and
 * serializing shapes while the workers optimize.
 */
export function svgoWorkerCount(cores?: number): number {
  return Math.max(1, coreCount(cores ?? availableParallelism()) - 1);
}
