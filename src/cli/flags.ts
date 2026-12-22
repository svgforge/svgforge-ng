/**
 * Single source of truth for CLI flags: parseArgs options, help text, and
 * config mapping. `args.ts` derives parsing and config overrides from here;
 * adding a flag means adding one row.
 *
 * Per-mode details (templates, file names) are config-file only — the CLI
 * stays minimal by design.
 */

export type FlagType = "string" | "boolean";

/** One CLI flag: parsing, help text and config mapping in one row. */
export interface FlagDef {
  readonly name: string;
  readonly type: FlagType;
  readonly short?: string;
  readonly multiple?: boolean;
  readonly desc: string;
  /** Dotted config path this flag overrides (e.g. "dest", "shape.id.separator"). */
  readonly configPath?: string;
  /** Restrict string values to these choices. */
  readonly choices?: readonly string[];
}

/** Every supported flag, in help order. */
export const FLAGS: readonly FlagDef[] = [
  { name: "help", type: "boolean", short: "h", desc: "show this help" },
  { name: "version", type: "boolean", desc: "print the version and exit" },
  {
    name: "mode",
    type: "string",
    short: "m",
    multiple: true,
    desc: "sprite mode: view, defs, symbol, stack (repeatable; default: symbol)",
  },
  {
    name: "dest",
    type: "string",
    short: "D",
    desc: "output directory (default: .)",
    configPath: "dest",
  },
  {
    name: "config",
    type: "string",
    short: "C",
    desc: "JSON/JSONC config file (see schema/svgforge-config.schema.json)",
  },
  {
    name: "svgo",
    type: "boolean",
    desc: "enable SVGO optimization (default: enabled)",
    configPath: "svgo",
  },
  {
    name: "namespace-ids",
    type: "boolean",
    desc: "namespace inner ids per shape (default: enabled)",
    configPath: "namespaceIds",
  },
  {
    name: "quiet",
    type: "boolean",
    short: "q",
    desc: "suppress progress and summary output",
  },
  { name: "json", type: "boolean", desc: "print the result summary as JSON" },
  {
    name: "dry-run",
    type: "boolean",
    short: "n",
    desc: "resolve and report outputs without writing files",
    configPath: "dryRun",
  },
  {
    name: "log-file",
    type: "string",
    desc: 'write faulty input files to this log file ("file"; reason per line)',
    configPath: "logFile",
  },
  {
    name: "continue-on-error",
    type: "boolean",
    desc: "build the sprite from the valid files instead of failing on faulty ones",
    configPath: "continueOnError",
  },
  {
    name: "variables",
    type: "string",
    desc: "JSON file with custom Vento template variables",
  },
  {
    name: "shape-id-separator",
    type: "string",
    desc: 'directory separator in shape ids (default: "--")',
    configPath: "shape.id.separator",
  },
  {
    name: "shape-id-generator",
    type: "string",
    desc: 'shape id template (%s = id, default: "%s")',
    configPath: "shape.id.generator",
  },
  {
    name: "shape-id-whitespace",
    type: "string",
    desc: 'replacement for whitespace in shape ids (default: "_")',
    configPath: "shape.id.whitespace",
  },
  {
    name: "shape-id-sanitize",
    type: "boolean",
    desc: "sanitize names to plain [a-z0-9-] ids (folds accents, drops + . ~ etc.)",
    configPath: "shape.id.sanitize",
  },
  {
    name: "shape-id-pseudo",
    type: "string",
    desc: "pseudo separator for state ids (only ~ supported, which is the built-in default)",
    choices: ["~"],
  },
];

/** `parseArgs` option table derived from {@link FLAGS}. */
export function buildParseOptions(): Record<
  string,
  { type: FlagType; multiple?: boolean; short?: string }
> {
  const options: Record<
    string,
    { type: FlagType; multiple?: boolean; short?: string }
  > = {};
  for (const flag of FLAGS) {
    options[flag.name] = {
      type: flag.type,
      ...(flag.multiple === true ? { multiple: true } : {}),
      ...(flag.short !== undefined ? { short: flag.short } : {}),
    };
  }
  return options;
}

/** Long options use `--name=VALUE`, short aliases `-X VALUE`. */
export function buildHelp(): string {
  const labels = FLAGS.map((flag) => {
    const value = flag.type === "string" ? "=VALUE" : "";
    const long = `--${flag.name}${value}`;
    if (flag.short === undefined) return long;
    return `${long}, -${flag.short}${value === "" ? "" : " VALUE"}`;
  });
  const width = Math.max(...labels.map((label) => label.length));
  const lines = FLAGS.map((flag, index) =>
    `  ${(labels[index] as string).padEnd(width)}  ${flag.desc}`.trimEnd(),
  );

  return `Usage: svgforge-ng [options] <inputs...>

Build SVG sprites from .svg files, directories, or glob patterns.
The "./" marker in a glob sets the base for shape names:
  svgforge-ng "assets/./*.svg"    →  name "logo.svg" → id "logo"
  svgforge-ng "assets/**/*.svg"   →  name "assets/deep/logo.svg" → id "assets--deep--logo"

Per-mode templates and output names are configured via --config=FILE (JSON/JSONC).

Options:
${lines.join("\n")}`;
}
