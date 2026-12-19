import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { unescapeXmlAttr } from "../internal/xml.ts";
import type { Shape, ShapeIdConfig } from "./shape.ts";
import { DEFAULT_SHAPE_ID, ShapeError, shapeId } from "./shape.ts";

/**
 * Root attributes handled elsewhere (dimensions, identity, namespaces) or
 * irrelevant to the sprite; everything else on the source `<svg>` is kept as
 * `rootAttrs` so root-level paint/stroke/aria/class survive.
 */
const STRUCTURAL_ROOT_ATTRS = new Set([
  "xmlns",
  "viewBox",
  "width",
  "height",
  "id",
  "version",
]);

function isStructuralAttr(name: string): boolean {
  return STRUCTURAL_ROOT_ATTRS.has(name) || name.startsWith("xmlns:");
}

function parseLength(value: string | null): number | undefined {
  if (value === null) {
    return undefined;
  }
  const match = /^\s*(\d+(?:\.\d+)?)\s*(px)?\s*$/.exec(value);
  if (!match || match[1] === undefined) {
    return undefined;
  }
  return Number(match[1]);
}

function parseViewBox(
  value: string | null,
): { width: number; height: number } | undefined {
  if (value === null) {
    return undefined;
  }
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return undefined;
  }
  const width = parts[2];
  const height = parts[3];
  if (
    width === undefined ||
    height === undefined ||
    width <= 0 ||
    height <= 0
  ) {
    return undefined;
  }
  return { width, height };
}

function parseXml(file: string, xml: string, problems: string[]) {
  try {
    return new DOMParser({
      onError: (level: string, message: string) => {
        problems.push(`${level}: ${message}`);
      },
    }).parseFromString(xml, "image/svg+xml");
  } catch (error) {
    throw new ShapeError(
      file,
      error instanceof Error ? error.message : String(error),
    );
  }
}

function parseDocument(file: string, xml: string) {
  const problems: string[] = [];
  const doc = parseXml(file, xml, problems);
  if (problems.length > 0) {
    throw new ShapeError(file, problems.join("; "));
  }
  const root = doc.documentElement;
  if (root?.tagName !== "svg") {
    throw new ShapeError(file, "root element is not <svg>");
  }
  return root;
}

export function parseShape(file: string, xml: string): Shape {
  return parseNamedShape(file, file, DEFAULT_SHAPE_ID, xml);
}

/**
 * Index of the `>` closing the root tag, skipping quoted attribute values
 * (`>` is legal unescaped inside them).
 */
function rootTagEnd(xml: string): number {
  let quote: string | undefined;
  for (let index = 0; index < xml.length; index++) {
    const char = xml[index];
    if (quote !== undefined) {
      if (char === quote) {
        quote = undefined;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ">") {
      return index;
    }
  }
  return -1;
}

/**
 * Extract a shape from SVGO output without a DOM round-trip. SVGO emits
 * well-formed XML, so the root tag is sliced off by string offsets instead
 * of parsing (saves one xmldom document per shape — the largest transient
 * garbage chunk in big runs). Dimensions fall back to the input shape:
 * no SVGO plugin changes the canvas size, but `removeDimensions` (custom
 * configs) may drop the attributes.
 */
export function parseOptimizedShape(shape: Shape, xml: string): Shape {
  const openEnd = rootTagEnd(xml);
  const closeStart = xml.lastIndexOf("</svg>");
  if (openEnd === -1 || closeStart === -1 || closeStart <= openEnd) {
    return { ...parseShape(`<shape:${shape.id}>`, xml), id: shape.id };
  }
  const rootTag = xml.slice(0, openEnd + 1);
  // Exact attribute names: a plain `${name}="` search would read
  // `stroke-width` as `width`.
  const attrs: Record<string, string> = {};
  for (const [, name, value] of rootTag.matchAll(/ ([^\s=/>]+)="([^"]*)"/g)) {
    if (name !== undefined && value !== undefined) {
      attrs[name] = value;
    }
  }
  const attr = (name: string): string | undefined => attrs[name];
  const rawViewBox = attr("viewBox");
  const box = parseViewBox(rawViewBox ?? null);
  const attrWidth = parseLength(attr("width") ?? null);
  const attrHeight = parseLength(attr("height") ?? null);
  const width = attrWidth ?? box?.width ?? shape.width;
  const height = attrHeight ?? box?.height ?? shape.height;
  const viewBox =
    rawViewBox ?? (box ? `0 0 ${box.width} ${box.height}` : shape.viewBox);
  // Root namespace declarations come from the SVGO output root (post-strip),
  // not from the input: editor prefixes are already gone here.
  const rootNamespaces: Record<string, string> = {};
  // Whatever non-structural attributes SVGO left on the root (it may move
  // some onto children or drop defaults). Values are entity-decoded so the
  // record stays consistent with the DOM path and re-escapes cleanly.
  const rootAttrs: Record<string, string> = {};
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith("xmlns:")) {
      rootNamespaces[name] = value;
    } else if (!isStructuralAttr(name)) {
      rootAttrs[name] = unescapeXmlAttr(value);
    }
  }
  return {
    id: shape.id,
    viewBox,
    width,
    height,
    innerSvg: xml
      .slice(openEnd + 1, closeStart)
      .replaceAll(/ xmlns(?::[^\s=]+)?="[^"]*"/g, ""),
    ...(Object.keys(rootNamespaces).length > 0 ? { rootNamespaces } : {}),
    ...(Object.keys(rootAttrs).length > 0 ? { rootAttrs } : {}),
  };
}

export function parseNamedShape(
  file: string,
  name: string,
  idConfig: ShapeIdConfig,
  xml: string,
): Shape {
  const root = parseDocument(file, xml);
  const box = parseViewBox(root.getAttribute("viewBox"));
  const attrWidth = parseLength(root.getAttribute("width"));
  const attrHeight = parseLength(root.getAttribute("height"));
  const width = attrWidth ?? box?.width;
  const height = attrHeight ?? box?.height;
  if (width === undefined || height === undefined) {
    throw new ShapeError(
      file,
      "cannot determine dimensions (need viewBox or width/height)",
    );
  }

  const serializer = new XMLSerializer();
  const parts: string[] = [];
  const children = root.childNodes;
  for (let index = 0; index < children.length; index++) {
    const child = children[index];
    if (child) {
      parts.push(serializer.serializeToString(child));
    }
  }

  // Preserve root namespace declarations for the SVGO transport:
  // `removeEditorsNSData` only strips prefixes declared via `xmlns:*`
  // on `<svg>`. Without them editor attributes survive optimization.
  // Non-structural root attributes (fill, stroke, class, aria, …) are kept
  // separately so they reach the sprite's per-shape root element.
  const rootNamespaces: Record<string, string> = {};
  const rootAttrs: Record<string, string> = {};
  const attrs = root.attributes;
  for (let index = 0; index < attrs.length; index++) {
    const attr = attrs.item(index);
    if (!attr) {
      continue;
    }
    if (attr.name.startsWith("xmlns:")) {
      rootNamespaces[attr.name] = attr.value;
    } else if (!isStructuralAttr(attr.name)) {
      rootAttrs[attr.name] = attr.value;
    }
  }

  return {
    id: shapeId(name, idConfig),
    viewBox: box
      ? (root.getAttribute("viewBox") ?? `0 0 ${box.width} ${box.height}`)
      : `0 0 ${width} ${height}`,
    width,
    height,
    // The serializer repeats every in-scope namespace on each child; the
    // transport document root (see `shapeToSvg`) already declares them, so
    // drop the redundant copies. Editor prefixes are stripped by SVGO based
    // on the root declarations; non-editor ones stay on the root.
    innerSvg: parts.join("").replaceAll(/ xmlns(?::[^\s=]+)?="[^"]*"/g, ""),
    ...(Object.keys(rootNamespaces).length > 0 ? { rootNamespaces } : {}),
    ...(Object.keys(rootAttrs).length > 0 ? { rootAttrs } : {}),
  };
}
