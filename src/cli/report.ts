import process from "node:process";
import { resolveModes } from "../config/schema.ts";
import type { RunResult } from "../pipeline/run.ts";

/**
 * Longest possible summary line.
 */
const MAX_LINE_WIDTH = 80;

/**
 * Number of characters reserved for the left-hand label of a summary line.
 */
const LABEL_WIDTH = 10;

/** Truncate a line to the summary width with an ellipsis. */
function fit(line: string): string {
  return line.length <= MAX_LINE_WIDTH ? line : `${line.slice(0, MAX_LINE_WIDTH - 1)}…`;
}

/** One mode row of the summary. */
export interface SummaryMode {
  readonly mode: string;
  readonly example: boolean;
}

/** Everything the end-of-run summary can show. */
export interface SummaryStats {
  readonly processed: number;
  readonly skipped?: number;
  readonly modes?: readonly SummaryMode[];
  /** Names of the plugins that were active, in run order. */
  readonly plugins?: readonly string[];
  readonly files: number;
  readonly outputs?: readonly string[];
  readonly dest: string;
  readonly elapsedMs: number;
  readonly concurrency?: number;
  readonly cliVersion?: string;
  readonly dryRun?: boolean;
  /** Number of input files dropped as faulty. */
  readonly faulty?: number;
  /** Path of the written faulty-file log. */
  readonly log?: string;
}

/** One-line mode description with its example state. */
function describeMode(mode: SummaryMode): string {
  return `${mode.mode} (example: ${mode.example ? "yes" : "no"})`;
}

/**
 * Format the end-of-run summary as a list of lines.
 */
export function formatSummary(stats: SummaryStats): string[] {
  const extras = [
    stats.skipped ? `${stats.skipped} excluded` : "",
    stats.faulty ? `${stats.faulty} faulty` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const excluded = extras === "" ? "" : ` (${extras})`;
  const modes = (stats.modes ?? []).map(describeMode);
  const versionRow = stats.cliVersion ? [["version", `svgforge-ng ${stats.cliVersion}`]] : [];
  const logRow =
    stats.log !== undefined
      ? [["log", `${stats.log}${stats.faulty ? ` (${stats.faulty} faulty)` : ""}`]]
      : [];
  const concurrency = stats.concurrency ? ` (concurrency ${stats.concurrency})` : "";
  const modeRows: string[][] =
    modes.length === 0
      ? [["modes", "none"]]
      : modes.map((mode, index) => [index === 0 ? "modes" : "", mode]);
  const pluginRow =
    stats.plugins === undefined || stats.plugins.length === 0
      ? []
      : [["plugins", stats.plugins.join(", ")]];
  const entries: string[][] = [
    ["shapes", `${stats.processed} processed${excluded}`],
    ...modeRows,
    ...pluginRow,
    ["output", `${stats.files} file${stats.files === 1 ? "" : "s"} → ${stats.dest}`],
    ...logRow,
    ["elapsed", `${(stats.elapsedMs / 1000).toFixed(2)}s${concurrency}`],
    ...versionRow,
  ];
  return entries.map(([label, value]) => fit(`${label?.padEnd(LABEL_WIDTH)}${value}`));
}

/**
 * Build the end-of-run summary stats from a `RunResult` and start time.
 * Extracted from `cli.ts` so the CLI stays thin.
 */
export function buildRunStats(
  result: RunResult,
  startedAt: number,
  cliVersion: string,
): SummaryStats {
  const stats: SummaryStats = {
    processed: result.processed,
    skipped: result.excluded,
    modes: resolveModes(result.config).map((output) => ({
      mode: output.mode,
      example: output.example !== false,
    })),
    files: result.files.length,
    outputs: result.files,
    plugins: result.plugins,
    dest: result.config.dest,
    elapsedMs: Date.now() - startedAt,
    cliVersion,
    dryRun: result.config.dryRun,
    ...(result.workers > 1 ? { concurrency: result.workers } : {}),
    ...(result.faulty.length > 0 ? { faulty: result.faulty.length } : {}),
    ...(result.logFile !== undefined ? { log: result.logFile } : {}),
  };
  return stats;
}

/**
 * Write the end-of-run summary to the given stream (stderr by default).
 */
export function printSummary(
  stats: SummaryStats,
  stream: NodeJS.WriteStream = process.stderr,
): void {
  for (const line of formatSummary(stats)) {
    stream.write(`${line}\n`);
  }
}
