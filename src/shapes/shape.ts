import { basename } from "node:path";
import { format } from "node:util";
import { escapeXmlAttr } from "../internal/xml.ts";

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
}

/**
 * ID generator: maps a relative shape path (e.g. `actions/address-book-new.svg`)
 * to a shape id. Either a template string containing `%s` (defaults to one, so
 * `"icon-"` behaves like `"icon-%s"`) or a function for full control.
 */
export type IdGenerator = string | ((name: string) => string);

export interface ShapeIdConfig {
  readonly separator: string;
  readonly generator: IdGenerator;
  readonly whitespace: string;
}

export const DEFAULT_SHAPE_ID: ShapeIdConfig = {
  separator: "--",
  generator: "%s",
  whitespace: "_",
};

/**
 * Derive a shape id from a relative path.
 *
 * With a string template the directory parts are joined with `separator`,
 * whitespace is replaced with `whitespace`, the `.svg` extension is dropped
 * and the result is formatted into the template. A function generator receives
 * the relative path unchanged and owns the whole mapping.
 */
export function isValidShapeId(id: string): boolean {
  return id.length > 0 && /^[A-Za-z0-9_.:~-]+$/.test(id);
}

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
  const pathname = config.separator
    ? name.split("/").join(config.separator)
    : name;
  return format(
    template,
    basename(
      pathname.replaceAll(/\s+/g, () => config.whitespace),
      ".svg",
    ),
  );
}

export class ShapeError extends Error {
  readonly file: string;

  constructor(file: string, reason: string) {
    super(`Cannot load shape "${file}" (${reason})`);
    this.name = "ShapeError";
    this.file = file;
  }
}

export function shapeToSvg(shape: Shape): string {
  // Internal SVGO transport document, not sprite output: the optimizer
  // needs a standalone `<svg>` (including root namespace declarations,
  // so `removeEditorsNSData` fires). Sprite markup itself always comes
  // from the files in `templates/`. Namespace values are re-escaped
  // because the XML parser decoded entities when the source was loaded.
  const namespaces = Object.entries(shape.rootNamespaces ?? {})
    .map(([name, value]) => ` ${name}="${escapeXmlAttr(value)}"`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg"${namespaces} viewBox="${shape.viewBox}" width="${shape.width}" height="${shape.height}">${shape.innerSvg}</svg>`;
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
    // Shape ids pass isValidShapeId ([A-Za-z0-9_.:~-]+) before titles are
    // added, so the id is embeddable as text without escaping.
    innerSvg: `<title>${shape.id}</title>${shape.innerSvg}`,
  };
}
