import type { Attr, Element, Node } from "@xmldom/xmldom";
import { XMLSerializer } from "@xmldom/xmldom";

export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Reverse of `escapeXmlAttr` for values read back from serialized XML. */
export function unescapeXmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Index of the `>` that closes the start tag beginning at `from`, skipping
 * `>` inside quoted attribute values (`>` is legal unescaped there). Returns
 * `-1` when the tag is unterminated.
 */
export function startTagEnd(markup: string, from: number): number {
  let quote: '"' | "'" | undefined;
  for (let index = from; index < markup.length; index++) {
    const char = markup[index];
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
 * Attributes of a start tag keyed by exact name: `width` never matches
 * `stroke-width`. Later duplicates win, like a DOM parser.
 */
export function tagAttributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const [, name, value] of tag.matchAll(/ ([^\s=/>]+)="([^"]*)"/g)) {
    if (name !== undefined && value !== undefined) {
      attrs.set(name, value);
    }
  }
  return attrs;
}

/** Drop `xmlns` declarations already carried by the transport root. */
export function stripNamespaceDeclarations(markup: string): string {
  return markup.replaceAll(/ xmlns(?::[^\s=]+)?="[^"]*"/g, "");
}

/** Serialize every child of `node`, in document order. */
export function serializeChildNodes(node: Node): string {
  const serializer = new XMLSerializer();
  const parts: string[] = [];
  const children = node.childNodes;
  for (let index = 0; index < children.length; index++) {
    const child = children[index];
    if (child) {
      parts.push(serializer.serializeToString(child));
    }
  }
  return parts.join("");
}

/** Visit every materialized attribute of `element`, in source order. */
export function eachAttribute(
  element: Element,
  visit: (attr: Attr) => void,
): void {
  const attrs = element.attributes;
  for (let index = 0; index < attrs.length; index++) {
    const attr = attrs.item(index);
    if (attr) {
      visit(attr);
    }
  }
}

/**
 * Numeric length of an SVG attribute value (`"12"`, `"12.5px"`);
 * `undefined` for other units or malformed values.
 */
export function parseLength(
  value: string | null | undefined,
): number | undefined {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/.exec(value ?? "");
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** A parsed SVG viewBox. */
export interface ViewBox {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Parse a `minX minY width height` viewBox; `undefined` unless it holds four
 * finite numbers with a positive size.
 */
export function readViewBox(
  value: string | null | undefined,
): ViewBox | undefined {
  const parts = (value ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return undefined;
  }
  const [minX, minY, width, height] = parts;
  if (
    minX === undefined ||
    minY === undefined ||
    width === undefined ||
    height === undefined ||
    width <= 0 ||
    height <= 0
  ) {
    return undefined;
  }
  return { minX, minY, width, height };
}
