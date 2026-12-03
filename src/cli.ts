#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { z } from "zod";
import { parseCliArgs } from "./cli/args.ts";
import { buildHelp } from "./cli/flags.ts";
import type { InputEntry } from "./cli/inputs.ts";
import { resolveInputs } from "./cli/inputs.ts";
import { createProgressBar } from "./cli/progress.ts";
import { printSummary } from "./cli/report.ts";
import { loadConfigFile } from "./config/loader.ts";
import { resolveModes } from "./config/schema.ts";
import { run } from "./pipeline/run.ts";

const HELP = buildHelp();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

function readVersion(): string {
  try {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version?: unknown };
    return typeof pkg.version === "string" ? pkg.version : "unknown";
  } catch {
    return "unknown";
  }
}

function readVariablesFile(path: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(
      `cannot read variables file "${path}" (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  if (!isRecord(parsed)) {
    throw new Error(`variables file "${path}" must contain a JSON object`);
  }
  return parsed;
}

/** Top-level keys of the svg-sprite/svgforge config format. */
const SVG_SPRITE_CONFIG_KEYS = new Set(["svg", "log"]);

function svgSpriteConfigHint(error: z.ZodError): string {
  const keys = error.issues.flatMap((issue) =>
    issue.code === "unrecognized_keys" ? issue.keys : [],
  );
  if (!keys.some((key) => SVG_SPRITE_CONFIG_KEYS.has(key))) {
    return "";
  }
  return " — svg-sprite/svgforge keys; the schema uses dest, mode and templates (see docs/differences-svg-sprite.md)";
}

function describeError(error: unknown, configPath?: string): string {
  if (error instanceof z.ZodError) {
    const issues = error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ");
    const file = configPath === undefined ? "" : ` "${configPath}"`;
    return `invalid config${file} (${issues})${svgSpriteConfigHint(error)}`;
  }
  return error instanceof Error ? error.message : String(error);
}

let configPath: string | undefined;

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
    for (const warning of inputs.warnings) {
      console.error(`warning: ${warning}`);
    }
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

  for (const warning of result.warnings) {
    console.error(`warning: ${warning}`);
  }

  const stats = {
    processed: result.processed,
    skipped: result.excluded,
    modes: resolveModes(result.config).map((output) => ({
      mode: output.mode,
      example: output.example !== false,
    })),
    files: result.files.length,
    outputs: result.files,
    dest: result.config.dest,
    elapsedMs: Date.now() - startedAt,
    ...(result.workers > 1 ? { concurrency: result.workers } : {}),
    cliVersion: readVersion(),
    dryRun: result.config.dryRun,
  };
  if (json) {
    console.log(JSON.stringify(stats, null, 2));
  } else if (!quiet) {
    printSummary(stats);
  }
} catch (error) {
  console.error(`error: ${describeError(error, configPath)}`);
  process.exit(1);
}
