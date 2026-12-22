import { basename } from "node:path";
import { format } from "node:util";
import { escapeXmlAttr } from "../internal/xml.ts";

/** One loaded SVG shape: geometry, inner markup and root attributes. */
export interface Shape {
  readonly id: string;
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly innerSvg: string;
  /**
   * Namespace declarations (`xmlns:*`) from the source root element.
   * Transport for SVGO: the editor-namespace plugin only strips prefixes
   * declared on `<svg>`, so they must survive until optimization.
   */
  readonly rootNamespaces?: Readonly<Record<string, string>>;
  /**
   * Non-structural attributes from the source root `<svg>` (paint, stroke,
   * class, style, role, aria-*, preserveAspectRatio, …). Carried through the
   * pipeline and applied to the sprite's per-shape root element so icons that
   * set fill/stroke on the root keep rendering. `xmlns*`, `viewBox`, `width`,
   * `height`, `id` and `version` are handled separately and excluded here.
   */
  readonly rootAttrs?: Readonly<Record<string, string>>;
}

/**
 * ID generator: maps a relative shape path (e.g. `actions/address-book-new.svg`)
 * to a shape id. Either a template string containing `%s` (defaults to one, so
 * `"icon-"` behaves like `"icon-%s"`) or a function for full control.
 */
export type IdGenerator = string | ((name: string) => string);

/** How shape ids are derived from input names. */
export interface ShapeIdConfig {
  readonly separator: string;
  readonly generator: IdGenerator;
  readonly whitespace: string;
  /** Sanitize names to plain ASCII ids (`[a-z0-9-]`), one segment at a time. */
  readonly sanitize?: boolean;
}

/** Default id options: `--` separator, `_` for whitespace, no sanitizing. */
export const DEFAULT_SHAPE_ID: ShapeIdConfig = {
  separator: "--",
  generator: "%s",
  whitespace: "_",
  sanitize: false,
};

/** Shape id options with defaults applied (config may set only some). */
export function resolveShapeIdConfig(
  partial?: Partial<ShapeIdConfig>,
): ShapeIdConfig {
  return {
    separator: partial?.separator ?? DEFAULT_SHAPE_ID.separator,
    generator: partial?.generator ?? DEFAULT_SHAPE_ID.generator,
    whitespace: partial?.whitespace ?? DEFAULT_SHAPE_ID.whitespace,
    sanitize: partial?.sanitize === true,
  };
}

/**
 * Letters NFKD decomposition cannot fold to ASCII.
 */
const SANITIZE_FOLDINGS: ReadonlyArray<readonly [string, string]> = [
  ["ß", "ss"],
  ["æ", "ae"],
  ["œ", "oe"],
  ["ø", "o"],
  ["đ", "d"],
  ["ð", "d"],
  ["þ", "th"],
  ["ł", "l"],
];

/** Fold one path segment to a lowercase ASCII slug. */
function sanitizeSegment(segment: string): string {
  let text = segment
    .normalize("NFKD")
    .replaceAll(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  for (const [from, to] of SANITIZE_FOLDINGS) {
    text = text.replaceAll(from, to);
  }
  // Collapse runs first, then trim at most one leading/trailing dash by
  // index: a regex like /^-+|-+$/ backtracks quadratically on long dash runs.
  const slug = text.replaceAll(/[^a-z0-9]+/g, "-");
  const start = slug.startsWith("-") ? 1 : 0;
  const end = slug.endsWith("-") ? slug.length - 1 : slug.length;
  return slug.slice(start, end);
}

/**
 * A shape id is a fragment identifier and an XML `id` attribute: Unicode
 * letters and digits plus `_.:~-`, and no leading digit (NCName start).
 * Names must be NFC-normalized (decomposed combining marks are not letters).
 */
export function isValidShapeId(id: string): boolean {
  return /^(?!\p{N})[\p{L}\p{N}_.:~-]+$/u.test(id);
}

/**
 * Derive a shape id from a relative path.
 *
 * With a string template the directory parts are joined with `separator`,
 * whitespace is replaced with `whitespace`, the `.svg` extension is dropped
 * and the result is formatted into the template. With `sanitize` every path
 * segment becomes a plain ASCII id (`[a-z0-9]`, `-` for the rest, folded
 * diacritics) before the segments are joined. A function generator receives
 * the relative path unchanged and owns the whole mapping.
 */
export function shapeId(
  name: string,
  config: ShapeIdConfig = DEFAULT_SHAPE_ID,
): string {
  if (typeof config.generator === "function") {
    return config.generator(name);
  }
  const template = config.generator.includes("%s")
    ? config.generator
    : `${config.generator}%s`;
  if (config.sanitize) {
    const parts = name
      .replace(/\.svg$/, "")
      .split("/")
      .map(sanitizeSegment)
      .filter(Boolean);
    return format(template, parts.join(config.separator));
  }
  const pathname = config.separator
    ? name.split("/").join(config.separator)
    : name;
  // Compose to NFC so decomposed file names (e.g. macOS NFD) yield ids
  // whose accented letters are single `\p{L}` code points, not base + mark.
  return format(
    template,
    basename(
      pathname.replaceAll(/\s+/g, () => config.whitespace),
      ".svg",
    ),
  ).normalize("NFC");
}

/**
 * Split a shape id at its `~` pseudo separator: `icon~hover` becomes the CSS
 * class id `icon` and the pseudo class `:hover`.
 */
export function splitShapeId(id: string): {
  readonly cssId: string;
  readonly pseudoClass: string;
} {
  const [base, state] = id.split("~");
  return { cssId: base ?? id, pseudoClass: state ? `:${state}` : "" };
}

/** A faulty input file: which file and why it could not be used. */
export interface ShapeFault {
  readonly file: string;
  readonly reason: string;
}

/** A single input file could not be used; carries the file and reason. */
export class ShapeError extends Error {
  readonly file: string;
  readonly reason: string;

  constructor(file: string, reason: string) {
    super(`Cannot load shape "${file}" (${reason})`);
    this.name = "ShapeError";
    this.file = file;
    this.reason = reason;
  }
}

/**
 * Serialize attributes as ` name="value"` chunks (leading space each), XML
 * escaped. Empty string when there are none, so templates can append it
 * directly after the last fixed attribute.
 */
export function serializeAttrs(
  attrs: Readonly<Record<string, string>> | undefined,
): string {
  if (attrs === undefined) {
    return "";
  }
  return Object.entries(attrs)
    .map(([name, value]) => ` ${name}="${escapeXmlAttr(value)}"`)
    .join("");
}

/** Rebuild a standalone `<svg>` document from a shape (SVGO transport). */
export function shapeToSvg(shape: Shape): string {
  // Internal SVGO transport document, not sprite output: the optimizer
  // needs a standalone `<svg>` (including root namespace declarations,
  // so `removeEditorsNSData` fires). Sprite markup itself always comes
  // from the files in `templates/`. Namespace values are re-escaped
  // because the XML parser decoded entities when the source was loaded.
  const namespaces = Object.entries(shape.rootNamespaces ?? {})
    .map(([name, value]) => ` ${name}="${escapeXmlAttr(value)}"`)
    .join("");
  // Root attributes ride along so SVGO sees the real paint context (else
  // `removeUselessStrokeAndFill` strips child stroke/fill it deems unused).
  const attrs = serializeAttrs(shape.rootAttrs);
  return `<svg xmlns="http://www.w3.org/2000/svg"${namespaces}${attrs} viewBox="${shape.viewBox}" width="${shape.width}" height="${shape.height}">${shape.innerSvg}</svg>`;
}

/**
 * Prepend an accessible `<title>` from the shape id unless the shape already
 * has one.
 */
export function ensureTitle(shape: Shape): Shape {
  if (/<title[\s>]/i.test(shape.innerSvg)) {
    return shape;
  }
  return {
    ...shape,
    // Shape ids pass isValidShapeId (Unicode letters/digits plus ._:~-)
    // before titles are
    // added, so the id is embeddable as text without escaping.
    innerSvg: `<title>${shape.id}</title>${shape.innerSvg}`,
  };
}
