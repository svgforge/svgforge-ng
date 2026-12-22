import { isAbsolute, normalize, sep } from "node:path";
import { z } from "zod";

/** Supported sprite mode names. */
export const ModeNameSchema = z.enum(["defs", "stack", "symbol", "view"]);
/** One sprite mode name. */
export type ModeName = z.infer<typeof ModeNameSchema>;

const TemplatesSchema = z.strictObject({
  sprite: z.partialRecord(ModeNameSchema, z.string().min(1)).optional(),
  stylesheet: z.partialRecord(ModeNameSchema, z.string().min(1)).optional(),
  example: z.partialRecord(ModeNameSchema, z.string().min(1)).optional(),
  figure: z.partialRecord(ModeNameSchema, z.string().min(1)).optional(),
});

/** Per-mode template overrides, as written in the config file. */
export type TemplatesConfig = z.infer<typeof TemplatesSchema>;

const ModeConfigSchema = z.strictObject({
  sprite: z.string().min(1).optional(),
  example: z
    .union([z.string().min(1), z.literal(true), z.literal(false)])
    .optional(),
});

/** Output settings for one mode. */
export type ModeConfig = z.infer<typeof ModeConfigSchema>;

const ModeMapSchema = z
  .partialRecord(ModeNameSchema, ModeConfigSchema)
  .refine((modes) => Object.keys(modes).length > 0, {
    message: "at least one mode is required",
  });

/** Modes keyed by name; at least one is required. */
export type ModeMap = z.infer<typeof ModeMapSchema>;

/** One mode with resolved output file names. */
export interface ResolvedMode {
  readonly mode: ModeName;
  readonly sprite: string;
  readonly stylesheet: string;
  readonly example: string | false;
}

/**
 * Modes with defaults applied, in config order. File names derive from the
 * sprite name (`icons.svg` → `icons.css`, `icons.html`) so a mode with a
 * custom sprite needs no further keys.
 */
export function resolveModes(
  config: Pick<SvgforgeConfig, "mode">,
): ResolvedMode[] {
  const modes = config.mode ?? DEFAULT_MODES;
  return Object.entries(modes).map(([mode, entry]) => {
    const sprite = resolveFileName(entry.sprite ?? `sprite.${mode}.svg`);
    const base = sprite.endsWith(".svg") ? sprite.slice(0, -4) : sprite;
    const example =
      entry.example === false
        ? false
        : resolveFileName(
            typeof entry.example === "string" ? entry.example : `${base}.html`,
          );
    return {
      mode: mode as ModeName,
      sprite,
      stylesheet: resolveFileName(`${base}.css`),
      example,
    };
  });
}

/**
 * Normalize an output file name and keep it below `dest`: template paths
 * may use subdirectories, but must not climb out or be absolute.
 */
function resolveFileName(name: string): string {
  const normalized = normalize(name);
  if (
    isAbsolute(name) ||
    normalized === ".." ||
    normalized.startsWith(`..${sep}`)
  ) {
    throw new Error(`output file "${name}" must stay inside dest`);
  }
  return normalized;
}

const ShapeIdSchema = z.strictObject({
  separator: z.string().default("--"),
  generator: z
    .union([
      z.string().min(1),
      z.custom<(name: string) => string>(
        (value) => typeof value === "function",
      ),
    ])
    .default("%s"),
  whitespace: z.string().default("_"),
  sanitize: z.boolean().default(false),
});

const PluginSettingsSchema = z.union([
  z.boolean(),
  /** Per-plugin namespace; `enabled` is reserved, the rest is plugin-specific. */
  z.record(z.string(), z.unknown()),
]);

const ConfigObjectSchema = z.strictObject({
  /** Editor autocomplete only; tolerated in config files, never used. */
  $schema: z.string().optional(),
  inputDir: z.string().min(1).optional(),
  dest: z.string().min(1).default("."),
  svgo: z.boolean().default(true),
  svgoOptions: z.unknown().optional(),
  namespaceIds: z.boolean().default(true),
  /** Toggles plugins by name: internal ones and any passed at runtime. */
  plugins: z.record(z.string(), PluginSettingsSchema).optional(),
  variables: z.record(z.string(), z.unknown()).optional(),
  shape: z
    .strictObject({
      id: ShapeIdSchema.optional(),
    })
    .optional(),
  templates: TemplatesSchema.optional(),
  mode: ModeMapSchema.optional(),
  dryRun: z.boolean().default(false),
  /** Path of the faulty-file log; written only when files failed. */
  logFile: z.string().min(1).optional(),
  /** Build from the valid files instead of failing when some inputs are faulty. */
  continueOnError: z.boolean().default(false),
});

const ConfigSchema = ConfigObjectSchema.transform(
  ({ $schema: _schema, ...config }) => config,
);

/** Fully resolved config, defaults applied. */
export type SvgforgeConfig = z.infer<typeof ConfigSchema>;

/**
 * JSON Schema for config files, for editor autocomplete (e.g. VS Code).
 * Emitted to `schema/svgforge-config.schema.json` via `pnpm schema`;
 * reference it from a config file with the `$schema` key (tolerated and
 * ignored at load time).
 *
 * Functions (`shape.id.generator`) and open values (`svgoOptions`,
 * `variables`) have no JSON Schema form; they validate as anything.
 * Functions stay available through `defineConfig` in code.
 * `io: "input"` keeps fields with defaults optional, which is what a config
 * file looks like.
 */
export function configJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(ConfigObjectSchema, {
    unrepresentable: "any",
    io: "input",
  }) as Record<string, unknown>;
}

/** Default mode map: one symbol sprite. */
export const DEFAULT_MODES: ModeMap = { symbol: {} };

/** Type-checked config helper for code-based configs. */
export function defineConfig(
  config: z.input<typeof ConfigSchema>,
): SvgforgeConfig {
  return ConfigSchema.parse(config);
}

/** Validate unknown input and apply every default. */
export function resolveConfig(input: unknown): SvgforgeConfig {
  return ConfigSchema.parse(input);
}
