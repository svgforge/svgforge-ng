import type { Shape } from "../shapes/shape.ts";

export type Hook = "shape:loaded" | "shape:optimized" | "sprite:rendered";

export interface PipelineState {
  readonly shapes: readonly Shape[];
  readonly artifacts: Readonly<Record<string, string>>;
}

export type HookFn = (
  state: PipelineState,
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
