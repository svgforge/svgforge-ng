import type { Hook, PipelineState, Plugin } from "./types.ts";
import { PluginError } from "./types.ts";

export async function runHook(
  plugins: readonly Plugin[],
  hook: Hook,
  state: PipelineState,
): Promise<PipelineState> {
  let current = state;
  for (const plugin of plugins) {
    const fn = plugin.hooks[hook];
    if (fn) {
      try {
        current = await fn(current);
      } catch (error) {
        throw new PluginError(plugin.name, hook, error);
      }
    }
  }
  return current;
}
