import type { SvgforgeConfig } from "../config/schema.ts";
import { isRecord } from "../internal/guards.ts";

/**
 * Whether the `plugins` config entry enables a plugin. `false` disables it;
 * `true`, an object without `enabled: false`, or no entry falls back to the
 * plugin's default (internal plugins: on except resvg; user plugins: on).
 */
export function isPluginEnabled(
  config: SvgforgeConfig,
  name: string,
  defaultEnabled = true,
): boolean {
  const entry = config.plugins?.[name];
  if (entry === undefined) {
    return defaultEnabled;
  }
  if (typeof entry === "boolean") {
    return entry;
  }
  return entry.enabled !== false;
}

/** Per-plugin settings: the object entry, or an empty object. */
export function pluginSettings(
  config: SvgforgeConfig,
  name: string,
): Record<string, unknown> {
  const entry = config.plugins?.[name];
  return isRecord(entry) ? entry : {};
}
