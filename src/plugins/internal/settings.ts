import type { SvgforgeConfig } from "../../config/schema.ts";

/**
 * Whether the `plugins` config entry enables a plugin. `false` disables it;
 * `true`, an object without `enabled: false`, or no entry keeps it on.
 */
export function isPluginEnabled(config: SvgforgeConfig, name: string): boolean {
  const entry = config.plugins?.[name];
  if (entry === undefined) {
    return true;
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
  return typeof entry === "object" ? entry : {};
}
