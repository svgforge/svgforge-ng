import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { SvgforgeConfig } from "../config/schema.ts";
import { compareCodeUnits } from "../internal/compare.ts";
import type { ShapeFault } from "../shapes/shape.ts";
import { ensureDir } from "./write.ts";

/**
 * Display form for log/stderr lines: embedded double quotes would break a
 * semicolon-CSV import of unquoted reason fields, newlines would split lines.
 */
function plain(value: string): string {
  return value.replaceAll('"', "'").replaceAll(/\r?\n/g, " ");
}

/** `"file"; reason` line, display-sanitized. */
function faultLine(fault: ShapeFault): string {
  return `"${plain(fault.file)}"; ${plain(fault.reason)}`;
}

/** Faults sorted by file name. */
function sortByFile(faults: readonly ShapeFault[]): ShapeFault[] {
  return [...faults].sort((a, b) => compareCodeUnits(a.file, b.file));
}

/** Text log body: one `"file"; reason` line per file, sorted by file. */
function formatFaultLog(faults: readonly ShapeFault[]): string {
  return `${sortByFile(faults).map(faultLine).join("\n")}\n`;
}

/** Fault list as `- "file"; reason` lines. */
export function faultLines(faults: readonly ShapeFault[]): string[] {
  return faults.map((fault) => `- ${faultLine(fault)}`);
}

/**
 * Builds the run's single fault-log writer. Closes over `config` and the
 * run's fault list, so later appends are included in the written log.
 */
export function createFaultLogWriter(
  config: Pick<SvgforgeConfig, "logFile" | "dryRun">,
  faulty: readonly ShapeFault[],
): () => Promise<string | undefined> {
  return async () => {
    if (config.logFile === undefined || faulty.length === 0 || config.dryRun) {
      return undefined;
    }
    const target = resolve(config.logFile);
    await ensureDir(dirname(target));
    await writeFile(target, formatFaultLog(faulty), "utf8");
    // Report the path as configured (relative stays relative), like `dest`.
    return config.logFile;
  };
}

/**
 * Write the fault log (when configured) and throw the aggregated error.
 * The log carries the complete fault list even when a subset triggered the
 * abort, so failed runs still leave the full diagnostics behind.
 */
export async function failRun(
  message: string,
  faults: readonly ShapeFault[],
  writeFaultLog: () => Promise<string | undefined>,
): Promise<never> {
  const logFile = await writeFaultLog();
  throw new FaultyFilesError(message, faults, logFile);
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
