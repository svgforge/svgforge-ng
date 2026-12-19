import type { SvgforgeConfig } from "../config/schema.ts";
import type { Shape } from "../shapes/shape.ts";

export type Hook = "shape:loaded" | "shape:optimized" | "sprite:rendered";

export interface PipelineState {
  readonly shapes: readonly Shape[];
  readonly artifacts: Readonly<Record<string, string>>;
}

/**
 * Read-only input for hooks: the resolved config (defaults, config file and
 * CLI overrides merged), so a plugin can query settings like the active modes.
 */
export interface HookContext {
  readonly config: SvgforgeConfig;
}

export type HookFn = (
  state: PipelineState,
  context: HookContext,
) => PipelineState | Promise<PipelineState>;

export interface Plugin {
  readonly name: string;
  readonly hooks: Partial<Record<Hook, HookFn>>;
}

export class PluginError extends Error {
  readonly plugin: string;
  readonly hook: Hook;

  constructor(plugin: string, hook: Hook, cause: unknown) {
    super(
      `Plugin "${plugin}" failed in hook "${hook}" (${cause instanceof Error ? cause.message : cause})`,
      { cause },
    );
    this.name = "PluginError";
    this.plugin = plugin;
    this.hook = hook;
  }
}

export function definePlugin(plugin: Plugin): Plugin {
  if (plugin.name.length === 0) {
    throw new Error("Plugin must have a name");
  }
  return plugin;
}
