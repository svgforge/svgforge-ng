import { pluginSettings } from "../settings.ts";
import type { Plugin, SourceState } from "../types.ts";
import { definePlugin } from "../types.ts";

export interface RenderedSize {
  readonly width: number;
  readonly height: number;
}

/** Measure an SVG source; `undefined` means "cannot measure, leave it". */
export type Measure = (xml: string) => Promise<RenderedSize | undefined>;

/** The slice of the resvg API this plugin uses. */
interface ResvgInstance {
  render(): RenderedSize;
}
interface ResvgConstructor {
  new (svg: string): ResvgInstance;
}

// Optional peer dependency: the specifier stays dynamic so TypeScript does
// not require the package in the dev install. It resolves at runtime when a
// consumer has it installed.
const RESVG_MODULE = "@resvg/resvg-js";

/**
 * Render with `@resvg/resvg-js` (peer dependency, imported lazily). A missing
 * package or an unrenderable source returns `undefined`: the parser then
 * reports the file as faulty with its usual reason.
 */
async function measureWithResvg(
  xml: string,
): Promise<RenderedSize | undefined> {
  try {
    const { Resvg } = (await import(RESVG_MODULE)) as {
      Resvg: ResvgConstructor;
    };
    return new Resvg(xml).render();
  } catch {
    return undefined;
  }
}

function rootTag(xml: string): string | undefined {
  return /<svg\b[^>]*>/.exec(xml)?.[0];
}

function attr(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
}

function length(value: string | undefined): number | undefined {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/.exec(value ?? "");
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/**
 * Only sources without a viewBox and without a complete numeric size need
 * measuring; with either one the parser derives both dimensions.
 */
function needsSize(xml: string): boolean {
  const tag = rootTag(xml);
  if (tag === undefined || attr(tag, "viewBox") !== undefined) {
    return false;
  }
  return (
    length(attr(tag, "width")) === undefined ||
    length(attr(tag, "height")) === undefined
  );
}

/** Add the missing `width`/`height` attributes to the root tag. */
function withSize(xml: string, size: RenderedSize): string {
  const tag = rootTag(xml);
  if (tag === undefined) {
    return xml;
  }
  const attrs = [
    attr(tag, "width") === undefined ? ` width="${size.width}"` : "",
    attr(tag, "height") === undefined ? ` height="${size.height}"` : "",
  ].join("");
  const patched = tag.endsWith("/>")
    ? tag.replace(/\/>$/, `${attrs}/>`)
    : tag.replace(/>$/, `${attrs}>`);
  const start = xml.indexOf(tag);
  return xml.slice(0, start) + patched + xml.slice(start + tag.length);
}

/**
 * Fills in dimensions that the source does not declare, by rendering it.
 * Runs on `source:loaded`, before parsing. `@resvg/resvg-js` is a peer
 * dependency, so builds without it keep the parser's usual error; a
 * `measure` function in `plugins.resvg` replaces the renderer.
 */
export const resvgPlugin: Plugin = definePlugin({
  name: "resvg",
  hooks: {
    "source:loaded": async (state: SourceState, context) => {
      const { input } = state;
      if (!needsSize(input.xml)) {
        return state;
      }
      const configured = pluginSettings(context.config, "resvg").measure;
      const measure: Measure =
        typeof configured === "function"
          ? (configured as Measure)
          : measureWithResvg;
      const size = await measure(input.xml);
      if (size === undefined) {
        return state;
      }
      return { input: { ...input, xml: withSize(input.xml, size) } };
    },
  },
});
