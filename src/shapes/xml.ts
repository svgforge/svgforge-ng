/** Escape a value for use inside a double-quoted XML attribute. */
export function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const XML_ENTITIES: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

/** Reverse of `escapeXmlAttr` for values read back from serialized XML. */
export function unescapeXmlAttr(value: string): string {
  if (!value.includes("&")) {
    return value;
  }
  return value.replace(/&(amp|lt|gt|quot|apos);/g, (match) => XML_ENTITIES[match] ?? match);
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
