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
