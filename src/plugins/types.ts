import type { SvgforgeConfig } from "../config/schema.ts";
import type { SourceInput } from "../shapes/load.ts";
import type { Shape } from "../shapes/shape.ts";

/** State of the `source:loaded` hook: one input file, before parsing. */
export interface SourceState {
  readonly input: SourceInput;
}

/** Shapes and artifacts flowing through a hook. */
export interface PipelineState {
  readonly shapes: readonly Shape[];
  readonly artifacts: Readonly<Record<string, string>>;
}

/** State type per hook, so each hook is typed independently. */
export interface HookStates {
  "source:loaded": SourceState;
  "shape:loaded": PipelineState;
  "shape:optimized": PipelineState;
  "sprite:rendered": PipelineState;
}

/** Every hook name the pipeline fires. */
export type Hook = keyof HookStates;

/**
 * Read-only input for hooks: the resolved config (defaults, config file and
 * CLI overrides merged), so a plugin can query settings like the active modes.
 */
export interface HookContext {
  readonly config: SvgforgeConfig;
  /** Non-fatal note; the CLI prints it and it lands in `RunResult.warnings`. */
  readonly log?: (message: string) => void;
}

/** Handler for one hook: takes and returns its state type. */
export type HookFn<H extends Hook = Hook> = (
  state: HookStates[H],
  context: HookContext,
) => HookStates[H] | Promise<HookStates[H]>;

/** Named hook collection; a plugin may implement any subset of hooks. */
export interface Plugin {
  readonly name: string;
  readonly hooks: { readonly [H in Hook]?: HookFn<H> };
}

/** A plugin hook threw; keeps the plugin, hook and cause. */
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

/** Validate and return a plugin definition. */
export function definePlugin(plugin: Plugin): Plugin {
  if (plugin.name.length === 0) {
    throw new Error("Plugin must have a name");
  }
  return plugin;
}
