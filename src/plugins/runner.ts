import type { Hook, HookContext, PipelineState, Plugin } from "./types.ts";
import { PluginError } from "./types.ts";

export async function runHook(
  plugins: readonly Plugin[],
  hook: Hook,
  state: PipelineState,
  context: HookContext,
): Promise<PipelineState> {
  let current = state;
  for (const plugin of plugins) {
    const fn = plugin.hooks[hook];
    if (fn) {
      try {
        current = await fn(current, context);
      } catch (error) {
        throw new PluginError(plugin.name, hook, error);
      }
    }
  }
  return current;
}
