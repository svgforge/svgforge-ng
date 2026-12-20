import { readFile } from "node:fs/promises";
import type { SvgforgeConfig } from "./config/schema.ts";
import { resolveConfig } from "./config/schema.ts";
import { type RunResult, run, sourceTransform } from "./pipeline/run.ts";
import { resolvePlugins } from "./plugins/builtin/registry.ts";
import type { Plugin } from "./plugins/types.ts";
import { loadShapesFromEntries } from "./shapes/load.ts";
import type { Shape, ShapeIdConfig } from "./shapes/shape.ts";
import { DEFAULT_SHAPE_ID } from "./shapes/shape.ts";

/**
 * Stateful builder over the pure pipeline: collect shapes and plugins
 * incrementally, then compile once. The object holds no processing state —
 * `compile()` delegates to `run()`.
 */
export class Spriter {
  readonly config: SvgforgeConfig;
  private readonly entries: { file: string; name: string }[] = [];
  private readonly contents: Record<string, string> = {};
  private readonly plugins: Plugin[] = [];

  constructor(input: unknown, plugins: readonly Plugin[] = []) {
    this.config = resolveConfig(input);
    this.plugins.push(...plugins);
  }

  /**
   * Add one shape: absolute file path, relative name used for the shape id
   * (supports nested ids like `actions/icon.svg`), and the SVG content
   * as string or Buffer. Use `globSync` (or any glob) outside and call
   * `add` per match.
   */
  add(file: string, name: string, svg: string | Buffer): this {
    if (typeof file !== "string" || file.length === 0) {
      throw new Error("Spriter.add: file must be a non-empty path string");
    }
    if (typeof name !== "string" || name.length === 0) {
      throw new Error("Spriter.add: name must be a non-empty string");
    }
    const content =
      typeof svg === "string"
        ? svg
        : Buffer.isBuffer(svg)
          ? svg.toString("utf8")
          : undefined;
    if (content === undefined) {
      throw new Error("Spriter.add: SVG contents must be a string or Buffer");
    }
    this.entries.push({ file, name });
    this.contents[file] = content;
    return this;
  }

  /** Collect a plugin for the next `compile()` (same as constructor plugins). */
  use(plugin: Plugin): this {
    this.plugins.push(plugin);
    return this;
  }

  /** Inspect the loaded shapes (ids, dimensions) before compiling. */
  async shapes(): Promise<readonly Shape[]> {
    const transformSource = sourceTransform(
      resolvePlugins(this.config, this.plugins),
      { config: this.config },
    );
    const loaded = await loadShapesFromEntries(
      this.entries,
      this.idConfig(),
      [],
      this.read,
      transformSource,
    );
    return loaded.shapes;
  }

  /** Run the full pipeline for all added shapes and write the artifacts. */
  async compile(
    overrides: { onProgress?: (done: number, total: number) => void } = {},
  ): Promise<RunResult> {
    return run(this.config, this.plugins, {
      entries: this.entries,
      contents: this.contents,
      ...overrides,
    });
  }

  private idConfig(): ShapeIdConfig {
    return {
      separator: this.config.shape?.id?.separator ?? DEFAULT_SHAPE_ID.separator,
      generator: this.config.shape?.id?.generator ?? DEFAULT_SHAPE_ID.generator,
      whitespace:
        this.config.shape?.id?.whitespace ?? DEFAULT_SHAPE_ID.whitespace,
      sanitize: this.config.shape?.id?.sanitize === true,
    };
  }

  private read = (file: string): Promise<string> => {
    const content = this.contents[file];
    return content !== undefined
      ? Promise.resolve(content)
      : readFile(file, "utf8");
  };
}
