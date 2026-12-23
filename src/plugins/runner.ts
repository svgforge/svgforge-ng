import type { Hook, HookContext, HookStates, Plugin } from "./types.ts";
import { PluginError } from "./types.ts";

/** Run one hook through every plugin, threading state in order. */
export async function runHook<H extends Hook>(
  plugins: readonly Plugin[],
  hook: H,
  state: HookStates[H],
  context: HookContext,
): Promise<HookStates[H]> {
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
