#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { parseCliArgs } from "./cli/args.ts";
import { buildHelp } from "./cli/flags.ts";
import type { InputEntry } from "./cli/inputs.ts";
import { resolveInputs } from "./cli/inputs.ts";
import { createProgressBar } from "./cli/progress.ts";
import { printSummary } from "./cli/report.ts";
import { loadConfigFile } from "./config/loader.ts";
import { resolveModes } from "./config/schema.ts";
import { errorMessage } from "./internal/errors.ts";
import { isRecord } from "./internal/guards.ts";
import { FaultyFilesError, faultLines, run } from "./pipeline/run.ts";
import type { ShapeFault } from "./shapes/shape.ts";

const HELP = buildHelp();

/** Deep-merge CLI overrides onto the config file contents (CLI wins). */
function mergeConfig(
  base: Record<string, unknown>,
  overrides: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    const current = merged[key];
    merged[key] =
      isRecord(current) && isRecord(value)
        ? mergeConfig(current, value)
        : value;
  }
  return merged;
}

/** Package version, suffixed with `-dev` for linked installs. */
function readVersion(): string {
  try {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version?: unknown };
    const version = typeof pkg.version === "string" ? pkg.version : "unknown";
    // `pnpm install-dev` leaves this marker in the linked checkout.
    return existsSync(new URL("../.dev-install", import.meta.url))
      ? `${version}-dev`
      : version;
  } catch {
    return "unknown";
  }
}

/** Read a JSON variables file, requiring an object. */
function readVariablesFile(path: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(
      `cannot read variables file "${path}" (${errorMessage(error)})`,
    );
  }
  if (!isRecord(parsed)) {
    throw new Error(`variables file "${path}" must contain a JSON object`);
  }
  return parsed;
}

/** Top-level keys of the svg-sprite/svgforge config format. */
const SVG_SPRITE_CONFIG_KEYS = new Set(["svg", "log"]);

/** Hint when the config uses svg-sprite/svgforge keys. */
function svgSpriteConfigHint(error: z.ZodError): string {
  const keys = error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys" ? issue.keys : [],
  );
  if (!keys.some((key) => SVG_SPRITE_CONFIG_KEYS.has(key))) {
    return "";
  }
  return " — svg-sprite/svgforge keys; the schema uses dest, mode and templates (see docs/differences-svg-sprite.md)";
}

/** Human-readable error text, with config context for zod errors. */
function describeError(error: unknown, configPath?: string): string {
  if (error instanceof z.ZodError) {
    const file = configPath === undefined ? "" : ` "${configPath}"`;
    return `invalid config${file}:\n${z.prettifyError(error)}${svgSpriteConfigHint(error)}`;
  }
  return errorMessage(error);
}

/** Print the warning block to stderr, if there is anything to warn about. */
function printWarnings(lines: readonly string[]): void {
  if (lines.length === 0) {
    return;
  }
  // Blank line separates the warning block from summary or error output.
  console.error("");
  for (const line of lines) {
    console.error(line);
  }
}

/** Warning block lines: plain warnings, then faulty files as a list. */
function warningLines(
  warnings: readonly string[],
  faulty: readonly ShapeFault[],
): string[] {
  const lines = warnings.map((warning) => `warning: ${warning}`);
  if (faulty.length > 0) {
    const count = `${faulty.length} file${faulty.length === 1 ? "" : "s"}`;
    lines.push(`warning: skipped ${count}:`, ...faultLines(faulty));
  }
  return lines;
}

let configPath: string | undefined;
/** Warnings from before the pipeline (e.g. non-SVG inputs); printed last. */
const earlyWarnings: string[] = [];

try {
  const parsed = parseCliArgs(process.argv.slice(2));
  configPath = parsed.configPath;
  if (parsed.showHelp) {
    console.log(HELP);
    process.exit(0);
  }
  if (parsed.version) {
    console.log(readVersion());
    process.exit(0);
  }

  const fileConfig =
    parsed.configPath === undefined
      ? {}
      : await loadConfigFile(parsed.configPath);
  const config = mergeConfig(fileConfig, parsed.configOverrides);
  if (parsed.modes !== undefined) {
    config.mode = Object.fromEntries(parsed.modes.map((mode) => [mode, {}]));
  }
  if (parsed.variablesPath !== undefined) {
    config.variables = readVariablesFile(parsed.variablesPath);
  }

  let entries: InputEntry[] | undefined;
  if (parsed.positionals.length > 0) {
    const inputs = await resolveInputs(parsed.positionals);
    earlyWarnings.push(...inputs.warnings);
    entries = inputs.entries;
  } else if (typeof config.inputDir !== "string") {
    throw new Error(
      'expected input files, directories or glob patterns (or "inputDir" in the config file); see --help',
    );
  }

  const { quiet, json } = parsed.runtime;
  const progress = createProgressBar(quiet || json);
  const startedAt = Date.now();
  const result = await run(config, [], {
    ...(entries !== undefined ? { entries } : {}),
    onProgress: (done, total) => {
      progress.setTotal(total);
      progress.update(done);
    },
  });
  progress.finish();

  const stats = {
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
    ...(result.workers > 1 ? { concurrency: result.workers } : {}),
    ...(result.faulty.length > 0 ? { faulty: result.faulty.length } : {}),
    ...(result.logFile === undefined ? {} : { log: result.logFile }),
    cliVersion: readVersion(),
    dryRun: result.config.dryRun,
  };
  if (json) {
    console.log(JSON.stringify(stats, null, 2));
  } else if (!quiet) {
    printSummary(stats);
  }
  // Warnings trail the summary (or JSON): the result line stays the focus,
  // the list of skipped inputs reads as a footnote regardless of size.
  printWarnings(
    warningLines([...earlyWarnings, ...result.warnings], result.faulty),
  );
} catch (error) {
  console.error(`error: ${describeError(error, configPath)}`);
  if (error instanceof FaultyFilesError && error.logFile !== undefined) {
    console.error(`log: ${error.logFile}`);
  }
  printWarnings(warningLines(earlyWarnings, []));
  process.exit(1);
}
