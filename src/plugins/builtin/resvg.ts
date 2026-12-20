import { startTagEnd } from "../../internal/xml.ts";
import { pluginSettings } from "../settings.ts";
import type { Plugin, SourceState } from "../types.ts";
import { definePlugin } from "../types.ts";

export interface RenderedSize {
  readonly width: number;
  readonly height: number;
}

/** Measure an SVG source; `undefined` means "cannot measure, leave it". */
export type Measure = (xml: string) => Promise<RenderedSize | undefined>;

function isMeasure(value: unknown): value is Measure {
  return typeof value === "function";
}

/** The slice of the resvg API this plugin uses. */
interface ResvgInstance {
  readonly width: number;
  readonly height: number;
}
interface ResvgConstructor {
  new (svg: string): ResvgInstance;
}

// Optional peer dependency: the specifier stays dynamic so TypeScript does
// not require the package in the dev install. It resolves at runtime when a
// consumer has it installed.
const RESVG_MODULE = "@resvg/resvg-js";

let resvgModule: Promise<{ Resvg: ResvgConstructor } | undefined> | undefined;

/** Resolve the optional package once; a failed import stays cached too. */
function loadResvg(): Promise<{ Resvg: ResvgConstructor } | undefined> {
  resvgModule ??= import(RESVG_MODULE).then(
    (mod) => mod as { Resvg: ResvgConstructor },
    () => undefined,
  );
  return resvgModule;
}

/**
 * Measure with `@resvg/resvg-js` (peer dependency, imported lazily). resvg
 * lays the source out itself: it resolves units the parser does not accept
 * (`em`, `%`, `pt`) and falls back to the content bounding box when the source
 * has no size at all. Reading `width`/`height` skips rasterization. A missing
 * package or an unrenderable source returns `undefined`: the parser then
 * reports the file as faulty with its usual reason.
 */
async function measureWithResvg(
  xml: string,
): Promise<RenderedSize | undefined> {
  try {
    const resvg = await loadResvg();
    if (resvg === undefined) {
      return undefined;
    }
    const layout = new resvg.Resvg(xml);
    return { width: layout.width, height: layout.height };
  } catch {
    return undefined;
  }
}

interface RootTag {
  readonly start: number;
  readonly end: number;
  readonly tag: string;
}

/** First `<svg>` start tag; its end is found quote-aware. */
function rootTag(xml: string): RootTag | undefined {
  const start = xml.indexOf("<svg");
  if (start === -1) {
    return undefined;
  }
  const end = startTagEnd(xml, start);
  if (end === -1) {
    return undefined;
  }
  return { start, end, tag: xml.slice(start, end + 1) };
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
  const root = rootTag(xml);
  if (root === undefined || attr(root.tag, "viewBox") !== undefined) {
    return false;
  }
  return (
    length(attr(root.tag, "width")) === undefined ||
    length(attr(root.tag, "height")) === undefined
  );
}

/** Add the missing `width`/`height` attributes to the root tag. */
function withSize(xml: string, size: RenderedSize): string {
  const root = rootTag(xml);
  if (root === undefined) {
    return xml;
  }
  const attrs = [
    attr(root.tag, "width") === undefined ? ` width="${size.width}"` : "",
    attr(root.tag, "height") === undefined ? ` height="${size.height}"` : "",
  ].join("");
  const patched = root.tag.endsWith("/>")
    ? root.tag.replace(/\/>$/, `${attrs}/>`)
    : root.tag.replace(/>$/, `${attrs}>`);
  return xml.slice(0, root.start) + patched + xml.slice(root.end + 1);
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
      const measure = isMeasure(configured) ? configured : measureWithResvg;
      const size = await measure(input.xml);
      if (size === undefined) {
        return state;
      }
      return { input: { ...input, xml: withSize(input.xml, size) } };
    },
  },
});
