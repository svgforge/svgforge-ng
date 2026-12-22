import type { SvgforgeConfig } from "../config/schema.ts";
import { ariaPlugin } from "./builtin/aria.ts";
import { containPlugin } from "./builtin/contain.ts";
import { manifestPlugin } from "./builtin/manifest.ts";
import { resvgPlugin } from "./builtin/resvg.ts";
import { sortPlugin } from "./builtin/sort.ts";
import { titlePlugin } from "./builtin/title.ts";
import { typesPlugin } from "./builtin/types.ts";
import { isPluginEnabled } from "./settings.ts";
import type { Plugin } from "./types.ts";

export { isPluginEnabled, pluginSettings } from "./settings.ts";

/**
 * Plugins that ship with svgforge and run by default. They are ordinary
 * `Plugin` objects: same interface as user plugins, appended in front of them
 * so user hooks see their result. The `plugins` config entry toggles any
 * plugin by name (its unique id is the namespace for its settings).
 */
export interface BuiltinPlugin {
  readonly name: string;
  readonly description: string;
  readonly plugin: Plugin;
  readonly defaultEnabled: boolean;
}

/** Shipped plugins with their default enabled state. */
export const BUILTIN_PLUGINS: readonly BuiltinPlugin[] = [
  {
    name: ariaPlugin.name,
    description: "container ARIA defaults for sprites and example figures",
    plugin: ariaPlugin,
    defaultEnabled: true,
  },
  {
    name: manifestPlugin.name,
    description: "icon manifest (id, viewBox, size) next to the sprite",
    plugin: manifestPlugin,
    defaultEnabled: true,
  },
  {
    name: sortPlugin.name,
    description: "sort shapes by id for deterministic output",
    plugin: sortPlugin,
    defaultEnabled: true,
  },
  {
    name: containPlugin.name,
    description: "fit shapes onto one canvas (uniform scale, centered)",
    plugin: containPlugin,
    defaultEnabled: false,
  },
  {
    name: titlePlugin.name,
    description: "prepend a <title> with the shape id when missing",
    plugin: titlePlugin,
    defaultEnabled: true,
  },
  {
    name: resvgPlugin.name,
    description: "measure sources without dimensions via @resvg/resvg-js",
    plugin: resvgPlugin,
    defaultEnabled: false,
  },
  {
    name: typesPlugin.name,
    description: "TypeScript union of icon ids (icons.d.ts) next to the sprite",
    plugin: typesPlugin,
    defaultEnabled: false,
  },
];

/**
 * All built-in plugins plus the user's plugins, filtered by the config.
 * Unknown names and duplicate names are errors: a plugin is addressed by
 * its unique name, so it must exist exactly once.
 */
export function resolvePlugins(
  config: SvgforgeConfig,
  userPlugins: readonly Plugin[] = [],
): Plugin[] {
  const plugins = [...BUILTIN_PLUGINS.map((entry) => entry.plugin), ...userPlugins];
  const names = new Set<string>();
  for (const plugin of plugins) {
    if (names.has(plugin.name)) {
      throw new Error(`duplicate plugin name "${plugin.name}"`);
    }
    names.add(plugin.name);
  }
  for (const name of Object.keys(config.plugins ?? {})) {
    if (!names.has(name)) {
      throw new Error(`unknown plugin "${name}" (known: ${[...names].sort().join(", ")})`);
    }
  }
  const defaults = new Map(BUILTIN_PLUGINS.map((entry) => [entry.name, entry.defaultEnabled]));
  return plugins.filter((plugin) =>
    isPluginEnabled(config, plugin.name, defaults.get(plugin.name) ?? true),
  );
}
