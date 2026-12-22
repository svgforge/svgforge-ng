import process from "node:process";

/**
 * Longest possible progress line, including the surrounding brackets and the
 * counter text.
 */
const MAX_LINE_WIDTH = 80;

/**
 * Width reserved for the counter (`9999/9999 (100.0%)`), so the bar keeps
 * the same length while the digit count grows. More than four digits just
 * shrink the bar, as before.
 */
const COUNTER_WIDTH = "9999/9999 (100.0%)".length;

/** Minimal progress sink: set the total, report work, finish the line. */
export interface ProgressBar {
  setTotal(total: number): void;
  update(done: number): void;
  finish(): void;
}

/**
 * Create a terminal progress bar.
 *
 * On interactive terminals the bar is redrawn in place with a carriage return,
 * throttled to keep the terminal responsive. Without a TTY (CI, pipes, log
 * files) nothing is written while running — only a single summary line with
 * the final state is written on finish(), so CI logs stay clean.
 *
 * @param isQuiet Suppress all progress output.
 * @param stream Stream to write to (defaults to stderr).
 */
export function createProgressBar(
  isQuiet = false,
  stream: NodeJS.WriteStream = process.stderr,
): ProgressBar {
  const tty = stream.isTTY === true && !process.env.CI && !isQuiet;
  let lastUpdate = 0;
  let total = 0;
  let processed = 0;

  const formatLine = (value: number): string => {
    const percentage = total === 0 ? 0 : Math.min(1, value / total);
    const text = `${value}/${total} (${(percentage * 100).toFixed(1)}%)`.padEnd(COUNTER_WIDTH);
    const maxWidth = Math.min(MAX_LINE_WIDTH, stream.columns || MAX_LINE_WIDTH);
    const barWidth = Math.max(0, maxWidth - text.length - 3);
    const filled = Math.round(percentage * barWidth);
    const bar = "█".repeat(filled) + "░".repeat(Math.max(0, barWidth - filled));
    return barWidth > 0 ? `[${bar}] ${text}` : text;
  };

  return {
    setTotal(value: number): void {
      total = value;
    },
    update(done: number): void {
      processed = done;
      if (total === 0 || !tty) {
        return;
      }
      const now = Date.now();
      if (processed < total && now - lastUpdate < 8) {
        return;
      }
      lastUpdate = now;
      stream.write(`\r${formatLine(processed)}`);
    },
    finish(): void {
      if (isQuiet) {
        return;
      }
      if (tty) {
        stream.write("\n");
      } else if (total > 0) {
        stream.write(`${formatLine(processed).trimEnd()}\n`);
      }
    },
  };
}
