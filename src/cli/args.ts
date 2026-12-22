import { parseArgs } from "node:util";
import { isRecord } from "../internal/guards.ts";
import { buildParseOptions, FLAGS } from "./flags.ts";

/** Flags and positionals of one CLI invocation. */
export interface ParsedCli {
  /** Config overrides derived from flags with a `configPath`. */
  readonly configOverrides: Record<string, unknown>;
  readonly variablesPath: string | undefined;
  readonly runtime: { quiet: boolean; json: boolean };
  /** Raw positional arguments: .svg files, directories, or glob patterns. */
  readonly positionals: string[];
  readonly configPath: string | undefined;
  /** `--mode` values; replaces the config-file `mode` map. */
  readonly modes: readonly string[] | undefined;
  readonly version: boolean;
  readonly showHelp: boolean;
}

const EMPTY: ParsedCli = {
  configOverrides: {},
  variablesPath: undefined,
  runtime: { quiet: false, json: false },
  positionals: [],
  configPath: undefined,
  modes: undefined,
  version: false,
  showHelp: false,
};

/**
 * Reject segments that would walk the prototype chain instead of an own
 * property. `configPath` values are fixed in the flag table, so this never
 * fires today; it keeps the nested assignment below from being a
 * prototype-pollution vector if a path ever becomes dynamic.
 */
function assertOwnSegment(segment: string): void {
  if (
    segment === "__proto__" ||
    segment === "constructor" ||
    segment === "prototype"
  ) {
    throw new Error(`refusing prototype segment "${segment}" in a config path`);
  }
}

/** Assign `value` at the dotted `path` of `target`, creating objects as needed. */
export function setPath(
  target: Record<string, unknown>,
  path: string,
  value: unknown,
): void {
  const parts = path.split(".");
  for (const part of parts) {
    assertOwnSegment(part);
  }
  let cur: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i] as string;
    const next = cur[part];
    if (!isRecord(next)) {
      cur[part] = {};
    }
    cur = cur[part] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1] as string] = value;
}

/** Parse argv into config overrides, inputs and runtime switches. */
export function parseCliArgs(argv: string[]): ParsedCli {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    strict: true,
    options: buildParseOptions(),
    args: argv,
  });

  if (values.help === true || values.version === true) {
    return {
      ...EMPTY,
      showHelp: values.help === true,
      version: values.version === true,
    };
  }

  for (const flag of FLAGS) {
    if (flag.choices === undefined) continue;
    const value = values[flag.name];
    if (typeof value === "string" && !flag.choices.includes(value)) {
      throw new Error(
        `option "--${flag.name}" must be one of: ${flag.choices.join(", ")}`,
      );
    }
  }

  const configOverrides: Record<string, unknown> = {};
  for (const flag of FLAGS) {
    if (flag.configPath === undefined) continue;
    const value = values[flag.name];
    if (
      typeof value === "string" ||
      typeof value === "boolean" ||
      (Array.isArray(value) && value.length > 0)
    ) {
      setPath(configOverrides, flag.configPath, value);
    }
  }

  // `--mode` replaces the config-file mode map (default file names).
  const modes =
    Array.isArray(values.mode) && values.mode.length > 0
      ? (values.mode as string[])
      : undefined;

  return {
    configOverrides,
    variablesPath:
      typeof values.variables === "string" ? values.variables : undefined,
    runtime: { quiet: values.quiet === true, json: values.json === true },
    positionals,
    configPath: typeof values.config === "string" ? values.config : undefined,
    modes,
    version: false,
    showHelp: false,
  };
}
