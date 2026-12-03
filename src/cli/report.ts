import process from "node:process";

/**
 * Longest possible summary line.
 */
const MAX_LINE_WIDTH = 80;

/**
 * Number of characters reserved for the left-hand label of a summary line.
 */
const LABEL_WIDTH = 10;

function fit(line: string): string {
  return line.length <= MAX_LINE_WIDTH
    ? line
    : `${line.slice(0, MAX_LINE_WIDTH - 1)}…`;
}

export interface SummaryMode {
  readonly mode: string;
  readonly example: boolean;
}

export interface SummaryStats {
  readonly processed: number;
  readonly skipped?: number;
  readonly modes?: readonly SummaryMode[];
  readonly files: number;
  readonly outputs?: readonly string[];
  readonly dest: string;
  readonly elapsedMs: number;
  readonly concurrency?: number;
  readonly cliVersion?: string;
  readonly dryRun?: boolean;
}

function describeMode(mode: SummaryMode): string {
  return `${mode.mode} (example: ${mode.example ? "yes" : "no"})`;
}

/**
 * Format the end-of-run summary as a list of lines.
 */
export function formatSummary(stats: SummaryStats): string[] {
  const excluded = stats.skipped ? ` (${stats.skipped} excluded)` : "";
  const modes = (stats.modes ?? []).map(describeMode);
  const versionRow = stats.cliVersion
    ? [["version", `svgforge-ng ${stats.cliVersion}`]]
    : [];
  const concurrency = stats.concurrency
    ? ` (concurrency ${stats.concurrency})`
    : "";
  const modeRows: string[][] =
    modes.length === 0
      ? [["modes", "none"]]
      : modes.map((mode, index) => [index === 0 ? "modes" : "", mode]);
  const entries: string[][] = [
    ["shapes", `${stats.processed} processed${excluded}`],
    ...modeRows,
    [
      "output",
      `${stats.files} file${stats.files === 1 ? "" : "s"} → ${stats.dest}`,
    ],
    ["elapsed", `${(stats.elapsedMs / 1000).toFixed(2)}s${concurrency}`],
    ...versionRow,
  ];
  return entries.map(([label, value]) =>
    fit(`${label?.padEnd(LABEL_WIDTH)}${value}`),
  );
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
